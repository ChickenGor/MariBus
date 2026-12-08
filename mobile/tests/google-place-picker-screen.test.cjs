const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript');
const compile=p=>ts.transpileModule(fs.readFileSync(p,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText;
const j={exports:{},URL,URLSearchParams};vm.runInNewContext(compile('lib/journeys.ts'),j);
const h={exports:{},URL,URLSearchParams,require:()=>j.exports};vm.runInNewContext(compile('lib/google-place-picker.ts'),h);
function mount(){
 const effects=[],timers=[],selected=[],writes=[];let closed=0;
 const jsx=(type,props)=>({type,props});
 const ctx={exports:{},process:{env:{}},setTimeout(fn){const timer={fn};timers.push(timer);return timer;},clearTimeout(t){if(t)t.cleared=true;},require(n){
  if(n==='react')return{useState:v=>[v,x=>writes.push(x)],useRef:v=>({current:v}),useEffect:fn=>effects.push(fn)};
  if(n==='react/jsx-runtime')return{jsx,jsxs:jsx};
  if(n==='react-native')return{ActivityIndicator:'Spinner',Pressable:'Pressable',StyleSheet:{create:s=>s},Text:'Text',View:'View',Linking:{openURL:async()=>{}}};
  if(n==='react-native-safe-area-context')return{SafeAreaView:'SafeAreaView'};
  if(n==='react-native-webview')return{WebView:'WebView'};
  if(n==='../lib/google-place-picker')return h.exports;throw Error(n);
 }};
 vm.runInNewContext(compile('components/GooglePlacePicker.tsx'),ctx);
 const tree=ctx.exports.GooglePlacePicker({request:{query:'IOI Mall',field:'to',requestId:'r1'},onSelect:p=>selected.push(p),onClose:()=>closed++});
 function nodes(n){if(Array.isArray(n))return n.flatMap(nodes);return n&&typeof n==='object'?[n,...nodes(n.props?.children)]:[];}
 const all=nodes(tree),web=all.find(n=>n.type==='WebView').props,cleanups=effects.map(fn=>fn());
 const event=(url=new URL(web.source.uri).origin)=>({nativeEvent:{url,data:JSON.stringify({type:'google-place',requestId:'r1-0',id:'ChIJ_fixture_place',name:'My mall',lat:3.04,lng:101.62})}});
 return{web,selected,timers,writes,event,cleanup:()=>cleanups.forEach(fn=>fn?.()),close:()=>all.find(n=>n.type==='Pressable').props.onPress(),closed:()=>closed};
}
const valid=mount();valid.web.onMessage(valid.event('https://untrusted.example'));assert.equal(valid.selected.length,0);
valid.web.onMessage(valid.event());assert.equal(valid.selected.length,1);valid.web.onMessage(valid.event());assert.equal(valid.selected.length,1,'selection is accepted once');valid.cleanup();assert.ok(valid.timers.every(t=>t.cleared));
const timeout=mount();timeout.timers[0].fn();timeout.web.onMessage(timeout.event());assert.equal(timeout.selected.length,0,'timed-out panel rejects late data');timeout.cleanup();
const closed=mount();closed.close();closed.web.onMessage(closed.event());assert.equal(closed.selected.length,0);assert.equal(closed.closed(),1);closed.cleanup();
const nav=mount();assert.equal(nav.web.onShouldStartLoadWithRequest({url:'https://untrusted.example',isTopFrame:true}),false);nav.web.onLoadEnd();assert.ok(nav.timers[0].cleared);nav.cleanup();
console.log('Google WebView lifecycle checks passed: origin/session, single acceptance, close/timeout rejection, navigation guard and timer cleanup');
