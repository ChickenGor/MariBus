// Actual web MapLibre rendering of the native style; not a native/phone test.
const fs=require('node:fs'),path=require('node:path'),{createRequire}=require('node:module');
const {chromium}=createRequire(path.resolve(__dirname,'../../package.json'))('@playwright/test');
const spec=require('../assets/map-grey.json');
(async()=>{
 const browser=await chromium.launch({headless:true,args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
 try{
  const page=await browser.newPage({viewport:{width:900,height:640},deviceScaleFactor:1});
  await page.setContent('<html><head><link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/maplibre-gl@5.16.0/dist/maplibre-gl.css"></head><body style="margin:0"><div id="map" style="width:100vw;height:100vh"></div><script src="https://cdn.jsdelivr.net/npm/maplibre-gl@5.16.0/dist/maplibre-gl.js"></script></body></html>');
  await page.waitForFunction(()=>!!window.maplibregl,{},{timeout:20000});
  await page.evaluate(style=>new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>reject(Error('Map style/tiles did not load')),30000);
   window.previewMap=new maplibregl.Map({container:'map',style,center:[101.617,3.034],zoom:14.1,bearing:-14,pitch:0,attributionControl:true,preserveDrawingBuffer:true});
   window.previewMap.once('idle',()=>{clearTimeout(timer);resolve();});
   window.previewMap.on('error',e=>{console.error(e.error?.message);});
  }),spec);
  if(!await page.evaluate(()=>window.previewMap.isStyleLoaded()))throw Error('Style failed');
  await page.screenshot({path:'dist/grey-map-puchong.png'});
  await page.evaluate(()=>new Promise(resolve=>{window.previewMap.once('idle',resolve);window.previewMap.jumpTo({center:[101.690,3.149],zoom:13.8,bearing:-14});}));
  await page.screenshot({path:'dist/grey-map-kl.png'});
  console.log('Grey style rendered with real OSM tiles in Puchong and Kuala Lumpur; native phone check remains pending');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
