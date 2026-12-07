(function () {
  const JourneyState = Object.freeze({
    WALKING_TO_STOP:'WALKING_TO_STOP', WAITING_FOR_BUS:'WAITING_FOR_BUS',
    BUS_APPROACHING:'BUS_APPROACHING', BOARDING:'BOARDING', ON_BUS:'ON_BUS',
    APPROACHING_DESTINATION:'APPROACHING_DESTINATION', GET_OFF_NOW:'GET_OFF_NOW',
    WALKING_TO_DESTINATION:'WALKING_TO_DESTINATION', ARRIVED:'ARRIVED',
  });

  function formatDuration(minutes) {
    const total=Math.max(0,Math.ceil(Number(minutes)||0));
    if(total<60)return `${total} min`;
    return `${Math.floor(total/60)} hr${total>=120?'s':''}${total%60?` ${total%60} min`:''}`;
  }

  function adviseLeaveNow({ walkingSeconds, busMinutes, nextBusMinutes, source='scheduled', isStale=false, safetyBufferSeconds=120 }) {
    const walkMinutes=Math.max(1,Math.ceil(Number(walkingSeconds||0)/60));
    if(!Number.isFinite(Number(busMinutes))||isStale)return{tone:'unknown',title:'Check before leaving',detail:`Walking takes approximately ${walkMinutes} min. Reliable live arrival information is not currently available.`,meta:'Use the published departure time as a guide.'};
    const arrivalMinutes=Math.max(0,Math.ceil(Number(busMinutes))),marginSeconds=arrivalMinutes*60-Number(walkingSeconds||0)-safetyBufferSeconds,sourceText=source==='live'?'Live vehicle estimate':'Scheduled departure';
    if(arrivalMinutes>=90)return{tone:'long-wait',title:'Long wait ahead',detail:`The next bus is expected in approximately ${formatDuration(arrivalMinutes)}. Walking to the stop takes about ${formatDuration(walkMinutes)}.`,meta:`${sourceText} · consider checking an earlier option`};
    if(marginSeconds>=300)return{tone:'plenty',title:'Plenty of time',detail:`Bus: ~${formatDuration(arrivalMinutes)} · Walk: ~${formatDuration(walkMinutes)}. You have about ${formatDuration(Math.floor(marginSeconds/60))} spare.`,meta:`${sourceText} · includes a ${Math.ceil(safetyBufferSeconds/60)} min safety buffer`};
    if(marginSeconds>=0)return{tone:'likely',title:'Likely to catch',detail:`Bus: ~${formatDuration(arrivalMinutes)} · Walk: ~${formatDuration(walkMinutes)}. Leave now.`,meta:`${sourceText} · this is an estimate, not a guarantee`};
    if(Number.isFinite(Number(nextBusMinutes))&&Number(nextBusMinutes)*60-Number(walkingSeconds||0)>=safetyBufferSeconds)return{tone:'miss',title:'Likely to miss',detail:`The nearest bus is expected in ~${formatDuration(arrivalMinutes)}. The next is estimated in ~${formatDuration(nextBusMinutes)}.`,meta:`Walk: ${formatDuration(walkMinutes)} · no need to rush unsafely`};
    return{tone:'miss',title:'Likely to miss',detail:`Bus: ~${formatDuration(arrivalMinutes)} · Walk: ~${formatDuration(walkMinutes)}.`,meta:`${sourceText} · allow time to reach the correct boarding point`};
  }

  function occupancy(status) {
    return ({
      EMPTY:{label:'Seats available',tone:'available'},MANY_SEATS_AVAILABLE:{label:'Seats available',tone:'available'},
      FEW_SEATS_AVAILABLE:{label:'Moderate occupancy',tone:'moderate'},STANDING_ROOM_ONLY:{label:'Standing room only',tone:'crowded'},
      CRUSHED_STANDING_ROOM_ONLY:{label:'Crowded',tone:'crowded'},FULL:{label:'Full',tone:'full'},
      NOT_ACCEPTING_PASSENGERS:{label:'Not accepting passengers',tone:'full'},
    })[String(status||'').toUpperCase()]||null;
  }

  class StaticApiCache {
    constructor({prefix='maribus-static-api:',maximumEntries=30}={}){this.prefix=prefix;this.maximumEntries=maximumEntries;}
    async get(url,{ttlMs=86400000}={}){
      try{
        const response=await fetch(url),result=await response.json();
        if(!response.ok||!result.success)throw new Error(result.error||'Request unavailable');
        this.store(url,result);return result;
      }catch(networkError){
        try{const cached=JSON.parse(localStorage.getItem(`${this.prefix}${url}`)||'null');if(!cached?.result||Date.now()-Number(cached.savedAt)>ttlMs)throw networkError;return{...cached.result,cache_info:{savedAt:Number(cached.savedAt),ageMs:Date.now()-Number(cached.savedAt)}};}catch(_){throw networkError;}
      }
    }
    store(url,result){
      try{localStorage.setItem(`${this.prefix}${url}`,JSON.stringify({savedAt:Date.now(),result}));const keys=Object.keys(localStorage).filter(key=>key.startsWith(this.prefix));if(keys.length>this.maximumEntries)keys.map(key=>({key,savedAt:JSON.parse(localStorage.getItem(key)||'{}').savedAt||0})).sort((a,b)=>a.savedAt-b.savedAt).slice(0,keys.length-this.maximumEntries).forEach(item=>localStorage.removeItem(item.key));}catch(_){}
    }
    rebaseArrivals(result){
      if(!result?.cache_info||!Array.isArray(result.data))return result;
      result.data=result.data.map(item=>{const arrival=Date.parse(item.arrival_at);if(Number.isFinite(arrival)){const waitSeconds=(arrival-Date.now())/1000;return waitSeconds < -60?null:{...item,minutes:Math.max(0,Math.ceil(waitSeconds/60))};}return null;}).filter(Boolean);return result;
    }
  }

  function onboardElapsedSeconds(segmentSeconds, totalMetres, completedMetres, distanceFromShape) {
    if (![segmentSeconds, totalMetres, completedMetres, distanceFromShape].every(Number.isFinite)
        || segmentSeconds < 0 || totalMetres <= 0 || distanceFromShape > 80) return 0;
    return segmentSeconds * Math.max(0, Math.min(1, completedMetres / totalMetres));
  }

  function confirmStopProgress(previous, candidate, pending, timestamp) {
    if (!previous || candidate.stopsToExit === previous.stopsToExit) return { progress:candidate, pending:null };
    const next = pending?.stopsToExit === candidate.stopsToExit ? pending : { stopsToExit:candidate.stopsToExit, since:timestamp, last:timestamp, count:0 };
    if (timestamp > next.last || next.count === 0) { next.count += 1; next.last = timestamp; }
    return next.count >= 2 && timestamp - next.since >= 5000 ? { progress:candidate, pending:null } : { progress:previous, pending:next };
  }

  function canMakeTransfer(walkingSeconds, arrivalSeconds, departureSeconds) {
    return [walkingSeconds, arrivalSeconds, departureSeconds].every(Number.isFinite)
      && walkingSeconds >= 0 && arrivalSeconds + walkingSeconds + 120 <= departureSeconds;
  }

  function walkingArrivalCandidate({ accuracy, endpointDistance, pathDistance, remainingDistance }) {
    return [accuracy, endpointDistance, pathDistance, remainingDistance].every(Number.isFinite)
      && accuracy >= 0 && accuracy <= 15 && endpointDistance <= 15
      && pathDistance <= 12 && remainingDistance <= 20;
  }

  function canReachDeparture(walkingSeconds, departureMs, now = Date.now()) {
    if (!Number.isFinite(departureMs) || !Number.isFinite(walkingSeconds)) return null;
    return now + (walkingSeconds + 60) * 1000 <= departureMs;
  }

  function isFreshVehicle(timestamp, now = Date.now()) {
    const numeric = Number(timestamp);
    const observed = numeric > 0 ? (numeric < 1e12 ? numeric * 1000 : numeric) : Date.parse(timestamp);
    return Number.isFinite(observed) && now - observed >= -30000 && now - observed <= 90000;
  }

  function conflictsWithSJ02Boarding(transit) {
    const code = String(transit?.line?.short_name || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!['SJ02', 'SMARTSJ02'].includes(code)) return false;
    const direction = String(transit?.headsign || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const stop = String(transit?.departure_stop?.name || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!/^(?:OPP|OPPOSITE)?LOTUSS?PUCHONG(?:OPP|OPPOSITE)?$/.test(stop)) return false;
    const coordinate = value => ({
      lat:Number(typeof value?.lat === 'function' ? value.lat() : value?.lat),
      lng:Number(typeof value?.lng === 'function' ? value.lng() : value?.lng),
    });
    const boarding = coordinate(transit?.departure_stop?.location);
    const alighting = coordinate(transit?.arrival_stop?.location);
    // Google's loop headsign can say Pusat Bandar Puchong even for the
    // outbound Lotus -> Sunway leg. Identify that known platform and actual
    // northbound travel too, without removing a return leg towards SJ735.
    const knownPlatform = Math.abs(boarding.lat - 3.035177) < .0007
      && Math.abs(boarding.lng - 101.616545) < .0007;
    const travelsNorth = Number.isFinite(alighting.lat) && alighting.lat > boarding.lat + .002;
    return direction.includes('SS18') || (knownPlatform && travelsNorth);
  }

  function placeCategory(place = {}) {
    if (['rail', 'bus', 'mall', 'restaurant', 'place'].includes(place.category)) return place.category;
    const agency = place.source_agency || place.agency_id || '';
    if (agency === 'ktmb' || agency === 'rapid-rail-kl' && !/^BRT/i.test(place.stop_id || '')) return 'rail';
    if (agency || place.stop_id) return 'bus';
    const types = Array.isArray(place.types) ? place.types : [];
    if (types.some(type => ['train_station', 'subway_station', 'light_rail_station'].includes(type))) return 'rail';
    if (types.some(type => ['bus_station', 'bus_stop'].includes(type))) return 'bus';
    if (types.includes('shopping_mall')) return 'mall';
    if (types.some(type => ['restaurant', 'cafe', 'bakery'].includes(type))) return 'restaurant';
    return 'place';
  }

  function railFirstSearchStops(stops) {
    return [...stops].sort((a, b) => Number(placeCategory(b) === 'rail') - Number(placeCategory(a) === 'rail'));
  }

  function smoothTransitDisplayPath(points) {
    if (points.length < 3) return points.slice();
    const output = [points[0]];
    for (let i = 1; i < points.length - 1; i++) {
      const a = points[i - 1], b = points[i], c = points[i + 1];
      const scale = Math.cos(b.lat * Math.PI / 180);
      const length = p => Math.hypot((p.lat - b.lat) * 111195, (p.lng - b.lng) * 111195 * scale);
      const before = length(a), after = length(c);
      if (before < 1 || after < 1) { output.push(b); continue; }
      const dot = ((b.lat - a.lat) * (c.lat - b.lat) + (b.lng - a.lng) * (c.lng - b.lng) * scale * scale)
        * 111195 ** 2 / (before * after);
      if (dot > .995 || dot < -.95) { output.push(b); continue; }
      // Cosmetic rounding only, bounded to eight metres around a corner.
      // The original geometry remains authoritative for GPS and distances.
      const radius = Math.min(8, before * .15, after * .15);
      const start = { lat:b.lat + (a.lat - b.lat) * radius / before, lng:b.lng + (a.lng - b.lng) * radius / before };
      const end = { lat:b.lat + (c.lat - b.lat) * radius / after, lng:b.lng + (c.lng - b.lng) * radius / after };
      output.push(start);
      for (const t of [.25, .5, .75]) output.push({
        lat:(1-t)**2 * start.lat + 2*(1-t)*t*b.lat + t*t*end.lat,
        lng:(1-t)**2 * start.lng + 2*(1-t)*t*b.lng + t*t*end.lng,
      });
      output.push(end);
    }
    output.push(points.at(-1));
    return output;
  }

  function guidanceStationPriority(stations, current) {
    if (!stations.length) return [];
    current = Math.max(0, Math.min(stations.length - 1, Number.isInteger(current) ? current : 0));
    return [...new Set([current, Math.min(current + 1, stations.length - 1), stations.length - 1])];
  }

  window.MariBusTransitServices=Object.freeze({JourneyState,formatDuration,adviseLeaveNow,occupancy,StaticApiCache,isFreshVehicle,canReachDeparture,walkingArrivalCandidate,canMakeTransfer,confirmStopProgress,onboardElapsedSeconds,conflictsWithSJ02Boarding,placeCategory,railFirstSearchStops,smoothTransitDisplayPath,guidanceStationPriority});
})();
