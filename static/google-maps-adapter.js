(async function () {
    const isLocalFrontend = ['localhost', '127.0.0.1'].includes(location.hostname) && location.port !== '5000';
    const apiOrigin = location.protocol === 'file:' || isLocalFrontend ? 'http://localhost:5000' : location.origin;

    function showSetupMessage(message) {
        window.googleMapsLoadError = message;
        const render = () => {
            const mapElement = document.getElementById('map');
            if (!mapElement) return;
            const wrapper = document.createElement('div');
            wrapper.className = 'map-setup-message';
            const title = document.createElement('strong');
            title.textContent = 'Map temporarily unavailable';
            const detail = document.createElement('span');
            detail.textContent = message;
            wrapper.append(title, detail);
            mapElement.replaceChildren(wrapper);
        };
        if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', render, { once:true });
        else render();
    }

    let config;
    try {
        const response = await fetch(`${apiOrigin}/api/config`);
        config = await response.json();
    } catch (error) {
        showSetupMessage(`Cannot reach ${apiOrigin}. Start the MariBus backend first.`);
        return;
    }
    if (!config.google_maps_enabled) {
        showSetupMessage('Set GOOGLE_MAPS_API_KEY before starting MariBus.');
        return;
    }
    window.MARIBUS_CONFIG = config;
    // Google calls this global callback for key, billing, or authorization
    // failures. Replace the opaque Google overlay with a useful app fallback.
    window.gm_authFailure = () => {
        showSetupMessage('Maps cannot be displayed right now. You can still search routes and stops; please try again later.');
    };

    await new Promise((resolve, reject) => {
        window.__mariBusGoogleReady = resolve;
        const script = document.createElement('script');
        script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(config.google_maps_api_key)}&callback=__mariBusGoogleReady&loading=async&libraries=places,geometry`;
        script.async = true;
        script.onerror = () => reject(new Error('Google Maps failed to load'));
        document.head.appendChild(script);
    }).catch(error => showSetupMessage(error.message));
    if (!window.google?.maps) return;

    await new Promise(resolve => {
        if (window.markerClusterer?.MarkerClusterer) return resolve();
        const script = document.createElement('script');
        script.src = 'https://unpkg.com/@googlemaps/markerclusterer/dist/index.min.js';
        script.onload = resolve;
        script.onerror = resolve; // The map still works without clustering.
        document.head.appendChild(script);
    });

    class BoundsWrapper {
        constructor(points) {
            this.native = new google.maps.LatLngBounds();
            (points || []).forEach(point => this.extend(point));
        }
        extend(point) {
            const value = Array.isArray(point)
                ? { lat:Number(point[0]), lng:Number(point[1]) }
                : point instanceof LatLngWrapper ? point.native : point?.native || point;
            if (value) this.native.extend(value);
            return this;
        }
    }

    class LatLngWrapper {
        constructor(value) {
            this.native = value;
            this.lat = typeof value.lat === 'function' ? value.lat() : value.lat;
            this.lng = typeof value.lng === 'function' ? value.lng() : value.lng;
        }
    }

    class MapWrapper {
        constructor(elementId, options) {
            const mapId = window.MARIBUS_CONFIG?.google_maps_map_id || undefined;
            const savedTheme = localStorage.getItem('maribus-theme');
            const colorScheme = savedTheme === 'dark' ? 'DARK'
                : savedTheme === 'light' ? 'LIGHT'
                : 'FOLLOW_SYSTEM';
            this.native = new google.maps.Map(document.getElementById(elementId), {
                center: { lat: 3.139, lng: 101.6869 }, zoom: 12,
                mapTypeControl: false, streetViewControl: false, fullscreenControl: false,
                zoomControl: options?.zoomControl !== false,
                gestureHandling: 'greedy',
                // Google only reads this at construction time. A Cloud Map ID
                // can then provide a native light and dark style without CSS
                // filters changing transit overlays.
                colorScheme,
                ...(mapId ? { mapId, renderingType:google.maps.RenderingType?.VECTOR } : {}),
                tilt: 0,
                heading: 0,
            });
            this.locationHandlers = {};
        }
        setView(point, zoom) { this.native.setCenter({ lat:Number(point[0]), lng:Number(point[1]) }); if (zoom != null) this.native.setZoom(zoom); return this; }
        addLayer(layer) { layer.addTo(this); return this; }
        removeLayer(layer) { layer.remove(); return this; }
        flyTo(point, zoom) { return this.setView(point, zoom); }
        fitBounds(bounds, options) { const padding = Array.isArray(options?.padding) ? Math.max(...options.padding) : options?.padding || 40; this.native.fitBounds(bounds.native || bounds, padding); if (options?.maxZoom) google.maps.event.addListenerOnce(this.native, 'idle', () => { if (this.native.getZoom() > options.maxZoom) this.native.setZoom(options.maxZoom); }); }
        flyToBounds(bounds, options) { this.fitBounds(bounds, options); }
        on(event, handler) {
            if (event === 'locationfound' || event === 'locationerror') this.locationHandlers[event] = handler;
            else this.native.addListener(event === 'zoomend' ? 'zoom_changed' : event, handler);
            return this;
        }
        getZoom() { return this.native.getZoom(); }
        locate(options) {
            if (!navigator.geolocation) return this.locationHandlers.locationerror?.({ message:'Geolocation unavailable' });
            const found = position => {
                const latlng = new LatLngWrapper({ lat:position.coords.latitude, lng:position.coords.longitude });
                if (options?.setView) this.setView([latlng.lat, latlng.lng], options.maxZoom || 15);
                this.locationHandlers.locationfound?.({ latlng, accuracy:position.coords.accuracy });
            };
            const failed = error => this.locationHandlers.locationerror?.(error);
            const precise = () => navigator.geolocation.getCurrentPosition(found, failed, { enableHighAccuracy:true, timeout:10000, maximumAge:15000 });
            if (!options?.quickFix) return precise();
            navigator.geolocation.getCurrentPosition(position => {
                if (Number.isFinite(position.coords.accuracy) && position.coords.accuracy <= 100) found(position);
                else precise();
            }, error => {
                if (error.code === 1) failed(error);
                else precise();
            }, { enableHighAccuracy:false, timeout:2200, maximumAge:15000 });
        }
    }

    class MarkerWrapper {
        constructor(point, options = {}) {
            this.point = { lat:Number(point[0]), lng:Number(point[1]) };
            this.options = options;
            this.native = null;
            this.popupHtml = '';
            this.clickHandlers = [];
            this.animationFrame = null;
        }
        addTo(target) { if (target instanceof LayerGroup) { target.addLayer(this); return this; } this.attach(target.native || target); return this; }
        nativeIcon() {
            const text = this.options.icon?.text || '';
            const kind = this.options.icon?.kind || (this.options.title === 'Your current location' ? 'user-location' : '');
            const markerColor = this.options.icon?.color || '#2563eb';
            if (kind === 'rail-station') {
                const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="26" height="26" viewBox="0 0 26 26"><rect x="1" y="1" width="24" height="24" rx="7" fill="#334155" stroke="#fff" stroke-width="2"/><path d="M7 18V8l6 6 6-6v10" fill="none" stroke="#fff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
                return {
                    url:`data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`,
                    scaledSize:new google.maps.Size(26, 26),
                    anchor:new google.maps.Point(13, 13),
                };
            }
            if (kind === 'stop') {
                return { path:google.maps.SymbolPath.CIRCLE, scale:this.options.icon?.scale || 5, fillColor:'#ffffff', fillOpacity:1, strokeColor:markerColor || '#475569', strokeWeight:this.options.icon?.strokeWeight || 1.5 };
            }
            if (kind === 'route-live') {
                const selected = Boolean(this.options.icon?.selected);
                const bearing = Number(this.options.icon?.bearing);
                const displaySize = selected ? 44 : 40;
                const heading = Number.isFinite(bearing) ? `<g transform="rotate(${bearing} 23 23)"><path d="M23 1l-3.5 6h7z" fill="#111827" stroke="white" stroke-width="1.3"/></g>` : '';
                const halo = selected ? '<circle cx="23" cy="23" r="21.5" fill="#d81b76" fill-opacity=".18"/>' : '';
                const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="46" height="46" viewBox="0 0 46 46">${halo}${heading}<rect x="10" y="8" width="26" height="30" rx="7" fill="#d81b76" stroke="white" stroke-width="3"/><rect x="14" y="13" width="18" height="9" rx="2.5" fill="white" fill-opacity=".95"/><path d="M23 13v9M14 26h18" fill="none" stroke="white" stroke-width="2"/><circle cx="16.5" cy="31.5" r="1.7" fill="white"/><circle cx="29.5" cy="31.5" r="1.7" fill="white"/><path d="M14 38v3M32 38v3" stroke="#111827" stroke-width="3" stroke-linecap="round"/></svg>`;
                return { url:`data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`, scaledSize:new google.maps.Size(displaySize,displaySize), anchor:new google.maps.Point(displaySize / 2,displaySize / 2) };
            }
            if (kind === 'live-3d') {
                // Google Maps renders marker data URLs in an isolated SVG
                // context, so an external PNG inside that SVG is unreliable.
                // Draw the small isometric bus directly instead. Its body uses
                // the route colour, making the vehicle visible and meaningful.
                const badgeColor = markerColor || '#2563eb';
                const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="68" height="68" viewBox="0 0 68 68"><circle cx="34" cy="34" r="30" fill="${badgeColor}" fill-opacity=".20"/><g transform="translate(34 34) rotate(${Number.isFinite(bearing) ? bearing : 0}) translate(-34 -34)"><path d="M20 19h26l6 8v23l-6 6H22l-6-6V27z" fill="${badgeColor}" stroke="#fff" stroke-width="2.5" stroke-linejoin="round"/><path d="M23 23h20l5 7H19z" fill="#1d2635"/><path d="M23 33h22v12H23z" fill="#dff5ff" opacity=".92"/><path d="M27 34v10M34 34v10M41 34v10" stroke="#516070" stroke-width="2"/><path d="M18 27l5-4v22l-5 5z" fill="#000" fill-opacity=".18"/><path d="M45 33l7-6v23l-7 6z" fill="#000" fill-opacity=".24"/><circle cx="25" cy="52" r="4" fill="#1b2430" stroke="#fff" stroke-width="1.5"/><circle cx="45" cy="52" r="4" fill="#1b2430" stroke="#fff" stroke-width="1.5"/><path d="M25 28h18" stroke="#fff" stroke-width="1.5" opacity=".8"/></g></svg>`;
                return { url:`data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`, scaledSize:new google.maps.Size(68,68), anchor:new google.maps.Point(34,34) };
            }
            if (kind === 'user-location') {
                // This is a person, not a destination. Keep it visually
                // distinct from route pins and let the pulse communicate that
                // it is a live GPS position.
                const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="58" height="58" viewBox="0 0 58 58"><circle cx="29" cy="29" r="24" fill="#2563eb" fill-opacity=".12"><animate attributeName="r" values="14;27;14" dur="2.4s" repeatCount="indefinite"/><animate attributeName="fill-opacity" values=".28;0;.28" dur="2.4s" repeatCount="indefinite"/></circle><circle cx="29" cy="29" r="15" fill="#2563eb" fill-opacity=".18"/><circle cx="29" cy="29" r="9" fill="#2563eb" stroke="#fff" stroke-width="3"/><circle cx="29" cy="29" r="3" fill="#dbeafe"/></svg>`;
                return { url:`data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`, scaledSize:new google.maps.Size(58,58), anchor:new google.maps.Point(29,29) };
            }
            const pillWidth = Math.max(46, Math.min(104, text.length * 8 + 22));
            const pillSvg = text ? `<svg xmlns="http://www.w3.org/2000/svg" width="${pillWidth}" height="34" viewBox="0 0 ${pillWidth} 34"><rect x="1" y="1" width="${pillWidth - 2}" height="32" rx="16" fill="${markerColor}" stroke="white" stroke-width="2"/><text x="50%" y="22" text-anchor="middle" font-family="Manrope,Arial,sans-serif" font-size="12" font-weight="800" fill="white">${String(text).replace(/[&<>"']/g, '')}</text></svg>` : '';
            if (kind === 'endpoint') {
                const endpointSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="38" height="46" viewBox="0 0 38 46"><path d="M19 2C9.6 2 2 9.5 2 18.8 2 31 19 44 19 44s17-13 17-25.2C36 9.5 28.4 2 19 2Z" fill="${markerColor}" stroke="white" stroke-width="3"/><circle cx="19" cy="18" r="10" fill="white" fill-opacity=".16"/><text x="19" y="23" text-anchor="middle" font-family="Manrope,Arial,sans-serif" font-size="14" font-weight="900" fill="white">${String(text).replace(/[&<>"']/g, '')}</text></svg>`;
                return { url:`data:image/svg+xml;charset=UTF-8,${encodeURIComponent(endpointSvg)}`, scaledSize:new google.maps.Size(38,46), anchor:new google.maps.Point(19,44) };
            }
            return text ? { url:`data:image/svg+xml;charset=UTF-8,${encodeURIComponent(pillSvg)}`, scaledSize:new google.maps.Size(pillWidth,34), anchor:new google.maps.Point(pillWidth / 2,17) } : undefined;
        }
        attach(nativeMap) {
            if (this.native) { this.native.setMap(nativeMap); return; }
            this.native = new google.maps.Marker({
                map:nativeMap, position:this.point,
                icon:this.nativeIcon(),
                title:this.options.title || '',
                zIndex:Number(this.options.zIndexOffset || 0) || undefined,
            });
            this.native.addListener('click', () => { this.openPopup(); this.clickHandlers.forEach(handler => handler()); });
        }
        bindPopup(html) { this.popupHtml = html; return this; }
        bindTooltip(text) { this.options.title = String(text).replace(/<[^>]*>/g, ''); if (this.native) this.native.setTitle(this.options.title); return this; }
        openPopup() { if (!this.native || !this.popupHtml) return; window.__mariBusInfoWindow.setContent(this.popupHtml); window.__mariBusInfoWindow.open({ map:this.native.getMap(), anchor:this.native }); }
        getLatLng() { return new LatLngWrapper(this.native ? this.native.getPosition() : this.point); }
        setLatLng(point, options = {}) {
            const target={lat:Number(point[0] ?? point.lat),lng:Number(point[1] ?? point.lng)};
            const shouldAnimate=Boolean(options.animate ?? this.options.smoothMove) && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
            const start=this.native?.getPosition?.();
            if (!this.native || !shouldAnimate || !start || !Number.isFinite(target.lat) || !Number.isFinite(target.lng)) {
                this.point=target; this.native?.setPosition(target); return this;
            }
            if (this.animationFrame) cancelAnimationFrame(this.animationFrame);
            const requestedDuration=Number(options.animationDuration ?? this.options.animationDuration ?? 650);
            const duration=Math.max(250,Math.min(1800,Number.isFinite(requestedDuration) ? requestedDuration : 650));
            const from={lat:start.lat(),lng:start.lng()},started=performance.now();
            const tick=now=>{
                const progress=Math.min(1,(now-started)/duration),eased=1-Math.pow(1-progress,3);
                this.point={lat:from.lat+(target.lat-from.lat)*eased,lng:from.lng+(target.lng-from.lng)*eased};
                this.native?.setPosition(this.point);
                if(progress<1)this.animationFrame=requestAnimationFrame(tick);else this.animationFrame=null;
            };
            this.animationFrame=requestAnimationFrame(tick);return this;
        }
        setIcon(icon) { this.options.icon=icon; if (this.native) this.native.setIcon(this.nativeIcon()); return this; }
        setZIndexOffset(value) { this.options.zIndexOffset=Number(value)||0; this.native?.setZIndex(this.options.zIndexOffset); return this; }
        on(event, handler) { if (event === 'click') this.clickHandlers.push(handler); return this; }
        remove() { if (this.animationFrame) cancelAnimationFrame(this.animationFrame); this.animationFrame=null; if (this.native) this.native.setMap(null); }
    }

    class CircleWrapper extends MarkerWrapper {
        constructor(point, options = {}) { super([point.lat ?? point[0], point.lng ?? point[1]], { icon:{ kind:'stop' }, title:options.title }); }
    }

    class PolylineWrapper {
        constructor(points, options) { this.points = points; this.options = options; this.native = null; }
        addTo(target) { const nativeMap = target.native || target.map?.native || target; this.native = new google.maps.Polyline({ map:nativeMap, path:this.points.map(p => ({lat:Number(p[0]),lng:Number(p[1])})), strokeColor:this.options.color, strokeWeight:this.options.weight, strokeOpacity:this.options.opacity }); if (target instanceof LayerGroup) target.items.push(this); return this; }
        getBounds() { return new BoundsWrapper(this.points.map(p => ({lat:Number(p[0]),lng:Number(p[1])}))); }
        remove() { if (this.native) this.native.setMap(null); }
    }

    class LayerGroup {
        constructor() { this.items=[]; this.map=null; }
        addTo(map) { this.map=map; this.items.forEach(item => item.attach ? item.attach(map.native) : item.addTo(map)); return this; }
        addLayer(item) { this.items.push(item); if (this.map) item.attach ? item.attach(this.map.native) : item.addTo(this.map); return this; }
        addLayers(items) { items.forEach(item => this.addLayer(item)); }
        hasLayer(item) { return this.items.includes(item); }
        removeLayer(item) { const index=this.items.indexOf(item); if(index>=0)this.items.splice(index,1); item?.remove?.(); return this; }
        clearLayers() { this.items.forEach(item => item.remove()); this.items=[]; }
        remove() { this.clearLayers(); }
        zoomToShowLayer(marker, callback) {
            if (!this.map) { if (callback) callback(); return; }
            const position = marker.native?.getPosition?.() || marker.point;
            marker.attach(this.map.native);
            if (position) this.map.native.setCenter(position);
            this.map.native.setZoom(16);
            if (callback) google.maps.event.addListenerOnce(this.map.native, 'idle', callback);
        }
    }

    class MarkerClusterLayer extends LayerGroup {
        constructor(options = {}) { super(); this.options = options; this.clusterer = null; }
        renderer() {
            return {
                render:({ count, position }) => {
                    const size = count > 99 ? 52 : count > 9 ? 46 : 40;
                    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><circle cx="50%" cy="50%" r="48%" fill="#4f46e5" stroke="white" stroke-width="3"/><text x="50%" y="55%" text-anchor="middle" dominant-baseline="middle" font-family="Manrope,Arial,sans-serif" font-size="14" font-weight="800" fill="white">${count}</text></svg>`;
                    return new google.maps.Marker({
                        position,
                        icon:{ url:`data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`, scaledSize:new google.maps.Size(size, size), anchor:new google.maps.Point(size / 2, size / 2) },
                        zIndex:Number(google.maps.Marker.MAX_ZINDEX) + count,
                        title:`${count} buses`,
                    });
                },
            };
        }
        addTo(map) {
            this.map = map;
            this.items.forEach(item => item.attach(null));
            if (window.markerClusterer?.MarkerClusterer) {
                this.clusterer = new markerClusterer.MarkerClusterer({
                    map:map.native, markers:this.items.map(item => item.native), renderer:this.renderer(),
                });
            } else {
                this.items.forEach(item => item.attach(map.native));
            }
            return this;
        }
        addLayer(item) {
            if (this.items.includes(item)) return this;
            this.items.push(item);
            item.attach(null);
            if (this.clusterer) this.clusterer.addMarker(item.native);
            else if (this.map) item.attach(this.map.native);
            return this;
        }
        removeLayer(item) {
            const index=this.items.indexOf(item);
            if(index<0)return this;
            this.items.splice(index,1);
            if(this.clusterer)this.clusterer.removeMarker(item.native);
            else item?.remove?.();
            return this;
        }
        refresh() { this.clusterer?.render?.(); return this; }
        clearLayers() {
            this.items.forEach(item => item.remove());
            if (this.clusterer) {
                this.clusterer.clearMarkers();
                this.clusterer.render();
            }
            this.items = [];
        }
    }

    function textFromIconHtml(html) {
        const holder = document.createElement('div'); holder.innerHTML = html || '';
        return holder.querySelector('.route-pill')?.textContent?.trim() || '';
    }

    window.__mariBusInfoWindow = new google.maps.InfoWindow();
    window.L = {
        map:(id, options) => new MapWrapper(id, options),
        control:{ zoom:() => ({ addTo:() => {} }) },
        tileLayer:() => ({ addTo:() => ({}) }),
        markerClusterGroup:options => new MarkerClusterLayer(options),
        layerGroup:() => new LayerGroup(),
        divIcon:options => {
            const html = options.html || '';
            const inlineColor = html.match(/(?:border-color|background-color):\s*(#[0-9a-f]{6})/i)?.[1];
            const color = inlineColor || (html.includes('mrtfeeder-pill') ? '#f60404'
                : html.includes('mybas-pill') ? '#f93999'
                : html.includes('rapid-pill') ? '#f60404'
                : undefined);
            const stopScale = html.includes('route-stop-clear') ? 7 : html.includes('route-stop-major') ? 5 : 3;
            const bearing = Number(html.match(/data-bearing="([\d.]+)"/)?.[1]);
            return { text:textFromIconHtml(html), kind:html.includes('journey-endpoint-marker') ? 'endpoint' : html.includes('live-bus-3d-marker') ? 'live-3d' : html.includes('user-location-marker') ? 'user-location' : html.includes('route-browse-live-marker') ? 'route-live' : html.includes('stop-marker') ? 'stop' : 'vehicle', color,
                scale:stopScale, strokeWeight:html.includes('route-stop-subtle') ? 1 : 1.8, selected:html.includes('route-browse-live-marker selected'), bearing:Number.isFinite(bearing) ? bearing : undefined };
        },
        marker:(point, options) => new MarkerWrapper(point, options),
        circleMarker:(point, options) => new CircleWrapper(point, options),
        polyline:(points, options) => new PolylineWrapper(points, options),
        latLngBounds:points => new BoundsWrapper(points.map(point => point instanceof LatLngWrapper ? point.native : point)),
        featureGroup:markers => ({ getBounds:() => new BoundsWrapper(markers.map(marker => marker.getLatLng().native)) }),
        point:(x, y) => ({x, y}),
    };
    window.dispatchEvent(new Event('google-maps-ready'));
})();
