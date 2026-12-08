// SDK stand-in exercises our actual hosted page; no Google key or real result is claimed.
const fs=require('node:fs'),path=require('node:path'),{createRequire}=require('node:module');
const {chromium}=createRequire(path.resolve(__dirname,'../../package.json'))('@playwright/test');
const mock=`window.google={maps:{places:{PlaceSearchElement:class{}},importLibrary:async()=>({})}};
customElements.define('gmp-place-search',class extends HTMLElement{
 connectedCallback(){this.observer=new MutationObserver(()=>{if(!this.querySelector('gmp-place-text-search-request'))return;this.places=[{id:'ChIJ_fixture_mall'}];this.dispatchEvent(new Event('gmp-load'));});this.observer.observe(this,{childList:true});}
 disconnectedCallback(){this.observer?.disconnect();}
});window.mariBusPlacesReady();`;
(async()=>{
 const browser=await chromium.launch({headless:true});
 try{
  for(const width of [320,390,430]){
   const page=await browser.newPage({viewport:{width,height:650}});
   await page.addInitScript(()=>{window.messages=[];window.ReactNativeWebView={postMessage:raw=>window.messages.push(JSON.parse(raw))};});
   await page.route('**/static/google-place-picker.html*',r=>r.fulfill({contentType:'text/html',body:fs.readFileSync('../static/google-place-picker.html','utf8')}));
   await page.route('**/static/google-place-picker.js',r=>r.fulfill({contentType:'application/javascript',body:fs.readFileSync('../static/google-place-picker.js','utf8')}));
   await page.route('**/api/config',r=>r.fulfill({json:{google_maps_api_key:'fixture-not-real'}}));
   await page.route('https://maps.googleapis.com/**',r=>r.fulfill({contentType:'application/javascript',body:mock}));
   await page.goto('http://127.0.0.1:5078/static/google-place-picker.html?q=IOI%20Mall&request=r1');
   await page.getByText('Choose your place below.').waitFor();
   await page.evaluate(()=>{
    const el=document.querySelector('gmp-place-search'),event=new Event('gmp-select');event.place={id:'ChIJ_fixture_mall',location:{lat:()=>3.044,lng:()=>101.62}};el.dispatchEvent(event);window.oldResult=el;
   });
   await page.getByLabel('Label for your journey').fill('My mall destination');await page.getByText('Use selected place').click();
   let result=await page.evaluate(()=>window.messages);
   if(result.length!==1||result[0].name!=='My mall destination'||result[0].requestId!=='r1')throw Error('Bad selection bridge');
   await page.getByLabel('Shop, landmark or address').fill('Different place');
   if(await page.getByText('Use selected place').isVisible())throw Error('Old selection survived editing');
   await page.getByRole('button',{name:'Search',exact:true}).click();
   await page.getByText('Choose your place below.').waitFor();
   await page.evaluate(()=>{const e=new Event('gmp-select');e.place={id:'ChIJ_old_place',location:{lat:()=>3,lng:()=>101}};window.oldResult.dispatchEvent(e);});
   if(await page.getByText('Use selected place').isVisible())throw Error('Late result from replaced list was accepted');
   if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1))throw Error('Picker horizontal overflow');
   await page.evaluate(()=>document.querySelector('gmp-place-search').dispatchEvent(new Event('gmp-error')));
   await page.getByText('Google places could not load.',{exact:false}).waitFor();
   await page.close();
  }
  console.log('Google picker SDK stand-in passed at 320/390/430px: hosted page, selection, label, changed-query invalidation, stale event rejection and SDK error');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
