import { initializeApp, getApps } from 'https://www.gstatic.com/firebasejs/12.1.0/firebase-app.js';
import { getFirestore, collection, deleteDoc, doc, getDocs, serverTimestamp, setDoc } from 'https://www.gstatic.com/firebasejs/12.1.0/firebase-firestore.js';

const $ = selector => document.querySelector(selector);
let map, db, drawing = false, points = [], line, referenceLine, markers = [], pathId;
let junctions = [];
let entranceType = 'entrance';
let referenceRequest = 0;
let referencePoints = [], shortcutLine, shortcutTestRequest = 0;
let previousMapType;
const networkEndpoints = [];
const networkSegments = [];
const networkLayers = [];
let walkingNetworkRequest = 0;
let recordingWatch = null, recordingLastFix = null, recordingStarted = 0, recordedDraft = false;

function stopRecording(message = 'Recording stopped. Review the line, trim unwanted ends, then publish when ready.') {
  if (recordingWatch !== null) navigator.geolocation.clearWatch(recordingWatch);
  recordingWatch = null;
  $('#inline-curator-record').textContent = 'Record my walk';
  $('#inline-curator-record').setAttribute('aria-pressed', 'false');
  ['draw', 'save', 'undo', 'trim-start', 'trim-end', 'delete', 'reference', 'test'].forEach(id => {
    $(`#inline-curator-${id}`).disabled = false;
  });
  $('#inline-curator-undo').disabled = !points.length;
  if (message) status(message);
}

function recordWalk() {
  if (recordingWatch !== null) return stopRecording();
  if (!navigator.geolocation) return status('Location recording is unavailable on this device.');
  if (points.length) return status('Finish or clear your current path before starting a recording.');
  clearDrawing();
  pathId = undefined;
  recordedDraft = true;
  recordingLastFix = null;
  recordingStarted = Date.now();
  $('#inline-curator-record').textContent = 'Stop recording';
  $('#inline-curator-record').setAttribute('aria-pressed', 'true');
  ['draw', 'save', 'undo', 'trim-start', 'trim-end', 'delete', 'reference', 'test'].forEach(id => {
    $(`#inline-curator-${id}`).disabled = true;
  });
  status('Recording draft. Keep this page open while walking. Waiting for accurate GPS…');
  recordingWatch = navigator.geolocation.watchPosition(fix => {
    if (recordingWatch === null || $('#inline-curator').hidden) return;
    const { latitude, longitude, accuracy } = fix.coords;
    if (![latitude, longitude, accuracy].every(Number.isFinite) || fix.timestamp < recordingStarted || accuracy > 20) {
      status('GPS is weak. Recording paused until accuracy improves.');
      return;
    }
    const point = [latitude, longitude];
    if (recordingLastFix) {
      const elapsed = (fix.timestamp - recordingLastFix.timestamp) / 1000;
      if (elapsed <= 0) return;
      if (elapsed > 45) return stopRecording('GPS recording has a gap. Review this draft and record the next section separately.');
      const distance = distanceMetres(point, recordingLastFix.point);
      if (distance > Math.max(20, elapsed * 3)) return stopRecording('GPS jumped. Recording stopped so you can review the draft.');
      if (distance < 6) { recordingLastFix.timestamp = fix.timestamp; return; }
    }
    points.push(point);
    junctions.push(null);
    recordingLastFix = { point, timestamp:fix.timestamp };
    redraw();
    $('#inline-curator-undo').disabled = true;
    status(`Recording draft · ${points.length} points · GPS accuracy ${Math.round(accuracy)} m. Keep this page open.`);
  }, () => stopRecording('Location unavailable. Allow precise location to record your walk.'),
  { enableHighAccuracy:true, maximumAge:0, timeout:20000 });
}

function status(message) { $('#inline-curator-status').textContent = message; }
const entranceTypes = ['entrance', 'mall_entrance', 'mall_exit'];
const pathPurposes = ['station', 'mall', 'shortcut'];
function isPointFeature() { return $('[name="walking-feature"]:checked').value === 'entrance'; }
function minimumPoints() { return isPointFeature() ? 1 : 2; }
function pathAttributes() {
  return [...document.querySelectorAll('.inline-curator-attributes input:checked')].map(input => input.value);
}
function selectedPathType() {
  return isPointFeature() ? entranceType : pathAttributes()[0] || $('#inline-curator-purpose').value || 'footpath';
}
function refreshFeatureControls() {
  $('.inline-curator-details').hidden = isPointFeature();
  $('#inline-curator-name').placeholder = isPointFeature() ? 'Optional label, e.g. Entrance C' : 'Optional name, e.g. mall shortcut';
  $('.inline-curator-kind').disabled = points.length > 0;
}
function pathStyle(type) {
  const styles = {
    footpath:{ color:'#67bfc4', weight:8 },
    covered_walkway:{ color:'#187d86', weight:9 },
    pedestrian_bridge:{ color:'#2563eb', weight:10 },
    stairs:{ color:'#f59e0b', weight:9 },
    escalator:{ color:'#8b5cf6', weight:9 },
    entrance:{ color:'#d81b76', weight:8 },
    mall_entrance:{ color:'#d81b76', weight:8 },
    mall_exit:{ color:'#d81b76', weight:8 },
    mall:{ color:'#0f766e', weight:9 }, station:{ color:'#475569', weight:9 }, shortcut:{ color:'#22c55e', weight:8 },
  };
  return styles[type] || styles.footpath;
}
function clearDrawing() {
  stopRecording('');
  recordedDraft = false;
  drawing = false;
  points = [];
  junctions = [];
  entranceType = 'entrance';
  $('[name="walking-feature"][value="path"]').checked = true;
  $('#inline-curator-purpose').value = '';
  document.querySelectorAll('.inline-curator-attributes input').forEach(input => { input.checked = false; });
  $('.inline-curator-details').open = false;
  refreshFeatureControls();
  line?.remove(); line = null;
  hideWalkingReference();
  resetShortcutTest();
  markers.forEach(marker => marker.remove()); markers = [];
  $('#inline-curator-draw').textContent = 'Start drawing';
  $('#inline-curator-add-point').hidden = true;
  $('#inline-curator-delete').hidden = true;
  $('#inline-curator-undo').disabled = true;
  $('#inline-curator').classList.remove('drawing');
  document.body.classList.remove('drawing-walking-path');
  map?.native?.setOptions?.({ draggable:true });
}
function decodePolyline(encoded) {
  let index = 0, lat = 0, lng = 0; const coordinates = [];
  while (index < encoded.length) {
    let shift = 0, result = 0, byte;
    do { byte = encoded.charCodeAt(index++) - 63; result |= (byte & 0x1f) << shift; shift += 5; } while (byte >= 0x20);
    lat += result & 1 ? ~(result >> 1) : result >> 1;
    shift = 0; result = 0;
    do { byte = encoded.charCodeAt(index++) - 63; result |= (byte & 0x1f) << shift; shift += 5; } while (byte >= 0x20);
    lng += result & 1 ? ~(result >> 1) : result >> 1;
    coordinates.push([lat / 1e5, lng / 1e5]);
  }
  return coordinates;
}
function redraw() {
  line?.remove();
  const style = pathStyle(selectedPathType());
  refreshFeatureControls();
  if (points.length > 1) line = L.polyline(points, { ...style, opacity:.95 }).addTo(map);
  markers.forEach(marker => marker.remove());
  markers = points.map((point, index) => {
    const first = index === 0, last = index === points.length - 1;
    return L.circleMarker(point, { radius:first || last ? 7 : 4, color:'#fff', weight:2,
      fillColor:first ? '#2563eb' : last ? '#d81b76' : '#0f766e', fillOpacity:1,
      title:first ? 'Path start' : last ? 'Path end' : 'Path point' }).addTo(map);
  });
  $('#inline-curator-undo').disabled = points.length === 0;
  $('#inline-curator-trim-start').hidden = !recordedDraft;
  $('#inline-curator-trim-end').hidden = !recordedDraft;
  renderEndpointChecks();
}
function asPoint(value) {
  if (Array.isArray(value)) return [Number(value[0]), Number(value[1])];
  return [Number(value?.lat), Number(value?.lng)];
}
function distanceMetres(a, b) {
  const toRadians = value => value * Math.PI / 180;
  const earth = 6371000, dLat = toRadians(b[0] - a[0]), dLng = toRadians(b[1] - a[1]);
  const part = Math.sin(dLat / 2) ** 2 + Math.cos(toRadians(a[0])) * Math.cos(toRadians(b[0])) * Math.sin(dLng / 2) ** 2;
  return 2 * earth * Math.atan2(Math.sqrt(part), Math.sqrt(1 - part));
}
function selectNetworkPath(id, data) {
  if (recordingWatch !== null) return;
  resetShortcutTest();
  const savedPoints = (data.points || []).map(value => ({ point:asPoint(value), junction:value?.junctionPathId || '' }))
    .filter(({ point:[lat, lng] }) => Number.isFinite(lat) && Number.isFinite(lng));
  points = savedPoints.map(item => item.point);
  junctions = savedPoints.map(item => item.junction);
  if (!points.length) return;
  pathId = id;
  $('#inline-curator-delete').hidden = false;
  $('#inline-curator-name').value = data.name || '';
  entranceType = entranceTypes.includes(data.pathType) ? data.pathType : 'entrance';
  $(`[name="walking-feature"][value="${entranceTypes.includes(data.pathType) ? 'entrance' : 'path'}"]`).checked = true;
  const attributes = Array.isArray(data.pathAttributes) ? data.pathAttributes : [data.pathType];
  document.querySelectorAll('.inline-curator-attributes input').forEach(input => { input.checked = attributes.includes(input.value); });
  $('#inline-curator-purpose').value = data.pathPurpose || (pathPurposes.includes(data.pathType) ? data.pathType : '');
  drawing = false;
  redraw();
  status('Path selected. Adjust points or type, then Publish path to save your changes.');
}
function drawNetworkPath(data, id = '') {
  const pathPoints = (data.points || []).map(asPoint).filter(([lat, lng]) => Number.isFinite(lat) && Number.isFinite(lng));
  if (!pathPoints.length) return;
  const style = pathStyle(data.pathType);
  if (pathPoints.length > 1) {
    const pathLine = L.polyline(pathPoints, { ...style, opacity:.78 }).addTo(map);
    pathLine.native?.addListener?.('click', () => selectNetworkPath(id, data));
    networkLayers.push(pathLine);
    for (let index = 1; index < pathPoints.length; index += 1) networkSegments.push({ start:pathPoints[index - 1], end:pathPoints[index], id });
  }
  const endpoints = pathPoints.length === 1 ? pathPoints : [pathPoints[0], pathPoints.at(-1)];
  endpoints.forEach(point => {
    networkEndpoints.push({ point, id });
    const endpoint = L.circleMarker(point, { radius:7, color:'#fff', weight:2, fillColor:style.color, fillOpacity:1 }).addTo(map);
    endpoint.native?.addListener?.('click', () => selectNetworkPath(id, data));
    networkLayers.push(endpoint);
  });
}
function clearWalkingPathNetwork() {
  networkLayers.forEach(layer => layer.remove?.());
  networkLayers.length = 0;
  networkEndpoints.length = 0;
  networkSegments.length = 0;
}
async function loadWalkingPathNetwork(refresh = false) {
  const request = ++walkingNetworkRequest;
  window.__mariBusWalkingPathLoad = { state:'loading' };
  try {
    const snapshot = await getDocs(collection(db, 'walkingPaths'));
    if (request !== walkingNetworkRequest) return;
    window.__mariBusWalkingPaths = snapshot.docs.map(item => ({ id:item.id, ...item.data() }));
    window.__mariBusWalkingPathLoad = { state:'ready', count:snapshot.size };
    window.dispatchEvent(new Event('maribus-walking-paths-ready'));
    renderSavedWalkingPaths();
    if (refresh && !drawing && !$('#inline-curator').hidden) status(snapshot.size ? `${snapshot.size} saved path${snapshot.size === 1 ? '' : 's'} ready to connect.` : 'No saved paths found yet.');
  } catch (error) {
    if (request !== walkingNetworkRequest) return;
    window.__mariBusWalkingPathLoad = { state:'error', message:error?.code || 'Could not load saved paths' };
    console.warn('Could not load walking path network', error);
    if (refresh && !drawing) status(`Could not load saved paths (${error?.code || 'unknown error'}).`);
  }
}
function renderSavedWalkingPaths() {
  clearWalkingPathNetwork();
  if ($('#inline-curator').hidden) return;
  (window.__mariBusWalkingPaths || []).forEach(path => drawNetworkPath(path, path.id));
  renderEndpointChecks();
}
function snapToNetwork(point) {
  let closest = null, closestDistance = 8;
  networkEndpoints.forEach(endpoint => {
    if (endpoint.id === pathId) return;
    const distance = distanceMetres(point, endpoint.point);
    if (distance < closestDistance) { closest = endpoint; closestDistance = distance; }
  });
  networkSegments.forEach(({ start, end, id }) => {
    if (id === pathId) return;
    const latitudeScale = 111320;
    const longitudeScale = latitudeScale * Math.cos(((start[0] + end[0] + point[0]) / 3) * Math.PI / 180);
    const ax = start[1] * longitudeScale, ay = start[0] * latitudeScale;
    const bx = end[1] * longitudeScale, by = end[0] * latitudeScale;
    const px = point[1] * longitudeScale, py = point[0] * latitudeScale;
    const lengthSquared = (bx - ax) ** 2 + (by - ay) ** 2;
    const ratio = lengthSquared ? Math.max(0, Math.min(1, ((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / lengthSquared)) : 0;
    const candidate = [start[0] + (end[0] - start[0]) * ratio, start[1] + (end[1] - start[1]) * ratio];
    const distance = distanceMetres(point, candidate);
    if (distance < closestDistance) { closest = { point:candidate, id }; closestDistance = distance; }
  });
  return closest ? { ...closest, distance:Math.round(closestDistance) } : null;
}
function previewConnection() {
  // Keep the centre target static. The confirmed point snaps when Add point is pressed.
}
function segmentDistance(point, start, end) {
  const scale = Math.cos(point[0] * Math.PI / 180);
  const x = (end[1] - start[1]) * scale, y = end[0] - start[0];
  const lengthSquared = x * x + y * y;
  const fraction = lengthSquared ? Math.max(0, Math.min(1, ((point[1] - start[1]) * scale * x + (point[0] - start[0]) * y) / lengthSquared)) : 0;
  return distanceMetres(point, [start[0] + fraction * y, start[1] + fraction * (end[1] - start[1])]);
}

function renderEndpointChecks() {
  const box = $('#inline-curator-endpoints');
  box.hidden = points.length < 2 || isPointFeature();
  box.replaceChildren();
  if (box.hidden) return;
  for (const [label, index] of [['Start', 0], ['End', points.length - 1]]) {
    const point = points[index], target = junctions[index];
    const joined = networkEndpoints.some(item => item.id !== pathId && distanceMetres(point, item.point) <= 5)
      || networkSegments.some(segment => segment.id !== pathId && (
        distanceMetres(point, segment.start) <= 5 || distanceMetres(point, segment.end) <= 5
        || (segment.id === target && segmentDistance(point, segment.start, segment.end) <= .25)
      ));
    const nearGoogle = referencePoints.some((end, i) => i > 0 && segmentDistance(point, referencePoints[i - 1], end) <= 8);
    const row = document.createElement('div');
    row.textContent = `${label}: ${joined ? 'Joined to a saved path' : nearGoogle ? 'Near Google’s walking line · connection unconfirmed' : referencePoints.length ? 'No nearby connection found' : 'Show Google walk to check nearby connections'}`;
    box.append(row);
  }
}

function resetShortcutTest() {
  shortcutTestRequest++;
  shortcutLine?.remove();
  shortcutLine = null;
  $('#inline-curator-test').disabled = false;
}

async function testWalkingShortcut() {
  const [from, to] = window.__mariBusGetWalkingReferenceEndpoints?.() || [];
  if (![from, to].every(point => Number.isFinite(point?.lat) && Number.isFinite(point?.lng))) {
    return status('Select a starting point and destination in the planner before testing a shortcut.');
  }
  if (!window.__mariBusTestWalkingShortcut) return status('The planner is still loading.');
  resetShortcutTest();
  const request = shortcutTestRequest;
  $('#inline-curator-test').disabled = true;
  status('Testing the trip with saved MariBus paths…');
  try {
    const { baseline, planned } = await window.__mariBusTestWalkingShortcut(from, to);
    if (request !== shortcutTestRequest) return;
    if (baseline?.path.length > 1) {
      hideWalkingReference();
      referencePoints = baseline.path;
      referenceLine = L.polyline(referencePoints, { color:'#64748b', weight:4, opacity:.58 }).addTo(map);
      const button = $('#inline-curator-reference');
      button.textContent = 'Hide Google walk';
      button.setAttribute('aria-pressed', 'true');
      renderEndpointChecks();
    }
    if (planned?.usesShortcut && planned.path.length > 1) {
      shortcutLine = L.polyline(planned.path, { color:'#c65c2e', weight:5, opacity:.9 }).addTo(map);
    }
    const google = baseline ? `Google: ${baseline.distance} · ${baseline.duration}.` : 'Google walk unavailable.';
    const result = planned?.usesShortcut ? ` MariBus (orange): ${planned.distance} · ${planned.duration}.`
      : planned ? ` Google route kept. ${planned.notice || 'No saved shortcut qualified.'}` : ' No usable walking route found.';
    status(google + result);
  } catch (error) {
    if (request === shortcutTestRequest) status('Could not complete the shortcut test. Try again.');
  } finally {
    if (request === shortcutTestRequest) $('#inline-curator-test').disabled = false;
  }
}
function hideWalkingReference() {
  referenceRequest++;
  referenceLine?.remove();
  referenceLine = null;
  referencePoints = [];
  const button = $('#inline-curator-reference');
  button.textContent = 'Show Google walk';
  button.setAttribute('aria-pressed', 'false');
  renderEndpointChecks();
}

async function showGoogleWalkingReference() {
  const button = $('#inline-curator-reference');
  if (button.getAttribute('aria-pressed') === 'true') {
    hideWalkingReference();
    status('Google walking reference hidden.');
    return;
  }
  const [tripOrigin, tripDestination] = window.__mariBusGetWalkingReferenceEndpoints?.() || [];
  const hasTrip = [tripOrigin, tripDestination].every(point => Number.isFinite(point?.lat) && Number.isFinite(point?.lng));
  if (!hasTrip && points.length < 2) return status('Choose a trip first or add two points to preview the Google walk.');
  const origin = hasTrip ? { lat:tripOrigin.lat, lng:tripOrigin.lng } : { lat:points[0][0], lng:points[0][1] };
  const destination = hasTrip ? { lat:tripDestination.lat, lng:tripDestination.lng } : { lat:points.at(-1)[0], lng:points.at(-1)[1] };
  const request = ++referenceRequest;
  button.textContent = 'Hide Google walk';
  button.setAttribute('aria-pressed', 'true');
  status('Finding Google’s walking route…');
  try {
    const response = await fetch('/api/directions', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({
      origin, destination, travel_mode:'WALK'
    }) });
    const data = await response.json();
    if (request !== referenceRequest) return;
    const encoded = data.data?.[0]?.polyline?.encodedPolyline;
    if (!response.ok || !data.success || !encoded) throw new Error('No walking reference');
    const roadPoints = decodePolyline(encoded);
    if (roadPoints.length < 2) throw new Error('Walking route is empty');
    referencePoints = roadPoints;
    referenceLine = L.polyline(roadPoints, { color:'#64748b', weight:4, opacity:.58 }).addTo(map);
    renderEndpointChecks();
    status('Grey line: Google walking route. Your drawn path stays visible.');
  } catch (error) {
    if (request !== referenceRequest) return;
    hideWalkingReference();
    console.warn('Google walking reference unavailable', error);
    status('Google has no usable walking reference here. You can still draw the real path.');
  }
}
function setClearImagery(enabled) {
  const nativeMap = map?.native;
  if (!nativeMap) return;
  nativeMap.setMapTypeId(enabled ? 'satellite' : previousMapType || 'roadmap');
  $('#inline-curator-imagery').setAttribute('aria-pressed', String(enabled));
}

function setOpen(open) {
  if (open) {
    document.body.classList.remove('destination-search-open');
    $('#destination-search-close').hidden = true;
    $('#journey-to')?.blur();
  }
  const editor = $('#inline-curator');
  if (open && editor.hidden) {
    previousMapType = map?.native?.getMapTypeId?.();
    if (previousMapType === 'hybrid') setClearImagery(true);
  } else if (!open && !editor.hidden) {
    setClearImagery(false);
    previousMapType = undefined;
  }
  editor.hidden = !open;
  renderSavedWalkingPaths();
  document.body.classList.toggle('walking-path-editing', open);
  $('#curate-route-main').setAttribute('aria-expanded', String(open));
  $('#curate-route-main').classList.toggle('active', open);
  if (open && db) void loadWalkingPathNetwork(true);
  if (!open) { clearDrawing(); pathId = undefined; }
}

// The editor is intentionally opened only from the main menu. Normal riders
// stay in the destination-first journey flow and never have to work around
// map-editing controls.
function openContributorMode() {
  setOpen(true);
  status('Contributor mode. Draw or edit a walking path, then exit to return to route planning.');
}
function startDrawing() {
  drawing = !drawing;
  $('#inline-curator').classList.toggle('drawing', drawing);
  document.body.classList.toggle('drawing-walking-path', drawing);
  map?.native?.setOptions?.({ draggable:true });
  if (drawing) {
    status('Move the map until the centre target is on the path, then press Add point.');
    $('#inline-curator-draw').textContent = 'Finish drawing';
    $('#inline-curator-add-point').hidden = false;
    previewConnection();
  } else if (points.length < minimumPoints()) {
    status(isPointFeature() ? 'Add the entrance or exit point first.' : 'Add at least two points to save a walking path.');
    $('#inline-curator-draw').textContent = 'Start drawing';
    $('#inline-curator-add-point').hidden = true;
  } else {
    status(`${points.length} walking points ready to save.`);
    $('#inline-curator-draw').textContent = 'Edit path';
    $('#inline-curator-add-point').hidden = true;
  }
}
function addPointAtMapCentre() {
  if (!drawing) return;
  if (isPointFeature() && points.length) return status('Undo the existing point to place a different entrance.');
  const centre = map?.native?.getCenter?.();
  const lat = centre?.lat?.(), lng = centre?.lng?.();
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return status('Map location is still loading. Try again in a moment.');
  const snapped = snapToNetwork([lat, lng]);
  points.push(snapped?.point || [lat, lng]); redraw();
  junctions.push(snapped?.id || '');
  status(snapped
    ? `Connected to the existing path (${snapped.distance} m away).`
    : `${points.length} point${points.length === 1 ? '' : 's'} added. Move the map and add another point, or finish drawing.`);
}
async function save() {
  if (recordingWatch !== null) return status('Stop recording and review the draft before publishing.');
  const name = $('#inline-curator-name').value.trim();
  if (points.length < minimumPoints()) return status(isPointFeature() ? 'Add the entrance or exit point first.' : 'Draw at least two points for the walking path.');
  if (!db) return status('Map contributions are still loading. Try again in a moment.');
  try {
    const id = pathId || `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') || 'walking-path'}-${Date.now().toString(36)}`;
    await setDoc(doc(db, 'walkingPaths', id), {
      name:name || 'Unnamed walking path',
      pathType:selectedPathType(),
      pathAttributes:isPointFeature() ? [] : pathAttributes(),
      pathPurpose:isPointFeature() ? '' : $('#inline-curator-purpose').value,
      status:'published',
      // Firestore does not support nested arrays, so each coordinate is stored
      // as a named object instead of [lat, lng].
      points:points.map(([lat,lng], index) => ({
        lat:Number(lat.toFixed(6)), lng:Number(lng.toFixed(6)),
        ...(junctions[index] ? { junctionPathId:junctions[index] } : {}),
      })),
      start:{ lat:points[0][0], lng:points[0][1] },
      destination:{ lat:points.at(-1)[0], lng:points.at(-1)[1] },
      updatedAt:serverTimestamp(),
      ...(pathId ? {} : { createdAt:serverTimestamp() }),
    }, { merge:true });
    // Public contributors can create paths but cannot overwrite an already
    // published path. Reset so the next contribution always gets a new ID.
    pathId = undefined;
    clearDrawing();
    $('#inline-curator-name').value = '';
    // The route planner reads this shared in-memory list. Reload after every
    // save so a contribution is immediately eligible for a new journey search,
    // not merely visible as a line on the editor map.
    await loadWalkingPathNetwork(true);
    status('Walking path published and ready for route searches. You can now draw another path.');
  } catch (error) {
    console.error('Could not save walking path', error);
    const reason = error?.code || error?.message || 'unknown error';
    status(`Could not save (${reason}). Please try again.`);
  }
}
async function deleteSelectedPath() {
  if (!pathId) return status('Select a saved path first.');
  if (!confirm('Delete this walking path? This cannot be undone.')) return;
  try {
    await deleteDoc(doc(db, 'walkingPaths', pathId));
    clearDrawing();
    pathId = undefined;
    $('#inline-curator-name').value = '';
    await loadWalkingPathNetwork(true);
    status('Walking path deleted.');
  } catch (error) {
    console.error('Could not delete walking path', error);
    status(`Could not delete (${error?.code || error?.message || 'unknown error'}).`);
  }
}

async function initialize() {
  map = window.__mariBusMap;
  if (!map) return;
  try {
    const response = await fetch('/api/config');
    const config = await response.json();
    if (!config.firebase_enabled) throw new Error('Firebase unavailable');
    const firebaseApp = getApps()[0] || initializeApp(config.firebase_config);
    db = getFirestore(firebaseApp);
    await loadWalkingPathNetwork();
  } catch (error) {
    window.__mariBusWalkingPathLoad = { state:'error', message:'Saved path service unavailable' };
    console.warn('Inline curator unavailable', error);
  }

  window.openMariBusContributorMode = openContributorMode;
  window.dispatchEvent(new Event('maribus-contributor-ready'));
  $('#curate-route-main').addEventListener('click', openContributorMode);
  $('#inline-curator-draw').addEventListener('click', startDrawing);
  $('#inline-curator-record').addEventListener('click', recordWalk);
  $('#inline-curator-draft').addEventListener('click', () => {
    if (recordingWatch !== null) return status('Stop recording before saving the draft.');
    try {
      localStorage.setItem('maribus-walking-draft', JSON.stringify({ points, junctions, name:$('#inline-curator-name').value }));
      status('Draft saved on this device. Use Restore draft to reopen it.');
    } catch { status('Device storage is unavailable. Keep this page open to review the draft.'); }
  });
  $('#inline-curator-restore').addEventListener('click', () => {
    if (recordingWatch !== null || points.length) return status('Finish or clear the current path before restoring a draft.');
    try {
      const draft = JSON.parse(localStorage.getItem('maribus-walking-draft'));
      if (!Array.isArray(draft?.points) || !draft.points.every(point => Array.isArray(point) && point.length === 2 && point.every(Number.isFinite))) return status('No saved draft found.');
      clearDrawing();
      pathId = undefined;
      recordedDraft = true;
      points = draft.points;
      junctions = draft.junctions || points.map(() => null);
      $('#inline-curator-name').value = draft.name || '';
      redraw();
      status('Draft restored. Review the route and connections before publishing.');
    } catch { status('Could not restore the saved draft.'); }
  });
  for (const end of ['start', 'end']) {
    $(`#inline-curator-trim-${end}`).addEventListener('click', () => {
      if (recordingWatch !== null) return;
      if (end === 'start') { points.shift(); junctions.shift(); }
      else { points.pop(); junctions.pop(); }
      redraw();
      status('Draft trimmed. Review both ends and their connections before publishing.');
    });
  }
  window.addEventListener('pagehide', () => stopRecording(''));
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && recordingWatch !== null) stopRecording('Recording paused when the page was hidden. Review this draft before continuing.');
  });
  $('#inline-curator-add-point').addEventListener('click', addPointAtMapCentre);
  $('#inline-curator-reference').addEventListener('click', showGoogleWalkingReference);
  $('#inline-curator-test').addEventListener('click', testWalkingShortcut);
  $('#inline-curator-imagery').addEventListener('click', event => {
    setClearImagery(event.currentTarget.getAttribute('aria-pressed') !== 'true');
  });
  $('#inline-curator-undo').addEventListener('click', () => {
    if (!points.length) return;
    points.pop(); junctions.pop(); redraw();
    status(points.length ? `${points.length} point${points.length === 1 ? '' : 's'} remaining.` : 'All points removed.');
  });
  $('#inline-curator-save').addEventListener('click', save);
  $('#inline-curator-delete').addEventListener('click', deleteSelectedPath);
  $('#inline-curator-close').addEventListener('click', () => setOpen(false));
  $('.inline-curator-kind').addEventListener('change', redraw);
  $('.inline-curator-details').addEventListener('change', redraw);
  map.native?.addListener?.('idle', previewConnection);
}

if (window.__mariBusMap) initialize();
else window.addEventListener('maribus-map-ready', initialize, { once:true });
