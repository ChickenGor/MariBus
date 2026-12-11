const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript');
const compile=p=>ts.transpileModule(fs.readFileSync(p,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText;
const j={exports:{},URL,URLSearchParams};vm.runInNewContext(compile('lib/journeys.ts'),j);
const s={exports:{},URL,URLSearchParams,require:()=>j.exports};vm.runInNewContext(compile('lib/selected-map.ts'),s);
const ctx={exports:{},require:n=>n==='./journeys'?j.exports:s.exports};vm.runInNewContext(compile('lib/journey-flow.ts'),ctx);const f=ctx.exports;
const now=Date.now(),date=j.exports.malaysiaClock(now).date,p={latitude:3.03,longitude:101.61};
const journey={provider:'google',destinationTime:now+1380000,total_minutes:23,walk_minutes:2,googleRoute:{steps:[{mode:'WALK',seconds:60,points:[p]},{mode:'WALK',seconds:60,points:[p]},{mode:'TRANSIT',seconds:600,name:'SJ02',fromName:'Puchong',toName:'Sunway',departure:now+600000,arrival:now+1200000,to:p},{mode:'WALK',seconds:180,points:[p]}]}};
const legs=f.guideLegs(journey,null,date);assert.equal(legs.length,4);assert.equal(legs[0].seconds,120,'consecutive street walks grouped');assert.equal(legs[1].kind,'wait');assert.equal(legs[2].confirm,'I’ve reached my stop');assert.equal(f.navigationBlock(journey,null,date,now),'');assert.match(f.navigationBlock(journey,null,date,now+590000),/no longer reachable/);
assert.equal(f.backScreen('details'),'routes');assert.equal(f.backScreen('navigation'),'end');assert.equal(f.backScreen('search','details'),'details');assert.equal(f.backScreen('home'),null);
assert.ok(f.remainingMinutes(legs,0,now,now+60000)<f.remainingMinutes(legs,0,now,now));assert.ok(f.remainingMinutes(legs,3,now,now+999999)>=0);
const local={...journey,provider:undefined,walk_minutes:41};
assert.match(f.navigationBlock(local,null,date,now),/Checking/);
assert.match(f.navigationBlock(local,{journey:local,data:{walks:[{status:'routed',seconds:158*60}],schematic:false},loading:false,error:''},date,now),/exceeds/);
assert.match(f.navigationBlock(local,{journey:local,data:{walks:[{status:'unavailable'}]},loading:false,error:''},date,now),/not fully verified/);
assert.match(f.navigationBlock(local,{journey:local,data:{walks:[],schematic:true},loading:false,error:''},date,now),/not fully verified/);
assert.match(f.navigationBlock(local,{journey:{},loading:false,data:{},error:''},date,now),/Checking/);
console.log('Journey flow rules passed: Back, real provider legs, midnight-safe timing, catchability, blocked walking, countdown and stale preview ownership');

const overnight={provider:undefined,destinationTime:Date.parse('2026-12-12T01:20:00+08:00'),total_minutes:30,walk_minutes:0,transfers:0,departure_time:'25:10:00',arrival_time:'25:20:00'};
const overnightData={walks:[],schematic:false,legs:[{route:'SPL',stops:[{name:'A',coordinate:[101,3]},{name:'B',coordinate:[101.1,3.1]}]}]};
assert.equal(f.navigationBlock(overnight,{journey:overnight,data:overnightData,loading:false,error:''},'2026-12-11',Date.parse('2026-12-12T00:50:00+08:00')),'');
assert.equal(f.guideLegs(overnight,overnightData,'2026-12-11').find(l=>l.kind==='ride').seconds,600);

const transfer={...journey,googleRoute:{steps:[...journey.googleRoute.steps.slice(0,3),{mode:'WALK',seconds:300,points:[p]},{mode:'TRANSIT',seconds:300,name:'B',fromName:'Interchange',toName:'End',departure:now+1320000,arrival:now+1620000,to:p}]}};
assert.match(f.navigationBlock(transfer,null,date,now),/transfer/);
