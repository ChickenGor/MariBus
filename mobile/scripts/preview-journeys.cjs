// Layout adapters for the actual native screen; not a device or live-map test.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript'),React=require('react'),{renderToStaticMarkup}=require('react-dom/server'),{createRequire}=require('node:module');
const {chromium}=createRequire(path.resolve(__dirname,'../../package.json'))('@playwright/test');
let seed=[],index=0,dark=false,width=390,height=800;
function style(s){const v=Object.assign({},...[s].flat(8).filter(Boolean));for(const axis of ['Horizontal','Vertical'])for(const p of ['padding','margin'])if(v[p+axis]!==undefined){for(const edge of axis==='Horizontal'?['Left','Right']:['Top','Bottom'])v[p+edge]=v[p+axis];delete v[p+axis];}if(v.borderWidth!==undefined)v.borderStyle='solid';if(v.borderBottomWidth)v.borderBottomStyle='solid';if(v.borderTopWidth)v.borderTopStyle='solid';if(v.borderLeftWidth)v.borderLeftStyle='solid';if(v.lineHeight)v.lineHeight=v.lineHeight+'px';return v;}
const View=({style:s,children})=>React.createElement('div',{style:{display:'flex',flexDirection:'column',minWidth:0,...style(s)}},children);
const Text=({style:s,children,numberOfLines})=>React.createElement('span',{style:{...style(s),...(numberOfLines===1?{whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis'}:{})}},children);
const Button=({style:s,children,disabled,accessibilityLabel})=>React.createElement('button',{'aria-label':accessibilityLabel,disabled,style:{display:'flex',flexDirection:'column',border:'none',background:'transparent',textAlign:'left',fontFamily:'inherit',...style(s)}},children);
const Input=({style:s,value,placeholder,accessibilityLabel})=>React.createElement('input',{'aria-label':accessibilityLabel,readOnly:true,value,placeholder,style:{border:0,background:'transparent',minWidth:0,...style(s)}});
const Scroll=({style:s,children,contentContainerStyle,horizontal})=>React.createElement('div',{style:{...style(s),minHeight:0,overflow:'auto'}},React.createElement('div',{style:{display:'flex',flexDirection:horizontal?'row':'column',...style(contentContainerStyle)}},children));
const font=fs.readFileSync('assets/JetBrainsMono.ttf').toString('base64'),fontCSS=`@font-face{font-family:JetBrainsMono;src:url(data:font/ttf;base64,${font})}`+['Regular','Medium','SemiBold','Bold'].map(weight=>{const name=weight==='Regular'?'Inter':`Inter${weight}`;const data=fs.readFileSync(`assets/Inter-${weight}.ttf`).toString('base64');return `@font-face{font-family:${name};src:url(data:font/ttf;base64,${data})}`}).join('');
const compile=p=>ts.transpileModule(fs.readFileSync(p,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText;
const j={exports:{},URL,URLSearchParams};vm.runInNewContext(compile('lib/journeys.ts'),j);const s={exports:{},URL,URLSearchParams,require:()=>j.exports};vm.runInNewContext(compile('lib/selected-map.ts'),s);const f={exports:{},require:n=>n==='./journeys'?j.exports:s.exports};vm.runInNewContext(compile('lib/journey-flow.ts'),f);const d={exports:{}};vm.runInNewContext(compile('lib/design-tokens.ts'),d);
const svg=(tag)=>props=>React.createElement(tag,props,props.children);
const Svg=props=>React.createElement('svg',props,props.children);
const pctx={exports:{},require(n){
 if(n==='react')return React;
 if(n==='react/jsx-runtime')return require(n);
 if(n==='react-native')return{AccessibilityInfo:{isReduceMotionEnabled:async()=>true,addEventListener:()=>({remove(){}})},Animated:{Value:class{constructor(v){this.v=v}setValue(){}},View:View,timing:()=>({start(){},stop(){}}),loop:()=>({start(){},stop(){}}),sequence:()=>[],delay:()=>{}},Easing:{linear:v=>v},StyleSheet:{create:s=>s},Text,View};
 if(n==='react-native-svg')return{__esModule:true,default:Svg,Circle:svg('circle'),Path:svg('path'),Rect:svg('rect')};
 if(n==='../assets/home-rail.json')return{__esModule:true,default:require(path.resolve(__dirname,'../assets/home-rail.json'))};
 throw Error(n);
}};
vm.runInNewContext(compile('components/PlaceRowContent.tsx'),pctx);
const ctx={exports:{},process:{env:{}},require(n){
 if(n==='react')return{...React,useState:initial=>[seed[index++]??initial,()=>{}],useEffect:()=>{},useCallback:fn=>fn};if(n==='react/jsx-runtime')return require(n);
 if(n==='expo-blur')return{BlurView:({style:st,children})=>React.createElement('div',{style:{...style(st),zIndex:-1}},children),BlurTargetView:View};
 if(n==='expo-font')return{useFonts:()=>[true]};if(n==='expo-location')return{};if(n==='expo-router')return{useFocusEffect:()=>{}};if(n==='@react-native-community/datetimepicker')return{__esModule:true,default:()=>null};
 if(n==='react-native-safe-area-context')return{SafeAreaView:View,useSafeAreaInsets:()=>({top:24,bottom:16})};
 if(n==='react-native')return{LayoutAnimation:{configureNext(){},Presets:{easeInEaseOut:{}}},useWindowDimensions:()=>({width,height}),useColorScheme:()=>dark?'dark':'light',StyleSheet:{create:s=>s},PanResponder:{create:()=>({panHandlers:{}})},Platform:{OS:'android'},Text,View,Pressable:Button,TextInput:Input,ScrollView:Scroll,KeyboardAvoidingView:View,ActivityIndicator:()=>React.createElement('span',{},'…')};
 if(n==='@react-native-async-storage/async-storage')return{__esModule:true,default:{}};if(n==='../lib/journeys')return j.exports;if(n==='../lib/selected-map')return s.exports;if(n==='../lib/journey-flow')return f.exports;if(n==='../lib/design-tokens')return d.exports;if(n==='../lib/map-trial')return{};if(n==='../lib/google-transit')return{};
 if(n==='../components/Crosshair')return{Crosshair:()=>null};
 if(n==='../components/TransitStopSuggestions')return{TransitStopSuggestions:()=>null};
 if(n==='../components/PlaceRowContent')return{PlaceIcon:pctx.exports.PlaceIcon,PlaceName:({name,style})=>React.createElement(Text,{style},name),placeIcon:pctx.exports.placeIcon};
 if(n==='../components/JourneyCanvas')return{JourneyCanvas:()=>React.createElement('div',{'data-map':true,style:{position:'absolute',inset:0,padding:'140px 24px',background:dark?'#29332a':'#E4E9E0',color:dark?'#afb7af':'#6c756b'}},'Persistent map · native adapter')};
 if(n==='../components/InlineGooglePlaces')return{InlineGooglePlaces:()=>React.createElement('div',{'data-suggestions':true,style:{padding:'12px 0'}},...['Sunway Pyramid','Sunway Square','Sunway Pyramid Hotel'].map(name=>React.createElement('div',{key:name,style:{padding:'14px 0',borderBottom:'1px solid #aaa5'}},name)))};
 if(n==='../app.json')return{__esModule:true,default:{expo:{version:'0.1.11',android:{versionCode:12}}}};
 if(n==='../lib/design-tokens')return d.exports;
 if(n.endsWith('.ttf'))return 1;throw Error(n);
}};
vm.runInNewContext(compile('app/index.tsx'),ctx);
const now=Date.now(),p={latitude:3.03,longitude:101.61},from={id:'a',name:'Current location',lat:3.03,lng:101.61,kind:'location'},to={id:'b',name:'Sunway Pyramid',lat:3.073,lng:101.605,kind:'place'};
const journey={provider:'google',agency:'google',route_short_name:'SmartSJ02',route_color:'#778C19',total_minutes:22,walk_minutes:3,transfers:0,from_stop:{stop_name:'Puchong'},to_stop:{stop_name:'Sunway'},destinationTime:now+1320000,departure_time:'15:40',arrival_time:'15:50',googleRoute:{steps:[{mode:'WALK',seconds:60,points:[p]},{mode:'TRANSIT',seconds:600,name:'SmartSJ02',fromName:'LRT Pusat Bandar Puchong',toName:'Sunway Pyramid',departure:now+600000,arrival:now+1200000,to:p},{mode:'WALK',seconds:120,points:[p]}]}};
const legs=f.exports.guideLegs(journey,null,j.exports.malaysiaClock(now).date);
(async()=>{const browser=await chromium.launch();try{fs.mkdirSync('dist',{recursive:true});let count=0;for(width of [320,390,1024])for(dark of [false,true])for(const screen of ['home','search','routes','details','menu']){
  height=width===1024?900:800;index=0;const active=['routes','details','menu'].includes(screen);
  seed=['system',screen,active?from:null,active?to:null,'to',active?from.name:'',screen==='search'?'Sunway':active?to.name:'',[to],[to],true,false,false,'',active?[journey]:[],active?journey:null,'fastest',j.exports.malaysiaClock(now).date,'now',null,null,null,new Set(),false,true,0,now,now,'',null,[],null,null,0,'root',null,false,null,''];
  const html=renderToStaticMarkup(React.createElement(ctx.exports.default));const page=await browser.newPage({viewport:{width,height}});await page.setContent(`<style>${fontCSS}*{box-sizing:border-box}body{margin:0;font-family:Inter,monospace}#app{height:100vh;display:flex;flex-direction:column}button,input{font:inherit}</style><div id="app">${html}</div>`);
  if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1))throw Error('Horizontal overflow '+[width,dark,screen]);
  if(screen==='search'){const input=await page.getByLabel('Destination',{exact:true}).boundingBox(),list=await page.locator('[data-suggestions]').boundingBox();if(!input||input.y>220||!list||list.y>300)throw Error('Search suggestions too low');}
  for(const label of screen==='routes'?['View selected route']:screen==='details'?['Start journey']:[]){const button=await page.getByRole('button',{name:label,exact:true}).boundingBox();if(!button||button.y+button.height>height+1||button.width<44)throw Error('Hidden primary action '+label);}
  await page.screenshot({path:`dist/journey-${screen}-${width}-${dark?'dark':'light'}.png`});await page.close();count++;
  }
 for(width of [320,390,430]){height=460;dark=false;index=0;seed=['system','search',null,null,'to','','Sunway',[],[],true];const page=await browser.newPage({viewport:{width,height}});await page.setContent('<style>'+fontCSS+'*{box-sizing:border-box}body{margin:0}#app{height:100vh;display:flex;flex-direction:column}</style><div id="app">'+renderToStaticMarkup(React.createElement(ctx.exports.default))+'</div>');const box=await page.locator('[data-suggestions]').boundingBox();if(!box||box.y>300)throw Error('Keyboard suggestions below usable area');await page.close();}
 console.log(`Approved native flow layouts passed: ${count} screen/width/theme cases and three keyboard-sized viewports`);
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1});
