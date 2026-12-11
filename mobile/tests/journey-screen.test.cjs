const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript');
assert.doesNotThrow(()=>new TextDecoder('utf-8',{fatal:true}).decode(fs.readFileSync('app/index.tsx')), 'native UI source must retain UTF-8 labels');
const compile=p=>ts.transpileModule(fs.readFileSync(p,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText;
const helper={exports:{},URL,URLSearchParams,fetch};vm.runInNewContext(compile('lib/journeys.ts'),helper);
const hooks=[],effects=[];let googleRows=[],cursor=0,tree,calls=[],writes=[],keyboardHidden,scrolls=[],blurred=[];
const same=(a,b)=>a&&b&&a.length===b.length&&a.every((v,i)=>v===b[i]);
const react={
 useState(v){const i=cursor++;hooks[i]??={value:v};return[hooks[i].value,v=>{hooks[i].value=typeof v==='function'?v(hooks[i].value):v;}];},
 useRef(v){const i=cursor++;return hooks[i]??={current:v};},
 useCallback(fn,deps){const i=cursor++;if(!hooks[i]||!same(hooks[i].deps,deps))hooks[i]={fn,deps};return hooks[i].fn;},
 useEffect(fn,deps){const i=cursor++;if(!hooks[i]||!same(hooks[i].deps,deps)){const old=hooks[i];hooks[i]={deps};effects.push(()=>{old?.cleanup?.();hooks[i].cleanup=fn();});}}
};
const jsx=(type,props)=>({type,props});
const ctx={exports:{},process:{env:{}},setTimeout,clearTimeout,AbortController,require(name){
 if(name==='react')return react;if(name==='react/jsx-runtime')return{jsx,jsxs:jsx,Fragment:'Fragment'};
 if(name==='expo-font')return{useFonts:()=>[true]};if(name==='expo-location')return{Accuracy:{Balanced:3},requestForegroundPermissionsAsync:async()=>({status:'granted'}),getCurrentPositionAsync:async()=>({coords:{latitude:3.034,longitude:101.615,accuracy:5},timestamp:Date.now()})};
 if(name==='expo-router')return{Link:'Link',useFocusEffect:fn=>react.useEffect(fn,[fn])};
 if(name==='react-native-safe-area-context')return{SafeAreaView:'SafeAreaView'};
 if(name==='react-native')return{Modal:'Modal',KeyboardAvoidingView:'KeyboardAvoidingView',Platform:{OS:'android'},Keyboard:{dismiss(){},addListener:(_,fn)=>{keyboardHidden=fn;return{remove(){}}}},Text:'Text',View:'View',Pressable:'Pressable',TextInput:'TextInput',ScrollView:'ScrollView',ActivityIndicator:'ActivityIndicator',StyleSheet:{create:s=>s},useColorScheme:()=> 'light',AppState:{addEventListener:()=>({remove(){}})}};
 if(name==='@react-native-async-storage/async-storage')return{__esModule:true,default:{getItem:async()=>null,setItem:async(k,v)=>writes.push([k,v])}};
 if(name==='../lib/journeys')return{...helper.exports,apiRequest:(path,params,signal)=>new Promise((resolve,reject)=>calls.push({path,params,signal,resolve,reject}))};
 if(name==='../lib/google-transit')return{googleJourneys:async()=>({journeys:googleRows})};
 if(name==='../components/GoogleJourneyMap')return{GoogleJourneyMap:'GoogleJourneyMap'};
 if(name==='../components/JourneyMap')return{JourneyMap:'JourneyMap'};
 if(name==='../components/InlineGooglePlaces')return{InlineGooglePlaces:'InlineGooglePlaces'};
 if(name==='../lib/map-trial')return{usableFix:()=>true};if(name.endsWith('.ttf'))return 1;throw Error(name);
}};
vm.runInNewContext(compile('app/index.tsx'),ctx);
function render(){cursor=0;tree=ctx.exports.default();for(const n of nodes(tree)){if(n.props?.ref)n.props.ref.current=n.type==='ScrollView'?{scrollTo:options=>scrolls.push(options)}:{blur(){blurred.push(n.props.accessibilityLabel)}};}while(effects.length)effects.shift()();}
function nodes(n){if(!n||typeof n!=='object')return[];if(Array.isArray(n))return n.flatMap(nodes);return[n,...nodes(n.props?.children)];}
function visibleNodes(n){if(!n||typeof n!=='object')return[];if(Array.isArray(n))return n.flatMap(visibleNodes);if([n.props?.style].flat(8).filter(Boolean).some(s=>s.display==='none'))return[];return[n,...visibleNodes(n.props?.children)];}
function text(n){if(typeof n==='string'||typeof n==='number')return String(n);if(Array.isArray(n))return n.map(text).join('');return n?text(n.props?.children):'';}
function input(label,v){nodes(tree).find(n=>n.type==='TextInput'&&n.props.accessibilityLabel===label).props.onChangeText(v);render();}
function press(label){const n=nodes(tree).find(n=>n.type==='Pressable'&&(n.props.accessibilityLabel===label||text(n)===label));assert.ok(n,`Missing ${label}`);assert.ok(!n.props.disabled);n.props.onPress();render();}
const flush=async()=>{for(let i=0;i<8;i++)await Promise.resolve();render();},pause=ms=>new Promise(r=>setTimeout(r,ms));
const place=(name,id)=>({stop_id:id,stop_name:name,stop_lat:id==='SP24'?3.05:id==='SP10'?3.1:3.03,stop_lon:101.61});
async function select(label,name,id){input(label,name);await pause(700);render();assert.equal(calls.length,0,'typing never calls local stop search');const picker=nodes(tree).find(n=>n.type==='InlineGooglePlaces');assert.ok(picker);const inputCard=nodes(tree).find(n=>n.type==='View'&&nodes(n).some(c=>c.type==='TextInput'&&c.props.accessibilityLabel===label)&&nodes(n).some(c=>c.type==='InlineGooglePlaces')&&n.props.style?.some?.(v=>v?.backgroundColor));assert.ok(inputCard,'suggestions are inside the input card');picker.props.onSelect({id:`google:ChIJ_fixture_${id}`,name,lat:id==='SP24'?3.05:id==='SP10'?3.1:3.03,lng:101.61,kind:'place',source:'google-ui-kit',expiresAt:Date.now()+30*86400000});render();assert.equal(visibleNodes(tree).filter(n=>n.type==='TextInput').length,2);}
(async()=>{
 render();await flush();
 assert.ok(!text(tree).includes('MariBus')&&!text(tree).includes('Public transit')&&!text(tree).includes('Where are we going?'),'no oversized home headings');assert.ok(!nodes(tree).some(n=>n.type==='Pressable'&&/Back/.test(text(n))),'no redundant Back row');
 const starting=nodes(tree).find(n=>n.type==='TextInput'&&n.props.accessibilityLabel==='Starting point');
 starting.props.onFocus();render();
 assert.ok(!text(tree).includes('Where are we going?'),'large heading hidden while typing');
 assert.ok(!visibleNodes(tree).some(n=>n.type==='Pressable'&&text(n)==='Done'),'no extra Done header');assert.ok(!text(tree).includes('Choose a destination'),'no second endpoint hint');const locationRow=visibleNodes(tree).find(n=>n.type==='View'&&n.props.style?.some?.(v=>v?.minHeight===52)&&nodes(n).some(c=>c.type==='TextInput')&&nodes(n).some(c=>c.props?.accessibilityLabel==='Use current location'));assert.ok(locationRow,'GPS is inside the starting-point bar');
 assert.equal(visibleNodes(tree).filter(n=>n.type==='TextInput').length,1,'inactive endpoint collapses');
 assert.ok(!visibleNodes(tree).some(n=>n.type==='Pressable'&&text(n)==='Search'),'route controls leave room for suggestions');
 assert.ok(scrolls.some(o=>o.y===0),'typing resets list to the active field');
 keyboardHidden();render();assert.equal(visibleNodes(tree).filter(n=>n.type==='TextInput').length,2,'system keyboard dismissal restores both fields');
 starting.props.onPressIn();render();assert.ok(!text(tree).includes('Where are we going?'),'retapping a still-focused input reopens compact search');
 nodes(tree).find(n=>n.type==='TextInput'&&n.props.accessibilityLabel==='Starting point').props.onSubmitEditing();render();assert.equal(visibleNodes(tree).filter(n=>n.type==='TextInput').length,2);
 press('Use current location');await flush();assert.equal(nodes(tree).find(n=>n.type==='TextInput'&&n.props.accessibilityLabel==='Starting point').props.value,'Current location','inline GPS selects the origin');
 await select('Starting point','Pusat Bandar Puchong','SP25');await select('Destination','IOI Puchong Jaya','SP24');
 const delayedFromFocus=nodes(tree).find(n=>n.type==='TextInput'&&n.props.accessibilityLabel==='Starting point').props.onFocus;
 const blurCount=blurred.length;delayedFromFocus();render();assert.equal(blurred.length,blurCount+1,'stale native focus is blurred as well as ignored');assert.equal(visibleNodes(tree).filter(n=>n.type==='TextInput').length,2,'delayed native focus cannot reopen From after To selection');
 nodes(tree).find(n=>n.type==='TextInput'&&n.props.accessibilityLabel==='Destination').props.onPressIn();render();
 delayedFromFocus();render();assert.equal(visibleNodes(tree).find(n=>n.type==='TextInput').props.accessibilityLabel,'Destination','restored From focus cannot steal destination editing');
 keyboardHidden();render();

 press('Swap starting point and destination');assert.equal(nodes(tree).find(n=>n.type==='TextInput'&&n.props.accessibilityLabel==='Starting point').props.value,'IOI Puchong Jaya');press('Swap starting point and destination');assert.ok(!/3\.0[35]/.test(text(tree)),'recent rows do not expose coordinates');

 input('Destination','Temporary place');press('Clear destination');assert.equal(nodes(tree).find(n=>n.type==='TextInput'&&n.props.accessibilityLabel==='Destination').props.value,'');assert.ok(!nodes(tree).some(n=>n.type==='InlineGooglePlaces'),'clearing removes stale suggestions');await select('Destination','IOI Puchong Jaya','SP24');
 press('Search');const first=calls.splice(0);assert.equal(first.length,2);
 input('Destination','Cheras');first.forEach(r=>r.resolve({data:[]}));await flush();
 assert.ok(!text(tree).includes('Transit options'),'cancelled response cannot reopen results');assert.ok(first.every(r=>r.signal.aborted));
 await select('Destination','Cheras','SP10');
 press('Search');const second=calls.splice(0),stop={stop_id:'SP25',stop_name:'Pusat Bandar Puchong',distance_m:78};
 second[0].resolve({data:[{route_short_name:'SPL',route_color:'76232F',departure_time:'18:00',arrival_time:'18:20',total_minutes:30,walk_minutes:2,transfers:0,from_stop:stop,to_stop:{...stop,stop_name:'Cheras'}}]});second[1].reject(Error('offline'));await flush();
 assert.ok(text(tree).includes('Some services could not be checked'));assert.ok(text(tree).includes('Arrive ≈ 6:21 pm'));press('View journey map');assert.ok(nodes(tree).some(n=>n.type==='Modal'),'map opens without replacing results');assert.ok(nodes(tree).some(n=>n.type==='GoogleJourneyMap'),'timetable journeys also use Google map');nodes(tree).find(n=>n.type==='Modal').props.onRequestClose();render();assert.ok(text(tree).includes('Transit options'),'Back retains route results');press('Journey summary');assert.ok(text(tree).includes('Get off at Cheras'));assert.ok(writes.length>0);
 press('Edit journey');await select('Destination','IOI MALL PUCHONG','SP24');assert.ok(!text(tree).includes('No matching stations'),'no local-provider status is shown');
 input('Destination','Lotus Puchong');let picker=nodes(tree).find(n=>n.type==='InlineGooglePlaces');assert.ok(picker,'typing shows inline places without a second button');assert.equal(picker.props.query,'Lotus Puchong');
 picker.props.onSelect({id:'google:ChIJ_fixture_lotus',name:'Lotus Puchong',userLabel:'Lotus',lat:3.035,lng:101.616,kind:'place',source:'google-autocomplete',expiresAt:Date.now()+30*86400000});render();
 assert.ok(!nodes(tree).some(n=>n.type==='InlineGooglePlaces'),'selection closes suggestions');await flush();assert.ok(writes.some(([,value])=>JSON.parse(value).some(p=>p.source==='google-autocomplete'&&p.name==='Lotus')),'only user label is persisted');
 assert.equal(nodes(tree).find(n=>n.type==='TextInput'&&n.props.accessibilityLabel==='Destination').props.value,'Lotus Puchong');
 googleRows=[{provider:'google',agency:'google',route_short_name:'SJ02',route_color:'#F2E200',total_minutes:25,walk_minutes:5,transfers:0,from_stop:stop,to_stop:stop,departure_time:'18:00',arrival_time:'18:20',destinationTime:Date.now()+25*60000}];press('Search');calls.splice(0).forEach(r=>r.resolve({data:[]}));await flush();assert.ok(text(tree).includes('Google Maps · transit estimates'));press('View journey map');assert.ok(nodes(tree).some(n=>n.type==='GoogleJourneyMap'),'Google route uses Google map');assert.ok(!nodes(tree).some(n=>n.type==='JourneyMap'),'Google geometry never goes to MapLibre');
 nodes(tree).find(n=>n.type==='Modal').props.onRequestClose();render();press('Edit journey');input('Starting point','KL Sentral');picker=nodes(tree).find(n=>n.type==='InlineGooglePlaces');assert.equal(picker.props.field,'from');picker.props.onSelect({id:'google:ChIJ_fixture_origin',name:'KL Sentral',lat:3.134,lng:101.686,kind:'place',source:'google-ui-kit',expiresAt:Date.now()+30*86400000});render();assert.equal(nodes(tree).find(n=>n.type==='TextInput'&&n.props.accessibilityLabel==='Starting point').props.value,'KL Sentral');assert.equal(nodes(tree).find(n=>n.type==='TextInput'&&n.props.accessibilityLabel==='Destination').props.value,'Lotus Puchong','origin selection preserves destination');
 console.log('Screen checks passed: stop selection, persistence, partial results, destination ETA, summary and late-response cancellation');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>{for(const h of hooks)h?.cleanup?.();});
