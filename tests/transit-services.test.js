const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const context = { window:{} };
vm.createContext(context);
vm.runInContext(fs.readFileSync('static/transit-services.js','utf8'), context);
const services = context.window.MariBusTransitServices;
const cornerPath = [{ lat:3, lng:101 }, { lat:3.001, lng:101 }, { lat:3.001, lng:101.001 }];
const roundedPath = services.smoothTransitDisplayPath(cornerPath);
assert.ok(roundedPath.length > cornerPath.length);
assert.equal(roundedPath[0], cornerPath[0]);
assert.equal(roundedPath.at(-1), cornerPath.at(-1));
assert.equal(cornerPath.length, 3, 'display rounding leaves GPS geometry unchanged');
assert.deepEqual(Array.from(services.guidanceStationPriority(['now','next','exit'],0)), [0,1,2]);
assert.deepEqual(Array.from(services.guidanceStationPriority(['now','exit'],0)), [0,1], 'next and get-off label must not duplicate');
assert.deepEqual(Array.from(services.guidanceStationPriority(['exit'],0)), [0]);
assert.equal(services.placeCategory({ source_agency:'rapid-rail-kl', stop_id:'SP25' }), 'rail');
assert.equal(services.placeCategory({ source_agency:'rapid-rail-kl', stop_id:'BRT1' }), 'bus');
assert.equal(services.placeCategory({ source_agency:'rapid-bus-kl', stop_id:'1006286' }), 'bus');
assert.equal(services.placeCategory({ types:['shopping_mall'] }), 'mall');
assert.equal(services.placeCategory({ types:['subway_station'] }), 'rail');
assert.equal(services.placeCategory({ types:['restaurant'] }), 'restaurant');
assert.equal(services.placeCategory({ name:'LRT Avenue shopping address' }), 'place', 'names alone must not turn places into stations');
const searchStops = [{ source_agency:'rapid-bus-kl', stop_id:'bus-1' }, { source_agency:'rapid-rail-kl', stop_id:'SP25' },
  { source_agency:'rapid-rail-kl', stop_id:'BRT1' }, { source_agency:'rapid-rail-kl', stop_id:'SP24' }];
assert.deepEqual(Array.from(services.railFirstSearchStops(searchStops), stop => stop.stop_id), ['SP25','SP24','bus-1','BRT1']);
assert.equal(searchStops[0].stop_id, 'bus-1', 'ranking must not mutate the source list');
const outboundSJ02 = { line:{ short_name:'SmartSJ02' }, headsign:'LRT SS 18', departure_stop:{ name:"Lotus’s Puchong" } };
assert.equal(services.conflictsWithSJ02Boarding(outboundSJ02), true);
assert.equal(services.conflictsWithSJ02Boarding({ ...outboundSJ02, departure_stop:{ name:"Lotus's Puchong (Opp)" } }), true);
assert.equal(services.conflictsWithSJ02Boarding({ ...outboundSJ02, departure_stop:{ name:'LRT Pusat Bandar Puchong (SJ735)' } }), false);
assert.equal(services.conflictsWithSJ02Boarding({ ...outboundSJ02, headsign:'LRT Pusat Bandar Puchong' }), false);
assert.equal(services.conflictsWithSJ02Boarding({ ...outboundSJ02, headsign:'' }), false);
assert.equal(services.conflictsWithSJ02Boarding({ ...outboundSJ02, line:{ short_name:'600' } }), false);
const providerLoopSJ02 = { ...outboundSJ02, headsign:'LRT Pusat Bandar Puchong',
  departure_stop:{ name:"Lotus's Puchong", location:{ lat:3.035177, lng:101.616545 } },
  arrival_stop:{ name:'Sunway Pinnacale/BRT Sunway Lagoon', location:{ lat:3.07157, lng:101.61062 } },
};
assert.equal(services.conflictsWithSJ02Boarding(providerLoopSJ02), true, 'loop headsign must not hide the obsolete northbound stop');
assert.equal(services.conflictsWithSJ02Boarding({ ...providerLoopSJ02,
  departure_stop:{ name:"Lotus's Puchong", location:{ lat:() => 3.035177, lng:() => 101.616545 } },
}), true, 'accept native Google coordinate accessors');
assert.equal(services.conflictsWithSJ02Boarding({ ...providerLoopSJ02,
  arrival_stop:{ name:'LRT Pusat Bandar Puchong', location:{ lat:3.03344, lng:101.61619 } },
}), false, 'preserve return travel towards SJ735');

// Exercise the adapter that feeds OTP journeys into the existing guidance UI.
const html = fs.readFileSync('index.html', 'utf8');
const boardingContext = {
  Date, Intl, google:{ maps:{ TravelMode:{ TRANSIT:'TRANSIT', WALKING:'WALKING' } } },
  googleStepPoint:point => point,
  walkingPathDistance:(a, b) => Math.hypot(a.lat - b.lat, a.lng - b.lng) * 111000,
  formatJourneyDuration:minutes => `${minutes} min`,
};
vm.createContext(boardingContext);
const joinStart = html.indexOf('        function joinBoardingWalk(');
vm.runInContext(html.slice(joinStart, html.indexOf('        function walkingConnectionReportHtml(', joinStart)), boardingContext);
const boardStop = { lat:3.033481, lng:101.61616 };
const boardRequested = new Date('2026-12-02T10:00:00Z');
const boardWalk = { legs:[{ duration:{ value:1020 }, steps:[{ travel_mode:'WALKING', path:['bridge'], distance:{ value:1400 } }] }] };
const boardRoute = { legs:[{ steps:[{ travel_mode:'TRANSIT', path:['bus'], duration:{ value:660 }, transit:{
  line:{ short_name:'SmartSJ02' }, departure_stop:{ location:boardStop },
  departure_time:{ value:new Date('2026-12-02T10:18:00Z') }, arrival_time:{ value:new Date('2026-12-02T10:29:00Z') },
} }, { travel_mode:'WALKING', path:['exit'], duration:{ value:300 } }] }] };
const joinedBoarding = boardingContext.joinBoardingWalk(boardRoute, boardWalk, boardStop, boardRequested, 'SJ02');
assert.equal(joinedBoarding.boardingStopSource, 'SJ735');
assert.equal(joinedBoarding.legs[0].duration.value, 2040, 'total includes walk, wait, ride and final walk');
assert.equal(joinedBoarding.legs[0].steps[0].path[0], 'bridge');
boardRoute.legs[0].steps[0].transit.departure_stop.location = { lat:3.04, lng:101.61616 };
assert.equal(boardingContext.joinBoardingWalk(boardRoute, boardWalk, boardStop, boardRequested, 'SJ02'), null, 'reject a departure from another stop');
boardRoute.legs[0].steps[0].transit.departure_stop.location = boardStop;
boardRoute.legs[0].steps[0].transit.departure_time.value = new Date('2026-12-02T10:10:00Z');
assert.equal(boardingContext.joinBoardingWalk(boardRoute, boardWalk, boardStop, boardRequested, 'SJ02'), null, 'reject a bus that leaves before the walk finishes');
const walkingCacheContext = { window:{ __mariBusWalkingPaths:[] }, setTimeout, clearTimeout, Date };
let walkingProviderCalls = 0;
walkingCacheContext.fetchWalkingRoute = async () => {
  walkingProviderCalls++;
  return { legs:[{ duration:{ value:100 }, steps:[{ path:[], duration:{ value:100 } }] }] };
};
vm.createContext(walkingCacheContext);
vm.runInContext(html.slice(html.indexOf('        const walkingRequestCache ='), html.indexOf('        function fetchWalkingRoute(')), walkingCacheContext);
(async () => {
  const from = { lat:3, lng:101 }, to = { lat:3.01, lng:101.01 };
  const [one, two] = await Promise.all([
    walkingCacheContext.requestWalkingRoute(from, to), walkingCacheContext.requestWalkingRoute(from, to),
  ]);
  assert.equal(walkingProviderCalls, 1, 'identical concurrent walks share one provider request');
  one.legs[0].duration.value = 999;
  assert.equal(two.legs[0].duration.value, 100, 'route consumers cannot mutate another cached walk');
  await walkingCacheContext.requestWalkingRoute(from, to);
  assert.equal(walkingProviderCalls, 1);
  walkingCacheContext.window.__mariBusWalkingPaths = [{ id:'edited-path' }];
  await walkingCacheContext.requestWalkingRoute(from, to);
  assert.equal(walkingProviderCalls, 2, 'updated path network invalidates cached walks');
})().catch(error => { console.error(error); process.exitCode = 1; });
// Regression: Google's Alam Sutera transit pin cannot reach its walking
// entrance through Google routing without a kilometre-scale detour.
const stationNetwork = { window:{ __mariBusWalkingPaths:[{
  id:'alam-sutera-contribution-fixture', name:'Station crossing', points:[
    { lat:3.054714, lng:101.656386 }, { lat:3.054858, lng:101.656826 },
    { lat:3.054533, lng:101.656976 }, { lat:3.054696, lng:101.657335 },
    { lat:3.054772, lng:101.6573 }, { lat:3.054342, lng:101.65628 },
    { lat:3.054216, lng:101.656072 },
  ],
}] } };
vm.createContext(stationNetwork);
vm.runInContext(html.slice(html.indexOf('        const verifiedWalkingPaths ='), html.indexOf('        function applyContributedWalkingPaths(')), stationNetwork);
const stationGraph = stationNetwork.buildWalkingPathNetwork();
const stationPin = stationGraph.nodes.findIndex(point => point.lat === 3.05458 && point.lng === 101.65648);
const streetExit = stationGraph.nodes.findIndex(point => point.lat === 3.054216 && point.lng === 101.656072);
assert.ok(stationPin >= 0 && streetExit >= 0);
const stationWalkMetres = stationGraph.shortestPath(stationPin).dist[streetExit];
assert.ok(stationWalkMetres > 300 && stationWalkMetres < 330);
// Transit egress must use the connected-network planner, not retain the detour.
const exitContext = {
  window:{ __mariBusWalkingPathLoad:{ state:'ready' }, __mariBusWalkingPaths:[{ id:'station-bridge' }] },
  Date, Intl, availableWalkingPaths:() => [{ id:'station-bridge' }],
  google:{ maps:{ TravelMode:{ WALKING:'WALKING', TRANSIT:'TRANSIT' } } },
  googleStepPoint:point => point, formatJourneyDuration:value => `${value} min`,
  requestGoogleWalkingJourney:async () => ({ legs:[{ duration:{ value:840 }, distance:{ value:1000 },
    steps:[{ travel_mode:'WALKING', contributedPath:'Station bridge', path:['shortcut'], duration:{ value:840 } }] }] }),
};
vm.createContext(exitContext);
const exitStart = html.indexOf('        async function refineTransitExitWalks(');
vm.runInContext(html.slice(exitStart, html.indexOf('        async function tryGoogleTransitJourney(', exitStart)), exitContext);
const exitResponse = { routes:[{ legs:[{ duration:{ value:5000 }, distance:{ value:6000 }, steps:[
  { travel_mode:'TRANSIT', path:['rail'], transit:{ arrival_stop:{ location:{ lat:3, lng:101 } } } },
  { travel_mode:'WALKING', path:['detour'], duration:{ value:4020 }, distance:{ value:5000 } },
] }] }] };
exitContext.refineTransitExitWalks(exitResponse, { lat:3.01, lng:101 }).then(result => {
  assert.equal(result.routes[0].legs[0].duration.value, 1820);
  assert.equal(result.routes[0].legs[0].steps[1].contributedPath, 'Station bridge');
  assert.deepEqual(Array.from(result.routes[0].overview_path), ['rail', 'shortcut']);
  assert.equal(result.routes[0].exitConnectionReport.load, 'ready');
  assert.equal(result.routes[0].exitConnectionReport.contributedCount, 1);
}).catch(error => { console.error(error); process.exitCode = 1; });
const adapterStart = html.indexOf('        function otpGuidanceRoute(');
const adapterEnd = html.indexOf('        let multimodalSearchRevision', adapterStart);
const adapterContext = {
  Intl, Date, Number,
  google:{ maps:{ LatLng:class { constructor(lat, lng) { this.lat = () => lat; this.lng = () => lng; } },
    TravelMode:{ WALKING:'WALKING', TRANSIT:'TRANSIT' },
    geometry:{ encoding:{ decodePath:value => value ? [{ lat:() => 3, lng:() => 101 }, { lat:() => 3.1, lng:() => 101.1 }] : [] } } } },
  formatJourneyDuration:value => `${Math.ceil(value)} min`,
  safeRouteColor:value => value || '#2563eb',
  googleStepPoint:value => ({ lat:value.lat(), lng:value.lng() }),
  closestWalkingPathIndex:() => ({ metres:0, distance:0 }),
};
vm.createContext(adapterContext);
vm.runInContext(html.slice(adapterStart, adapterEnd), adapterContext);
const otpRide = { transitLeg:true, mode:'SUBWAY', duration:300, distance:1500, startTime:1800000000000, endTime:1800000300000,
  from:{ name:'Board', lat:3, lon:101 }, to:{ name:'Exit', lat:3.1, lon:101.1 },
  intermediatePlaces:[{ name:'Middle', lat:3.05, lon:101.05, stop:{ code:'SP25' } }],
  route:{ shortName:'SPL', color:'76232f' }, headsign:'Putra Heights', legGeometry:{ points:'fixture' } };
const converted = adapterContext.otpGuidanceRoute({ duration:300, startTime:otpRide.startTime, endTime:otpRide.endTime, legs:[otpRide] });
assert.equal(converted.provider, 'opentripplanner');
assert.equal(converted.legs[0].steps[0].transit.num_stops, 2);
assert.equal(converted.legs[0].steps[0].railStops[1].code, 'SP25');
assert.equal(converted.legs[0].steps[0].transit.headsign, 'Putra Heights');
assert.equal(adapterContext.otpGuidanceRoute({ duration:300, legs:[{ ...otpRide, legGeometry:null }] }), null);
assert.equal(adapterContext.otpGuidanceRoute({ duration:300, legs:[{ ...otpRide, transitLeg:false, mode:'BICYCLE' }] }), null);
const walkConverted = adapterContext.otpGuidanceRoute({ duration:300, legs:[{ ...otpRide, transitLeg:false, mode:'WALK' }] });
assert.equal(walkConverted.legs[0].steps[0].travel_mode, 'WALKING');

assert.equal(services.JourneyState.ON_BUS, 'ON_BUS');
assert.equal(services.adviseLeaveNow({ walkingSeconds:480, busMinutes:14 }).tone, 'likely');
assert.equal(services.adviseLeaveNow({ walkingSeconds:480, busMinutes:18 }).tone, 'plenty');
assert.equal(services.adviseLeaveNow({ walkingSeconds:720, busMinutes:7, nextBusMinutes:21 }).tone, 'miss');
assert.equal(services.adviseLeaveNow({ walkingSeconds:600, busMinutes:NaN }).tone, 'unknown');
assert.equal(services.occupancy('MANY_SEATS_AVAILABLE').label, 'Seats available');
assert.equal(services.occupancy('UNSUPPORTED_VALUE'), null);

const observed = 1800000000000;
assert.equal(services.isFreshVehicle(observed / 1000, observed + 89999), true);
assert.equal(services.isFreshVehicle(observed, observed + 90001), false);
assert.equal(services.isFreshVehicle(new Date(observed).toISOString(), observed), true);
assert.equal(services.isFreshVehicle(null, observed), false);
assert.equal(services.isFreshVehicle('invalid', observed), false);
assert.equal(services.isFreshVehicle(observed + 60000, observed), false);

console.log('Transit service tests passed');
assert.equal(services.canReachDeparture(120, 180000, 0), true);
assert.equal(services.canReachDeparture(121, 180000, 0), false);
assert.equal(services.canReachDeparture(120, undefined, 0), null);
const arrival = { accuracy:8, endpointDistance:9, pathDistance:4, remainingDistance:12 };
assert.equal(services.walkingArrivalCandidate(arrival), true);
assert.equal(services.walkingArrivalCandidate({ ...arrival, accuracy:40 }), false);
assert.equal(services.walkingArrivalCandidate({ ...arrival, endpointDistance:35 }), false);
assert.equal(services.walkingArrivalCandidate({ ...arrival, remainingDistance:180 }), false);
assert.equal(services.walkingArrivalCandidate({ ...arrival, pathDistance:25 }), false);
assert.equal(services.walkingArrivalCandidate({ ...arrival, remainingDistance:NaN }), false);
const cache = new services.StaticApiCache();
assert.equal(services.onboardElapsedSeconds(600, 2000, 500, 10), 150);
assert.equal(services.onboardElapsedSeconds(600, 2000, 3000, 10), 600);
assert.equal(services.onboardElapsedSeconds(600, 2000, 500, 120), 0);
assert.equal(services.onboardElapsedSeconds(600, 0, undefined, undefined), 0);
const beforeStop = { stopsToExit:2 };
const mistakenExit = { stopsToExit:0 };
let confirmed = services.confirmStopProgress(beforeStop, mistakenExit, null, 1000);
assert.equal(confirmed.progress.stopsToExit, 2);
confirmed = services.confirmStopProgress(beforeStop, mistakenExit, confirmed.pending, 7000);
assert.equal(confirmed.progress.stopsToExit, 0);
let corrected = services.confirmStopProgress(mistakenExit, beforeStop, null, 8000);
corrected = services.confirmStopProgress(mistakenExit, beforeStop, corrected.pending, 14000);
assert.equal(corrected.progress.stopsToExit, 2);
assert.equal(services.canMakeTransfer(180, 3600, 3900), true);
assert.equal(services.canMakeTransfer(181, 3600, 3900), false);
assert.equal(services.canMakeTransfer(120, 90000, 90300), true);
assert.equal(services.canMakeTransfer(NaN, 3600, 3900), false);
const cachedArrivals = cache.rebaseArrivals({ cache_info:{}, data:[
  { arrival_at:new Date(Date.now() + 600000).toISOString() },
  { arrival_at:new Date(Date.now() - 120000).toISOString() },
  { arrival_time:'25:00:00' },
] });
assert.equal(cachedArrivals.data.length, 1);
assert.equal(cachedArrivals.data[0].minutes, 10);
