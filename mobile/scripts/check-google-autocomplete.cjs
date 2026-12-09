// Actual autocomplete page with a controlled Google SDK: no live quota consumed by default.
const fs=require('node:fs'),path=require('node:path'),{createRequire}=require('node:module');
const {chromium}=createRequire(path.resolve(__dirname,'../../package.json'))('@playwright/test');
const live=process.argv.includes('--live'),origin='https://mari-bus.vercel.app';
const mock=`window.requests=[];window.google={maps:{importLibrary:async()=>({AutocompleteSessionToken:class{},AutocompleteSuggestion:{fetchAutocompleteSuggestions:async req=>{window.requests.push(req);if(req.input==='Error')throw Error('fixture provider failure');if(req.input==='Slow')await new Promise(r=>window.releaseSlow=r);return{suggestions:[{placePrediction:{mainText:{toString:()=>req.input==='Sunway Py'?'Sunway Pyramid Shopping Mall':req.input},secondaryText:{toString:()=> 'Bandar Sunway, Selangor'},toPlace:()=>({id:'ChIJ_fixture_sunway',location:{lat:()=>3.073,lng:()=>101.605},fetchFields:async()=>{if(req.input==='Slow selection')await new Promise(r=>window.releaseSelection=r);}})}}]}}}})}};window.mariBusAutocompleteReady();`;
(async()=>{const browser=await chromium.launch({headless:true});try{
 for(const width of live?[390]:[320,390,430])for(const dark of live?[false]:[false,true]){
  const page=await browser.newPage({viewport:{width,height:430}});
  await page.addInitScript(()=>{window.messages=[];window.ReactNativeWebView={postMessage:raw=>window.messages.push(JSON.parse(raw))};});
  await page.route('**/static/google-autocomplete.html*',r=>r.fulfill({contentType:'text/html',body:fs.readFileSync('../static/google-autocomplete.html','utf8')}));
  await page.route('**/static/google-autocomplete.js',r=>r.fulfill({contentType:'application/javascript',body:fs.readFileSync('../static/google-autocomplete.js','utf8')}));
  if(!live){await page.route('**/api/config',r=>r.fulfill({json:{google_maps_api_key:'fixture'}}));await page.route('https://maps.googleapis.com/**',r=>r.fulfill({contentType:'application/javascript',body:mock}));}
  await page.goto(origin+'/static/google-autocomplete.html?theme='+(dark?'dark':'light'));
  await page.evaluate(()=>window.mariBusSetQuery({query:'Sunway Py',requestId:'first'}));
  await page.getByRole('button').first().waitFor({timeout:25000});
  if(await page.locator('a').count())throw Error('Unexpected external link');
  if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1))throw Error('Horizontal overflow');
  await page.screenshot({fullPage:true,path:`dist/autocomplete-${width}-${dark?'dark':'light'}${live?'-live':''}.png`});
  await page.getByRole('button').first().click();
  await page.waitForFunction(()=>window.messages.some(m=>m.type==='google-place'));
  let selected=await page.evaluate(()=>window.messages.filter(m=>m.type==='google-place'));
  if(selected.length!==1||selected[0].name==='Sunway Py'||!Number.isFinite(selected[0].lat)||selected[0].userLabel!=='Sunway Py')throw Error('Selected full name/coordinates missing');
  if(!live){
   await page.evaluate(()=>{window.mariBusSetQuery({query:'Slow',requestId:'old'});window.mariBusSetQuery({query:'<img src=x onerror=alert(1)>',requestId:'new'});});
   await page.getByRole('button',{name:'<img src=x onerror=alert(1)>',exact:false}).waitFor();
   await page.evaluate(()=>window.releaseSlow());
   if(await page.locator('img').count())throw Error('Provider text interpreted as HTML');
   if((await page.getByRole('button').first().innerText()).startsWith('Slow'))throw Error('Stale results replaced newest query');
   const tokens=await page.evaluate(()=>window.requests.slice(1).map(r=>r.sessionToken));if(!tokens.length)throw Error('No new session');
   await page.evaluate(()=>window.mariBusSetQuery({query:'Slow selection',requestId:'select-old'}));
   await page.getByRole('button',{name:'Slow selection',exact:false}).click();
   await page.waitForFunction(()=>typeof window.releaseSelection==='function');
   await page.evaluate(()=>{window.mariBusSetQuery({query:'Newest',requestId:'select-new'});window.releaseSelection();});
   await page.getByRole('button',{name:'Newest',exact:false}).waitFor();
   if(await page.evaluate(()=>window.messages.some(m=>m.type==='google-place'&&m.requestId==='select-old')))throw Error('Stale selection accepted');
   await page.evaluate(()=>window.mariBusSetQuery({query:'Error',requestId:'error'}));
   await page.waitForFunction(()=>window.messages.some(m=>m.type==='google-status'&&m.requestId==='error'&&m.status==='error'));

  }
  await page.close();
 }
 console.log(live?'Live Google autocomplete: suggestions, selected full name and coordinates passed':'Autocomplete fixtures: six layouts/themes, full name/coordinate handoff, literal provider text, stale response and no external actions passed');
}finally{await browser.close();}})().catch(e=>{console.error(String(e).replace(/AIza[\w-]+/g,'[redacted]'));process.exitCode=1;});
