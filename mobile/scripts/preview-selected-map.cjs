// Layout/geometry-layer preview of the actual component. No native map tiles.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript');
const React=require('react'),{renderToStaticMarkup}=require('react-dom/server'),{createRequire}=require('node:module');
const {chromium}=createRequire(path.resolve(__dirname,'../../package.json'))('@playwright/test');
const compile=p=>ts.transpileModule(fs.readFileSync(p,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText;
const j={exports:{},URL,URLSearchParams};vm.runInNewContext(compile('lib/journeys.ts'),j);
const fixture=JSON.parse(fs.readFileSync('tests/fixtures/puchong-selected-route.json','utf8'));
const walking=process.argv.includes('--walking');
const m={exports:{},URL,URLSearchParams,require:()=>j.exports,fetch:async url=>{
 if(!url.includes('/api/walking-route'))return {ok:true,json:async()=>fixture};
 const p=new URL(url).searchParams,a=[+p.get('from_lon'),+p.get('from_lat')],b=[+p.get('to_lon'),+p.get('to_lat')],mid=[b[0],a[1]];
 return {ok:true,json:async()=>({success:true,data:{source:'osm+community',distance_m:500,duration_seconds:400,snapshot_date:'2026-12-03',segments:[{kind:'osm',coordinates:[a,mid]},{kind:'community',coordinates:[mid,b]}]}})};
}};vm.runInNewContext(compile('lib/selected-map.ts'),m);
const point=id=>{const s=fixture.data.stops.find(s=>s.stop_id===id);return{id,name:s.stop_name,lng:s.stop_lon,lat:s.stop_lat,kind:'rail'};};
const from=point('SP25'),to=point('SP24'),journey={route_id:'PH',trip_id:'SPL_MonFri_0',route_short_name:'SPL',route_color:'76232F',agency:'rapid-rail-kl',timing_source:'frequency_estimate',headway_seconds:300,total_minutes:5,walk_minutes:0,transfers:0,from_stop:{stop_id:'SP25'},to_stop:{stop_id:'SP24'},destinationTime:Date.parse('2026-12-08T12:04:00+08:00')};
if(walking){from.lng-=.003;from.name='Walking layout fixture';from.kind='place';journey.total_minutes=12;journey.walk_minutes=7;}
let dark=false,seed=[],index=0;
function style(s){const v=Object.assign({},...[s].flat(8).filter(Boolean));for(const axis of ['Horizontal','Vertical'])for(const prop of ['padding','margin'])if(v[prop+axis]!==undefined){for(const edge of axis==='Horizontal'?['Left','Right']:['Top','Bottom'])v[prop+edge]=v[prop+axis];delete v[prop+axis];}if(v.lineHeight)v.lineHeight=`${v.lineHeight}px`;if(v.borderWidth)v.borderStyle='solid';return v;}
const View=({children,style:s})=>React.createElement('div',{style:{display:'flex',flexDirection:'column',minWidth:0,...style(s)}},children);
const Text=({children,style:s,numberOfLines})=>React.createElement('span',{style:{...style(s),...(numberOfLines===1?{whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis'}:{})}},children);
const Button=({children,style:s})=>React.createElement('button',{style:{font:'inherit',background:'transparent',display:'flex',...style(s)}},children);
const Scroll=({children,style:s,contentContainerStyle})=>React.createElement('div',{style:{overflow:'auto',...style(s)}},React.createElement(View,{style:contentContainerStyle},children));
const Source=()=>null;
function MapView({children}){
 const source=React.Children.toArray(children).find(n=>n.type===Source),data=source?.props.data;
 if(!data)return React.createElement(View,{});
 const all=data.features.flatMap(f=>f.geometry.type==='Point'?[f.geometry.coordinates]:f.geometry.coordinates),xs=all.map(p=>p[0]),ys=all.map(p=>p[1]);
 const west=Math.min(...xs),east=Math.max(...xs),south=Math.min(...ys),north=Math.max(...ys),scale=Math.min(850/Math.max(east-west,.0001),460/Math.max(north-south,.0001));
 const xy=p=>[500+(p[0]-(west+east)/2)*scale,300-(p[1]-(south+north)/2)*scale];
 const shapes=data.features.map((f,i)=>f.geometry.type==='LineString'?React.createElement('polyline',{key:i,points:f.geometry.coordinates.map(p=>xy(p).join(',')).join(' '),fill:'none',stroke:f.properties.color,strokeWidth:f.properties.kind==='ride'?9:4,strokeDasharray:f.properties.kind==='connection'?'4 7':undefined,strokeLinecap:'round',strokeLinejoin:'round'}):React.createElement('g',{key:i},React.createElement('circle',{cx:xy(f.geometry.coordinates)[0],cy:xy(f.geometry.coordinates)[1],r:8,fill:'#fff',stroke:f.properties.color,strokeWidth:4}),React.createElement('text',{x:xy(f.geometry.coordinates)[0]+15,y:xy(f.geometry.coordinates)[1]+4,fontSize:16,fill:'#172017',stroke:'#fff',strokeWidth:3,paintOrder:'stroke'},f.properties.label)));
 return React.createElement('div',{'data-map':'geometry',style:{flex:1,position:'relative',background:'#E8EEE5'}},React.createElement('svg',{viewBox:'0 0 1000 600',style:{width:'100%',height:'100%',position:'absolute'}},React.createElement('text',{x:20,y:28,fontSize:15,fill:'#526052'},'Geometry preview — map tiles omitted'),...shapes));
}
const ctx={exports:{},process:{env:{}},require(n){
 if(n==='react')return{...React,useState:v=>[seed[index++]??v,()=>{}]};if(n==='react/jsx-runtime')return require(n);
 if(n==='expo-font')return{useFonts:()=>[true]};
 if(n==='@maplibre/maplibre-react-native')return{Map:MapView,GeoJSONSource:Source,Layer:()=>null,Camera:()=>null};
 if(n==='react-native-safe-area-context')return{SafeAreaView:View};
 if(n==='react-native')return{View,Text,Pressable:Button,ScrollView:Scroll,ActivityIndicator:()=>null,StyleSheet:{create:s=>s},useColorScheme:()=>dark?'dark':'light'};
 if(n==='../lib/journeys')return j.exports;if(n==='../lib/map-trial')return{mapStyleUrl:()=>''};if(n==='../lib/selected-map')return m.exports;if(n.endsWith('.ttf'))return 1;throw Error(n);
}};
vm.runInNewContext(compile('components/JourneyMap.tsx'),ctx);
(async()=>{
 const data=await m.exports.loadSelectedMap(journey,from,to,new AbortController().signal),browser=await chromium.launch({headless:true});
 try{for(const width of [320,390,430])for(dark of [false,true]){
  seed=[data,false,'',0,0,true,false];index=0;
  const markup=renderToStaticMarkup(React.createElement(ctx.exports.JourneyMap,{journey,from,to,onClose(){}}));
  const page=await browser.newPage({viewport:{width,height:844},deviceScaleFactor:2});
  await page.setContent(`<style>@font-face{font-family:JetBrainsMono;src:url(data:font/ttf;base64,${fs.readFileSync('assets/JetBrainsMono.ttf').toString('base64')})}*{box-sizing:border-box}html,body{margin:0;height:100%;display:flex;flex-direction:column;font-family:JetBrainsMono}</style>${markup}`);
  if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1))throw Error('Map layout overflow');
  const box=await page.locator('[data-map]').boundingBox();if(!box||box.height<180)throw Error('Map area too small');
  if(await page.getByRole('button',{name:'‹ Routes'}).count()!==1)throw Error('Back action unavailable');
  if(width===390&&!dark)await page.screenshot({path:walking?'dist/pedestrian-map-preview.png':'dist/selected-journey-map-preview.png'});
  await page.close();
 }console.log('Selected journey map layouts passed at 320/390/430px in light/dark; geometry-only preview saved');}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
