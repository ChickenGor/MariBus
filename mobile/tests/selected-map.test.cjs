const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript'),http=require('node:http');
const compile=p=>ts.transpileModule(fs.readFileSync(p,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText;
const jctx={exports:{},URL,URLSearchParams,fetch};vm.runInNewContext(compile('lib/journeys.ts'),jctx);
const ctx={exports:{},URL,URLSearchParams,fetch,require:()=>jctx.exports};vm.runInNewContext(compile('lib/selected-map.ts'),ctx);
const m=ctx.exports,fixture=JSON.parse(fs.readFileSync('tests/fixtures/puchong-selected-route.json','utf8'));
const leg={route_id:'PH',trip_id:'SPL_MonFri_0',route_short_name:'SPL',route_color:'76232F',departure_time:'12:02',arrival_time:'12:04'};
const selected=m.trimRoute(fixture.data,'SP25','SP24',leg);
assert.equal(selected.stops.length,2);assert.equal(selected.schematic,false,'actual SPL geometry must align');
assert.ok(selected.coordinates.length>=2&&selected.coordinates.length<fixture.data.shape.length,'only selected segment');
assert.equal(selected.terminus,'SENTUL TIMUR');
assert.ok(m.distance(selected.coordinates[0],selected.stops[0].coordinate)<150);
assert.ok(m.distance(selected.coordinates.at(-1),selected.stops.at(-1).coordinate)<150);
assert.throws(()=>m.trimRoute(fixture.data,'SP24','SP25',leg),/direction/);
assert.throws(()=>m.trimRoute(fixture.data,'missing','SP24',leg),/direction/);
assert.equal(m.trimRoute({...fixture.data,shape:[]},'SP25','SP24',leg).schematic,true);
assert.throws(()=>m.trimRoute({stops:[{stop_id:'x',stop_name:'bad',stop_lon:NaN,stop_lat:3}]},'x','y',leg),/invalid/);
const synthetic={stops:[['A',0,0],['B',.001,.001],['C',0,0],['D',.002,0]].map(([id,x,y])=>({stop_id:id,stop_name:id,stop_lon:x,stop_lat:y})),shape:[[0,0],[.001,0],[.001,.001],[0,.001],[0,0],[.002,0]].map(([lon,lat])=>({lon,lat}))};
const loop=m.trimRoute(synthetic,'C','D',leg);assert.equal(loop.schematic,false);assert.equal(loop.coordinates.length,2,'later loop section is not confused with first lap');
const getStop=id=>{const s=fixture.data.stops.find(s=>s.stop_id===id);return {stop_id:id,stop_name:s.stop_name,distance_m:0};};
const place=id=>{const s=fixture.data.stops.find(s=>s.stop_id===id);return {id,name:s.stop_name,lng:s.stop_lon,lat:s.stop_lat,kind:'rail'};};
const journey={...leg,agency:'rapid-rail-kl',total_minutes:4,walk_minutes:0,transfers:0,from_stop:getStop('SP25'),to_stop:getStop('SP24'),destinationTime:0};
const calls=[];let walkingMode='unavailable';
const server=http.createServer((req,res)=>{calls.push(req.url);res.setHeader('content-type','application/json');
 if(req.url.startsWith('/api/walking-route')){
  if(walkingMode==='unavailable'){res.statusCode=503;res.end(JSON.stringify({success:false,error:'Not configured'}));return;}
  const p=new URL(req.url,'http://localhost').searchParams;
  const a=[Number(p.get('from_lon')),Number(p.get('from_lat'))],b=[Number(p.get('to_lon')),Number(p.get('to_lat'))],mid=[(a[0]+b[0])/2,(a[1]+b[1])/2+.0002];
  const segments=walkingMode==='community'?[{kind:'osm',coordinates:[a,mid]},{kind:'community',coordinates:[mid,b]}]:[{kind:'osm',coordinates:[a,mid,b]}];
  if(walkingMode==='disconnected')segments[0].coordinates[0]=[0,0];
  const body={success:true,data:{segments,distance_m:1000,duration_seconds:800,source:walkingMode==='community'?'osm+community':'osm',snapshot_date:'2026-12-03',provider:'openrouteservice'}};
  if(walkingMode==='slow'){setTimeout(()=>res.end(JSON.stringify(body)),100);return;}
  res.end(JSON.stringify(body));return;
 }
 res.end(JSON.stringify(fixture));});
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const base=`http://127.0.0.1:${server.address().port}`;
 try{
  const signal=new AbortController().signal;
  const map=await m.loadSelectedMap(journey,place('SP25'),place('SP24'),signal,base);
  assert.equal(map.connections,0,'station-to-station has no invented walk');assert.equal(map.schematic,false);
  assert.ok(calls[0].includes('trip_id=SPL_MonFri_0'));assert.ok(!calls[0].includes('from_stop='),'full shape fetched then cropped with ordered anchors');
  assert.equal(map.collection.features.filter(f=>f.properties.kind==='ride').length,1);
  assert.ok(map.collection.features.some(f=>f.properties.role==='board'));assert.ok(map.collection.features.some(f=>f.properties.role==='alight'));
  const walk=await m.loadSelectedMap(journey,{...place('SP25'),lng:101.62},place('SP24'),signal,base);
  assert.equal(walk.connections,1);assert.equal(walk.collection.features.find(f=>f.properties.kind==='connection').geometry.coordinates.length,2,'connections are not fabricated road paths');
  assert.equal(walk.walks[0].status,'unavailable','older/unconfigured backend preserves the map');
  walkingMode='community';let early;
  const routed=await m.loadSelectedMap(journey,{...place('SP25'),lng:101.62},place('SP24'),signal,base,data=>{early=data;});
  assert.equal(early.walks[0].status,'loading','transit preview is delivered before pedestrian response');
  assert.equal(routed.walks[0].status,'routed');assert.equal(routed.walks[0].community,true);
  assert.equal(routed.walks[0].provider,'openrouteservice','provider attribution reaches the native map');
  assert.equal(routed.walks[0].seconds,800);assert.equal(routed.collection.features.filter(f=>f.properties.kind==='walk').length,2);
  assert.equal(routed.collection.features.filter(f=>f.properties.kind==='connection').length,0);
  walkingMode='disconnected';
  const invalid=await m.loadSelectedMap(journey,{...place('SP25'),lng:101.62},place('SP24'),signal,base);
  assert.equal(invalid.walks[0].status,'unavailable','disconnected geometry never becomes directions');
  walkingMode='slow';const pendingController=new AbortController();
  await assert.rejects(m.loadSelectedMap(journey,{...place('SP25'),lng:101.62},place('SP24'),pendingController.signal,base,()=>{setTimeout(()=>pendingController.abort(),10);}),/abort/i);
  walkingMode='unavailable';
  const transfer={...journey,transfers:1,legs:[leg,leg],to_stop:getStop('SP21'),transfer_stop:{stop_name:'Change',from_stop:getStop('SP24'),to_stop:getStop('SP22')}};
  const two=await m.loadSelectedMap(transfer,place('SP25'),place('SP21'),signal,base);
  assert.equal(two.legs.length,2);assert.equal(two.connections,1,'different transfer boarding stop is connected explicitly');
  assert.equal(two.collection.features.filter(f=>f.properties.kind==='ride').length,2);
  const c=new AbortController();c.abort();await assert.rejects(m.loadSelectedMap(journey,place('SP25'),place('SP24'),c.signal,base),/abort/i);
  assert.ok(map.bounds[0][0]<=map.bounds[1][0]&&map.bounds[0][1]<=map.bounds[1][1]);
  console.log('Selected map checks passed: GTFS trimming/direction/loops, progressive pedestrian requests, published paths, disconnected response fallback, transfers, real HTTP and abort during walking');
 }finally{server.closeAllConnections();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);process.exitCode=1;});

const bad=m.walkingTiming({walk_minutes:41},{walks:[{status:'unavailable'},{status:'routed',seconds:158*60}]});
assert.equal(bad.conflict,true);assert.equal(bad.complete,false);assert.equal(bad.minutes,158);
assert.equal(m.walkingTiming({walk_minutes:41},{walks:[{status:'routed',seconds:40*60}]}).conflict,false);
assert.equal(m.walkingTiming({walk_minutes:41},null).conflict,false);
