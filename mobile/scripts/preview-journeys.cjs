// Design verification of the actual native screen using DOM control adapters.
// This is not a native device or live service test.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript');
const {createRequire}=require('node:module'),React=require('react'),{renderToStaticMarkup}=require('react-dom/server');
const {chromium}=createRequire(path.resolve(__dirname,'../../package.json'))('@playwright/test');
let dark=false,seed=[],index=0;
function style(s){const v=Object.assign({},...[s].flat(8).filter(Boolean));for(const axis of ['Horizontal','Vertical'])for(const prop of ['padding','margin'])if(v[prop+axis]!==undefined){for(const edge of axis==='Horizontal'?['Left','Right']:['Top','Bottom'])v[prop+edge]=v[prop+axis];delete v[prop+axis];}if(v.borderWidth !== undefined){v.borderStyle='solid';v.borderWidth=`${v.borderWidth}px`;}if(v.borderBottomWidth){v.borderBottomStyle='solid';v.borderBottomWidth=`${v.borderBottomWidth}px`;}if(v.lineHeight)v.lineHeight=`${v.lineHeight}px`;return v;}
const View=({style:s,children})=>React.createElement('div',{style:{display:'flex',flexDirection:'column',minWidth:0,...style(s)}},children);
const Text=({style:s,children})=>React.createElement('span',{style:style(s)},children);
const Button=({style:s,children,disabled})=>React.createElement('button',{disabled,style:{display:'flex',fontFamily:'inherit',border:'none',background:'transparent',textAlign:'left',...style(s)}},children);
const Input=({style:s,value,placeholder,...rest})=>React.createElement('input',{value,placeholder,readOnly:true,style:{background:'transparent',border:'none',minWidth:0,...style(s)}});
const Scroll=({style:s,contentContainerStyle,children,horizontal})=>React.createElement('div',{style:{...style(s),...style(contentContainerStyle),display:'flex',flexDirection:horizontal?'row':'column',overflowX:horizontal?'auto':undefined}},children);
const helpers={exports:{},URL,URLSearchParams,fetch};vm.runInNewContext(ts.transpileModule(fs.readFileSync('lib/journeys.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,helpers);
const ctx={exports:{},process:{env:{}},require(n){
 if(n==='react')return {...React,useState:initial=>[seed[index++]??initial,()=>{}]};
 if(n==='react/jsx-runtime')return require(n);
 if(n==='expo-font')return{useFonts:()=>[true]};if(n==='expo-location')return{};
 if(n==='expo-router')return{useFocusEffect:()=>{},Link:({children})=>React.createElement('a',{href:'#'},children)};
 if(n==='react-native-safe-area-context')return{SafeAreaView:View};
 if(n==='react-native')return{Text,View,Pressable:Button,TextInput:Input,ScrollView:Scroll,ActivityIndicator:()=>React.createElement('span',{},'Loading…'),StyleSheet:{create:s=>s},useColorScheme:()=>dark?'dark':'light'};
 if(n==='@react-native-async-storage/async-storage')return{__esModule:true,default:{}};
 if(n==='../lib/journeys')return helpers.exports;if(n==='../lib/map-trial')return{};if(n.endsWith('.ttf'))return 1;throw Error(n);
}};
vm.runInNewContext(ts.transpileModule(fs.readFileSync('app/index.tsx','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText,ctx);
const from={id:'a',name:'Pusat Bandar Puchong',lat:3.03,lng:101.61,kind:'rail'},to={...from,id:'b',name:'IOI Puchong Jaya',lat:3.05};
const stop={stop_id:'SP25',stop_name:from.name,distance_m:156};
const routes=helpers.exports.normalizeJourneys([{route_short_name:'SPL',route_color:'76232F',departure_time:'18:05',arrival_time:'18:12',total_minutes:17,walk_minutes:4,transfers:0,from_stop:stop,to_stop:{...stop,stop_name:to.name}}],'rapid-rail-kl','2026-12-08');
(async()=>{const browser=await chromium.launch({headless:true});try{
 fs.mkdirSync('dist',{recursive:true});
 for(const width of [320,390,430])for(dark of [false,true])for(const scenario of ['search','results']){
  index=0;seed=[from,scenario==='results'?to:null,'to',from.name,scenario==='results'?to.name:'',[],[to,from],[from],true,false,false,false,'','','',scenario==='results'?routes:null,'2026-12-08','fastest',null];
  const markup=renderToStaticMarkup(React.createElement(ctx.exports.default));
  const page=await browser.newPage({viewport:{width,height:844},deviceScaleFactor:2});
  await page.setContent(`<style>@font-face{font-family:JetBrainsMono;src:url(data:font/ttf;base64,${fs.readFileSync('assets/JetBrainsMono.ttf').toString('base64')})}*{box-sizing:border-box}body{margin:0}button,input{font:inherit}button{cursor:pointer}a{color:inherit}</style>${markup}`);
  if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1))throw Error(`Horizontal overflow ${width} ${scenario} ${dark}`);
  if(width===390&&!dark)await page.screenshot({path:`dist/journey-${scenario}-preview.png`,fullPage:true});
  await page.close();
 }
 console.log('Native journey design checks passed at 320/390/430px in light/dark themes; previews in dist/journey-*-preview.png');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
