// Contract fixtures follow app.py get_stops/plan_nearby_journey. No live provider claims.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const vm = require('node:vm');
const ts = require('typescript');
const compiled = ts.transpileModule(fs.readFileSync('lib/journeys.ts','utf8'), {compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText;
const context = {exports:{}, URL, URLSearchParams, fetch}; vm.runInNewContext(compiled, context);
const j = context.exports;
assert.equal(j.stopSearchQuery('IOI MALL PUCHONG', 'rapid-rail-kl'), 'IOI PUCHONG JAYA');
assert.equal(j.stopSearchQuery('IOI MALL PUCHONG', 'rapid-bus-kl'), 'IOI MALL PUCHONG');
assert.equal(j.stopSearchQuery('IOI City Mall', 'rapid-rail-kl'), 'IOI City Mall');
assert.equal(j.stopSearchQuery('LRT Pusat Bandar Puchong', 'rapid-rail-kl'), 'Pusat Bandar Puchong');
assert.equal(j.journeyTimingLabel({timing_source:'frequency_estimate',headway_seconds:300}), 'Estimated · every 5 min');
assert.equal(j.journeyTimingLabel({timing_source:'scheduled'}), 'Scheduled');
assert.equal(j.journeyTimingLabel({timing_source:'frequency_estimate',headway_seconds:300,transfers:1}), 'Estimated');
const place = {id:'rail:1', name:'Pusat Bandar Puchong',lat:3.03,lng:101.61,kind:'rail'};
assert.equal(j.validPlace(place),true);
assert.equal(j.validPlace({...place,lat:91}),false);
assert.equal(j.restorePlaces('{broken').length,0);
assert.equal(j.restorePlaces(JSON.stringify([place,{...place,lat:Infinity}])).length,1);
assert.equal(j.remember([place],place).length,1);
assert.equal(j.remember([], {...place,kind:'location'}).length,0,'GPS positions are never persisted');
assert.equal(j.malaysiaClock(Date.parse('2026-12-08T16:01:00Z')).date,'2026-12-09');
assert.equal(j.serviceTimestamp('2026-12-08','25:10:00'),Date.parse('2026-12-09T01:10:00+08:00'));
assert.equal(j.serviceTimestamp('2026-12-08','-01:10:00'),Date.parse('2026-12-07T22:50:00+08:00'));
assert.equal(j.displayTime(j.serviceTimestamp('2026-12-08','25:10:00')),'1:10 am');
assert.ok(Number.isNaN(j.serviceTimestamp('2026-12-08','12:99')));
assert.ok(Number.isNaN(j.serviceTimestamp('2026-12-08',['12:00'])));
assert.equal(j.routeColor('javascript:bad'),'#525B65');
assert.equal(j.lineDisplayKey('SAL'),'SAL');
assert.equal(j.lineDisplayKey('Shah Alam Line'),'SAL');
assert.equal(j.lineDisplayKey('LRT3'),'SAL');
assert.equal(j.lineDisplayKey('KJL'),'');
assert.equal(j.displayLineColor('SAL','#FF00FF'),'#0aa4dd');
assert.equal(j.displayLineColor('Shah Alam Line',''),'#0aa4dd');
assert.equal(j.displayLineColor('KJL','#D50032'),'#D50032');
assert.equal(j.routeInk('FFFF00'),'#111111');
assert.equal(j.routeInk('76232F'),'#ffffff');
assert.throws(()=>j.apiBase('http://public.example'),/HTTPS/);
const stop = {stop_id:'SP25',stop_name:'Pusat Bandar Puchong',distance_m:390};
const stationFixture={...stop,stop_code:'SP25',stop_lat:3.03,stop_lon:101.61};
assert.equal(j.stopSuggestions([stationFixture],'rapid-rail-kl')[0].detail,'Rail station · SP25');
assert.equal(j.stopSuggestions([stationFixture],'ktmb')[0].place.kind,'rail');
assert.equal(j.stopSuggestions([{...stationFixture,stop_code:'BRT4'}],'rapid-rail-kl')[0].detail,'Bus stop · BRT4');
assert.equal(j.stopSuggestions([{...stationFixture,stop_lat:null}],'rapid-bus-kl').length,0);
const journey = {route_short_name:'SPL',route_color:'76232F',departure_time:'23:50:00',arrival_time:'24:10:00',from_stop:stop,to_stop:stop,total_minutes:30,walk_minutes:10,transfers:0};
assert.equal(j.normalizeJourneys([{...journey,transfers:1,legs:[null,null]}], '', '2026-12-08').length,0);
const normalized = j.normalizeJourneys([journey],'rapid-rail-kl','2026-12-08');
assert.equal(normalized[0].destinationTime,Date.parse('2026-12-09T00:15:00+08:00'),'ETA includes final walking leg across midnight');
const sal = {...journey, route_short_name:'SAL', route_color:'FF00FF', transfers:1, legs:[
  {route_id:'SA',route_short_name:'SAL',route_color:'FF00FF',departure_time:'12:00',arrival_time:'12:30'},
  {route_id:'KJ',route_short_name:'KJL',route_color:'D50032',departure_time:'12:35',arrival_time:'13:00'},
]};
const salNormalized = j.normalizeJourneys([sal],'rapid-rail-kl','2026-12-08')[0];
assert.equal(salNormalized.route_color,'#0aa4dd','SAL badge uses the published colour');
assert.equal(salNormalized.legs[0].route_color,'#0aa4dd','SAL leg keeps the published colour');
assert.equal(salNormalized.legs[1].route_color,'#D50032','other line colours are unchanged');
assert.equal(j.normalizeJourneys([{...journey,total_minutes:-1}], '', '2026-12-08').length,0);
assert.equal(j.normalizeJourneys([{...journey,transfers:1,legs:[]}], '', '2026-12-08').length,0,'incomplete transfers are not shown as direct rides');
assert.equal(j.stopPlaces([null,{stop_id:'x',stop_name:'bad',stop_lat:null,stop_lon:101}], 'rapid-rail-kl').length,0);
const second = {...normalized[0],walk_minutes:0,destinationTime:normalized[0].destinationTime+60000};
assert.equal(j.rankJourneys([second,...normalized])[0].destinationTime,normalized[0].destinationTime);
assert.equal(j.rankJourneys([...normalized,second],'walking')[0].walk_minutes,0);
const alternative={...second,trip_id:'alternative-trip',departure_time:'24:15:00',arrival_time:'24:35:00'};
const rejected=new Set([j.journeyKey(normalized[0])]);
assert.deepEqual(j.unrejectedJourneys([...normalized,alternative],rejected),[alternative],'a route rejected after checked walking must not remain a candidate');
const seen = [];
const server = http.createServer((req,res)=>{
  seen.push(req.url); const url=new URL(req.url,'http://localhost');
  res.setHeader('content-type','application/json');
  if(url.pathname==='/slow') return;
  if(url.pathname==='/limited') {res.statusCode=429;return res.end('{}');}
  if(url.pathname==='/broken') return res.end('{');
  if(url.pathname==='/invalid') return res.end(JSON.stringify({success:true,data:{}}));
  res.end(JSON.stringify({success:true,data:url.pathname==='/api/stops' ? [{stop_id:'SP25',stop_name:place.name,stop_lat:place.lat,stop_lon:place.lng}] : [journey]}));
});
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const base=`http://127.0.0.1:${server.address().port}`;
 try {
  const signal=new AbortController().signal;
  const response=await j.apiRequest('/api/stops',{q:'Puchong & IOI',agency:'rapid-rail-kl'},signal,base);
  assert.equal(j.stopPlaces(response.data,'rapid-rail-kl')[0].kind,'rail');
  assert.ok(seen[0].includes('q=Puchong+%26+IOI'),'query safely encoded');
  const routes=await j.apiRequest('/api/journeys/nearby',{from_lat:'3.03',from_lng:'101.61'},signal,base);
  assert.equal(j.normalizeJourneys(routes.data,'rapid-rail-kl','2026-12-08').length,1);
  await assert.rejects(j.apiRequest('/limited',{},signal,base),/wait a moment/);
  await assert.rejects(j.apiRequest('/invalid',{},signal,base),/could not complete/);
  await assert.rejects(j.apiRequest('/broken',{},signal,base));
  const c=new AbortController(), pending=j.apiRequest('/slow',{},c.signal,base);setTimeout(()=>c.abort(),30);
  await assert.rejects(pending,/abort/i);
  console.log('Native journey checks passed: real HTTP fixture requests, malformed responses, rate limits, aborts, midnight ETA, sorting, colours and saved-place validation');
 } finally {server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
})().catch(e=>{console.error(e);process.exitCode=1;});
