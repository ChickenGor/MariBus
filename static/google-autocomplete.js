/* Autocomplete data drives MariBus-owned rows. No external Maps action per row. */
(() => {
 const params=new URLSearchParams(location.search),results=document.getElementById('results'),status=document.getElementById('status');
 document.body.classList.toggle('dark',params.get('theme')==='dark');
 let active=true,requestId='',query='',version=0,places,session,selected=false,timer;
 const controller=new AbortController(),send=value=>{if(active)window.ReactNativeWebView?.postMessage(JSON.stringify(value));};
 const height=()=>send({type:'google-height',requestId,height:Math.max(44,Math.ceil(document.querySelector('main').getBoundingClientRect().height))});
 if(window.ResizeObserver)new ResizeObserver(height).observe(document.querySelector('main'));
 function say(text){status.textContent=text;height();}
 function failure(ticket){if(!active||ticket!==version)return;clearTimeout(timer);say('Place search is unavailable. Please retry.');send({type:'google-status',requestId,status:'error'});}
 window.gm_authFailure=()=>failure(version);
 async function search(){
  const ticket=++version,token=requestId,input=query;selected=false;results.replaceChildren();clearTimeout(timer);
  if(!places||input.trim().length<3){say('');return;}
  say('Searching…');timer=setTimeout(()=>failure(ticket),15000);
  try{
   session??=new places.AutocompleteSessionToken();
   const response=await places.AutocompleteSuggestion.fetchAutocompleteSuggestions({input,sessionToken:session,includedRegionCodes:['my'],language:'en',region:'my',locationBias:{south:2.7,west:101.3,north:3.4,east:102}});
   if(!active||ticket!==version)return;
   clearTimeout(timer);
   for(const item of response.suggestions||[]){
    const prediction=item.placePrediction;if(!prediction)continue;
    const name=String(prediction.mainText||prediction.text||'').trim().slice(0,200);if(!name)continue;
    const context=String(prediction.secondaryText||'').trim();
    const full=String(prediction.text||'').trim();
    const row=document.createElement('button');row.type='button';
    const title=document.createElement('strong');title.textContent=context?name:full||name;row.append(title);
    if(context&&context!==name){const address=document.createElement('small');address.textContent=context;row.append(address);}
    row.addEventListener('click',async()=>{
     if(!active||ticket!==version||selected)return;selected=true;for(const button of results.querySelectorAll('button'))button.disabled=true;say('Selecting place…');
     clearTimeout(timer);timer=setTimeout(()=>failure(ticket),15000);
     try{
      const place=prediction.toPlace();await place.fetchFields({fields:['location']});
      if(!active||ticket!==version)return;
      const lat=place.location?.lat(),lng=place.location?.lng();
      if(typeof place.id!=='string'||!Number.isFinite(lat)||Math.abs(lat)>85||!Number.isFinite(lng)||Math.abs(lng)>180)throw Error('Missing location');
      clearTimeout(timer);session=null;
      send({type:'google-place',requestId:token,id:place.id,lat,lng,name,userLabel:input.trim().slice(0,200)});
     }catch{failure(ticket);}
    });results.append(row);
   }
   say(results.childElementCount?'':'No places found. Try adding a town or street.');send({type:'google-status',requestId:token,status:'loaded'});
  }catch{failure(ticket);}
 }
 window.mariBusSetQuery=value=>{
  if(!active||typeof value?.query!=='string'||typeof value?.requestId!=='string')return;
  requestId=value.requestId;query=value.query.slice(0,200);send({type:'google-inline-ready',requestId});void search();
 };
 window.mariBusAutocompleteReady=async()=>{try{places=await google.maps.importLibrary('places');if(!active)return;if(!places.AutocompleteSuggestion)throw Error('Autocomplete unavailable');void search();}catch{failure(version);}};
 window.addEventListener('pagehide',()=>{active=false;version++;controller.abort();clearTimeout(timer);session=null;});
 timer=setTimeout(()=>failure(version),20000);
 fetch('/api/config',{signal:controller.signal,cache:'no-store'}).then(r=>{if(!r.ok)throw Error();return r.json();}).then(config=>{
  if(!active)return;if(!config.google_maps_api_key)throw Error('Missing key');
  const url=new URL('https://maps.googleapis.com/maps/api/js');url.search=new URLSearchParams({key:config.google_maps_api_key,v:'weekly',loading:'async',callback:'mariBusAutocompleteReady',region:'MY',language:'en'});
  const script=document.createElement('script');script.src=url.href;script.async=true;script.onerror=()=>failure(version);document.head.append(script);
 }).catch(()=>failure(version));
})();
