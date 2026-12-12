/* Autocomplete data drives MariBus-owned rows. No external Maps action per row. */
(() => {
 const params=new URLSearchParams(location.search),results=document.getElementById('results'),status=document.getElementById('status');
 document.body.classList.toggle('dark',params.get('theme')==='dark');
 let active=true,requestId='',query='',version=0,places,session,selected=false,timer;
 const controller=new AbortController(),send=value=>{if(active)window.ReactNativeWebView?.postMessage(JSON.stringify(value));};
 const categoryIcons=[
  [['train_station','subway_station','light_rail_station'],'M6 21h12M8 18l-2 3m10-3 2 3M8 7h8m-8 5h.01M16 12h.01M4 8a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z'],
  [['bus_station','bus_stop'],'M5 6a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3zM5 12h14M8 16h.01M16 16h.01M7 19v2m10-2v2'],
  [['shopping_mall'],'M5 8h14l1 13H4zM9 10V6a3 3 0 0 1 6 0v4'],
  [['hotel','lodging','motel','resort_hotel'],'M3 18v-9m0 7h18m0 2v-5a3 3 0 0 0-3-3H9v6m-6-3h6'],
  [['restaurant','cafe','bakery'],'M5 3v6m3-6v18m3-18v6a3 3 0 0 1-6 0m14-6v18m0-18c-3 2-3 6-3 9h3'],
  [['bowling_alley','ice_skating_rink','sports_complex','gym','stadium','amusement_center'],'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0zM3 12h18M12 3c4 4 4 14 0 18m0-18c-4 4-4 14 0 18'],
 ];
 function categoryIcon(types){
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');
  const match=Array.isArray(types)?categoryIcons.find(([keys])=>keys.some(key=>types.includes(key))):null;
  const path=document.createElementNS(svg.namespaceURI,'path');
  path.setAttribute('d',match?.[1]||'M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0zM14 10a2 2 0 1 1-4 0 2 2 0 0 1 4 0z');
  svg.append(path);return svg;
 }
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
    const icon=document.createElement('span');icon.className='category-icon';icon.append(categoryIcon(prediction.types));
    const copy=document.createElement('span');copy.className='suggestion-text';
    const title=document.createElement('strong');title.textContent=context?name:full||name;copy.append(title);
    if(context&&context!==name){const address=document.createElement('small');address.textContent=context;copy.append(address);}
    row.append(icon,copy);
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
