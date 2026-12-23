const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript');
const compiled=ts.transpileModule(fs.readFileSync('components/JourneyMap.tsx','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText;
async function mount(){
 const effects=[],timers=[],writes=[];let index=0,resolveData,signal;
 const jsx=(type,props)=>({type,props});
 const ctx={exports:{},process:{env:{}},AbortController,setTimeout(fn){const t={fn};timers.push(t);return t;},clearTimeout(t){if(t)t.cleared=true;},require(name){
  if(name==='react')return{useRef:v=>({current:v}),useCallback:fn=>fn,useEffect:fn=>effects.push(fn),useState:v=>{const i=index++;return[v,next=>writes.push([i,next])];}};
  if(name==='react/jsx-runtime')return{jsx,jsxs:jsx};
  if(name==='expo-font')return{useFonts:()=>[true]};
  if(name==='@maplibre/maplibre-react-native')return{Camera:'Camera',GeoJSONSource:'Source',Layer:'Layer',Map:'Map'};
  if(name==='react-native')return{ActivityIndicator:'ActivityIndicator',Linking:{},Pressable:'Pressable',ScrollView:'ScrollView',StyleSheet:{create:s=>s},Text:'Text',View:'View',useColorScheme:()=> 'light'};
  if(name==='react-native-safe-area-context')return{SafeAreaView:'SafeAreaView'};
  if(name==='../lib/journeys')return{displayTime:()=> '12:04 pm',journeyTimingLabel:()=> 'Estimated',routeInk:()=> '#fff',vehicleMode:()=> 'bus'};
  if(name==='./PlaceRowContent')return{PlaceIcon:'PlaceIcon'};
  if(name==='../lib/map-trial')return{mapStyle:()=> 'https://example.com/style.json'};
  if(name==='../lib/google-map-style')return{googleMapStyle:()=>[]};
  if(name==='../lib/selected-map')return{walkingTiming:(j,d)=>{const minutes=Math.ceil((d?.walks||[]).filter(w=>w.status==='routed').reduce((n,w)=>n+w.seconds,0)/60);return{minutes,complete:(d?.walks||[]).every(w=>w.status==='routed'),conflict:minutes>j.walk_minutes+2}},loadSelectedMap:(_j,_f,_t,s)=>{signal=s;return new Promise((resolve,reject)=>{resolveData=resolve;s.addEventListener('abort',()=>reject(new DOMException('Aborted','AbortError')));});}};
  if(name.endsWith('.ttf'))return 1;throw Error(name);
 }};
 vm.runInNewContext(compiled,ctx);ctx.exports.JourneyMap({journey:{total_minutes:4,walk_minutes:0,transfers:0},from:{lat:3,lng:101},to:{lat:3,lng:101},onClose(){}});
 const cleanups=effects.map(fn=>fn());
 return{writes,timers,signal,resolveData,cleanup(){cleanups.forEach(fn=>fn?.());}};
}
const flush=async()=>{for(let i=0;i<8;i++)await Promise.resolve();};
(async()=>{
 const closed=await mount(),before=closed.writes.length;closed.cleanup();assert.equal(closed.signal.aborted,true);closed.resolveData({});await flush();assert.equal(closed.writes.length,before,'late data cannot update a closed map');assert.ok(closed.timers.every(t=>t.cleared),'map and request timers are cleaned up');
 const timeout=await mount();timeout.timers[0].fn();await flush();assert.ok(timeout.writes.some(([i,v])=>i===2&&typeof v==='string'&&v.includes('timed out')));assert.ok(timeout.writes.some(([i,v])=>i===1&&v===false),'timeout ends spinner');timeout.cleanup();
 console.log('Journey map lifecycle checks passed: close aborts requests, late results ignored, timers cleaned up, timeout ends loading');
})().catch(e=>{console.error(e);process.exitCode=1;});
