/* Google UI Kit owns the result UI and its attribution. No shadow-DOM scraping. */
(() => {
  const params=new URLSearchParams(location.search), inline=params.get('inline')==='1';
  let requestId=params.get('request')||'';
  const input=document.getElementById('query'),submit=document.getElementById('submit'),status=document.getElementById('status');
  const selection=document.getElementById('selection'),label=document.getElementById('label');
  let active=true,searchElement,createResults,selected=null,controller=new AbortController(),timer;
  input.value=(params.get('q')||'').slice(0,200);
  if(inline){document.documentElement.classList.add('inline');document.documentElement.classList.toggle('dark',params.get('theme')==='dark');}
  const send=value=>window.ReactNativeWebView?.postMessage(JSON.stringify(value));
  function height(){if(inline)send({type:'google-height',requestId,height:Math.max(44,Math.ceil(document.querySelector('main').getBoundingClientRect().height))});}
  if(inline&&window.ResizeObserver)new ResizeObserver(height).observe(document.querySelector('main'));
  window.mariBusSetQuery=value=>{
    if(!inline||!active||typeof value?.query!=='string'||typeof value?.requestId!=='string')return;
    requestId=value.requestId;send({type:'google-inline-ready',requestId});input.value=value.query.slice(0,200);selected=null;selection.hidden=true;
    if(searchElement)searchElement.selectable=false;
    if(createResults)search();
  };
  const say=text=>{status.textContent=text;height();};
  const fail=()=>{if(!active)return;clearTimeout(timer);say('Google places could not load. Check your connection or use station search.');submit.disabled=false;submit.textContent=createResults?'Search':'Retry';if(inline)send({type:'google-status',requestId,status:'error'});};
  window.gm_authFailure=fail;
  function search() {
    if(!active)return;
    if(!createResults){location.reload();return;}
    const q=input.value.trim();if(q.length<3){say('Enter at least 3 characters.');return;}
    selected=null;selection.hidden=true;submit.disabled=true;say('Searching Google places…');
    searchElement=createResults();
    const request=document.createElement('gmp-place-text-search-request');
    request.maxResultCount=inline?3:5;
    request.locationRestriction={south:.8,west:99.5,north:7.5,east:119.5};
    request.textQuery=/malaysia/i.test(q)?q:`${q}, Malaysia`;
    searchElement.append(request);
    clearTimeout(timer);timer=setTimeout(fail,15000);
  }
  document.getElementById('search').addEventListener('submit',event=>{event.preventDefault();search();});
  input.addEventListener('input',()=>{selected=null;selection.hidden=true;if(searchElement)searchElement.selectable=false;});
  document.getElementById('confirm').addEventListener('click',()=>{
    if(!active||!selected||!label.value.trim())return;
    window.ReactNativeWebView?.postMessage(JSON.stringify({type:'google-place',requestId,
      id:selected.id,lat:selected.lat,lng:selected.lng,name:label.value.trim().slice(0,200)}));
  });
  window.addEventListener('pagehide',()=>{active=false;controller.abort();clearTimeout(timer);selected=null;});
  window.mariBusPlacesReady=async()=>{
    try{
      await google.maps.importLibrary('places');
      if(!active)return;
      if(!google.maps.places.PlaceSearchElement)throw Error('UI Kit unavailable');
      createResults=()=>{
      const element=document.createElement('gmp-place-search');element.selectable=true;
      if(inline){
        element.setAttribute('attribution-position','bottom');
        const template=document.createElement('template');template.setAttribute('slot','details-item');
        template.content.append(document.createElement('gmp-place-name'),document.createElement('gmp-place-address'));
        const attribution=document.createElement('gmp-place-attribution');attribution.setAttribute('light-scheme-color',params.get('theme')==='dark'?'white':'black');attribution.setAttribute('dark-scheme-color','white');element.append(template,attribution);
      }else element.append(document.createElement('gmp-place-all-content'));
      element.addEventListener('gmp-load',()=>{if(!active||searchElement!==element)return;clearTimeout(timer);submit.disabled=false;if(inline)send({type:'google-status',requestId,status:'loaded'});say(element.places?.length?(inline?'':'Choose your place below.'):'No places found. Try adding a town or street.');});
      element.addEventListener('gmp-error',()=>{if(searchElement===element)fail();});
      element.addEventListener('gmp-select',event=>{
        if(!active||searchElement!==element||!element.selectable)return;
        const place=event.place,lat=place?.location?.lat(),lng=place?.location?.lng();
        if(typeof place?.id!=='string'||!Number.isFinite(lat)||Math.abs(lat)>85||!Number.isFinite(lng)||Math.abs(lng)>180){say('This place has no usable location. Choose another result.');return;}
        selected={id:place.id,lat,lng};
        if(inline){send({type:'google-place',requestId,id:selected.id,lat,lng,name:input.value.trim().slice(0,200)});return;}
        label.value=input.value.trim();selection.hidden=false;input.blur();label.blur();
      });
      document.getElementById('results').replaceChildren(element);return element;
      };
      submit.disabled=false;submit.textContent='Search';clearTimeout(timer);
      if(input.value.trim().length>=3)search();else say('Search for a shop, landmark or address in Malaysia.');
    }catch{fail();}
  };
  timer=setTimeout(()=>{controller.abort();fail();},20000);
  fetch('/api/config',{signal:controller.signal,cache:'no-store'}).then(response=>{if(!response.ok)throw Error();return response.json();}).then(config=>{
    if(!active)return;
    if(!config.google_maps_api_key){if(inline)send({type:'google-status',requestId,status:'error'});say('Google place search is not configured yet. You can still use station search.');clearTimeout(timer);return;}
    const url=new URL('https://maps.googleapis.com/maps/api/js');
    url.search=new URLSearchParams({key:config.google_maps_api_key,v:'weekly',loading:'async',callback:'mariBusPlacesReady',region:'MY',language:'en'}).toString();
    const script=document.createElement('script');script.src=url.href;script.async=true;script.onerror=fail;document.head.append(script);
  }).catch(()=>{if(active)fail();});
})();
