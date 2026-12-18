import { apiBase, displayLineColor, routeColor, type Journey, type Place } from './journeys';
export type Point = { latitude:number; longitude:number };
export type GoogleStep = { mode:string; points:Point[]; seconds:number; metres:number; name:string; from?:Point; to?:Point; fromName?:string; toName?:string; departure?:number; arrival?:number; headsign?:string; color:string };
export type GoogleRoute = { steps:GoogleStep[] };
const point=(v:any):Point|undefined=>Number.isFinite(v?.latitude)&&Math.abs(v.latitude)<=90&&Number.isFinite(v?.longitude)&&Math.abs(v.longitude)<=180?{latitude:v.latitude,longitude:v.longitude}:undefined;
const seconds=(v:unknown)=>typeof v==='string'&&/^\d+(\.\d+)?s$/.test(v)?parseFloat(v):NaN;
export function decodePolyline(encoded:unknown):Point[]{
 if(typeof encoded!=='string'||encoded.length>500000)return[];
 let i=0,lat=0,lng=0;const points:Point[]=[];
 while(i<encoded.length){const pair:number[]=[];for(let axis=0;axis<2;axis++){let value=0,shift=0,b=0;do{if(i>=encoded.length||shift>30)return[];b=encoded.charCodeAt(i++)-63;if(b<0||b>63)return[];value|=(b&31)<<shift;shift+=5;}while(b>=32);pair.push(value&1?~(value>>1):value>>1);}lat+=pair[0];lng+=pair[1];const p=point({latitude:lat/1e5,longitude:lng/1e5});if(!p)return[];points.push(p);}
 return points;
}
export function obsoleteSJ02(s:GoogleStep){
 const code=s.name.toUpperCase().replace(/[^A-Z0-9]/g,'');if(!['SJ02','SMARTSJ02'].includes(code))return false;
 const name=(s.fromName||'').toUpperCase().replace(/[^A-Z0-9]/g,'');if(!/^(?:OPP|OPPOSITE)?LOTUSS?PUCHONG(?:OPP|OPPOSITE)?$/.test(name))return false;
 return /SS18/.test((s.headsign||'').toUpperCase().replace(/[^A-Z0-9]/g,''))||!!(s.from&&s.to&&Math.abs(s.from.latitude-3.035177)<.0007&&Math.abs(s.from.longitude-101.616545)<.0007&&s.to.latitude>s.from.latitude+.002);
}
export function normalizeGoogle(data:unknown,date:string,requested:number,timeMode:'depart_at'|'arrive_by'='depart_at'):Journey[]{
 if(!Array.isArray(data))return[];
 const clock=(t:number)=>{const sec=Math.round((t-Date.parse(`${date}T00:00:00+08:00`))/1000);return `${Math.floor(sec/3600)}:${String(Math.floor(sec%3600/60)).padStart(2,'0')}:${String(sec%60).padStart(2,'0')}`;};
 return data.flatMap((r:any)=>{
 const steps:GoogleStep[]=(r.legs||[]).flatMap((l:any)=>(l.steps||[]).map((s:any)=>{const t=s.transitDetails,d=t?.stopDetails,name=t?.transitLine?.nameShort||t?.transitLine?.name||'Transit';return{mode:s.travelMode,points:decodePolyline(s.polyline?.encodedPolyline),seconds:seconds(s.staticDuration||s.duration),metres:s.distanceMeters||0,name,color:displayLineColor(name,routeColor(t?.transitLine?.color||'')),from:point(d?.departureStop?.location?.latLng||s.startLocation?.latLng),to:point(d?.arrivalStop?.location?.latLng||s.endLocation?.latLng),fromName:d?.departureStop?.name,toName:d?.arrivalStop?.name,departure:Date.parse(d?.departureTime),arrival:Date.parse(d?.arrivalTime),headsign:t?.headsign};}));
 const transit=steps.filter(s=>s.mode==='TRANSIT'),first=transit[0],last=transit.at(-1);
 if(!first||!last||transit.some(s=>obsoleteSJ02(s)||!s.from||!s.to||!Number.isFinite(s.departure)||!Number.isFinite(s.arrival)||s.arrival!<s.departure!)||steps.some(s=>!s.points.length||!Number.isFinite(s.seconds)||s.seconds<0))return[];
 const access=steps.slice(0,steps.indexOf(first)).reduce((n,s)=>n+s.seconds,0),egress=steps.slice(steps.indexOf(last)+1).reduce((n,s)=>n+s.seconds,0);
 const arrival=last.arrival!+egress*1000;if(timeMode==='depart_at'&&first.departure!<requested+access*1000-1000)return[];if(timeMode==='arrive_by'&&arrival>requested)return[];
 const legs=transit.map(s=>({route_short_name:s.name,route_color:s.color,departure_time:clock(s.departure!),arrival_time:clock(s.arrival!)}));
 const started=first.departure!-access*1000;
 return[{...legs[0],provider:'google' as const,googleRoute:{steps},agency:'google',legs,total_minutes:Math.ceil((arrival-(timeMode==='depart_at'?requested:started))/60000),walk_minutes:Math.ceil(steps.filter(s=>s.mode==='WALK').reduce((n,s)=>n+s.seconds,0)/60),transfers:transit.length-1,from_stop:{stop_id:'google-departure',stop_name:first.fromName||'Boarding stop',distance_m:steps.slice(0,steps.indexOf(first)).reduce((n,s)=>n+s.metres,0)},to_stop:{stop_id:'google-arrival',stop_name:last.toName||'Alighting stop',distance_m:steps.slice(steps.indexOf(last)+1).reduce((n,s)=>n+s.metres,0)},departure_time:clock(first.departure!),arrival_time:clock(last.arrival!),destinationTime:arrival}];
 });
}
async function directions(origin:Pick<Place,'lat'|'lng'>,destination:Pick<Place,'lat'|'lng'>,mode:string,at:number,signal:AbortSignal,base?:string,timeMode:'depart_at'|'arrive_by'='depart_at'){
 const response=await fetch(`${apiBase(base)}/api/directions`,{method:'POST',headers:{'Content-Type':'application/json'},signal,body:JSON.stringify({origin,destination,travel_mode:mode,transit_time:new Date(at).toISOString(),transit_time_mode:timeMode})});
 if(!response.ok)throw Error('Google Transit is unavailable.');const body=await response.json();if(body.success!==true||!Array.isArray(body.data))throw Error('Google Transit is unavailable.');return body.data;
}
const station={lat:3.033440,lng:101.616190};
export async function googleJourneys(from:Place,to:Place,date:string,at:number,signal:AbortSignal,base?:string,timeMode:'depart_at'|'arrive_by'='depart_at'){
 const direct=directions(from,to,'TRANSIT',at,signal,base,timeMode).then(r=>normalizeGoogle(r,date,at,timeMode));
 const near=Math.hypot((from.lat-station.lat)*111000,(from.lng-station.lng)*111000)<2500;
 const probe:Promise<Journey[]>=near&&timeMode==='depart_at'?(async()=>{const walks=await directions(from,station,'WALK',at,signal,base);const walk=walks[0],duration=seconds(walk?.duration);if(!Number.isFinite(duration))return[];
 const raw=await directions(station,to,'TRANSIT',at+duration*1000+60000,signal,base);
 return raw.flatMap((r:any)=>{const combined={...r,legs:[...(walk.legs||[]),...(r.legs||[])]};return normalizeGoogle([combined],date,at).filter(j=>{const s=j.googleRoute!.steps.find(s=>s.mode==='TRANSIT')!;return /^(SJ02|SMARTSJ02)$/.test(s.name.toUpperCase().replace(/[^A-Z0-9]/g,''))&&s.from&&Math.hypot((s.from.latitude-station.lat)*111000,(s.from.longitude-station.lng)*111000)<60;});});})():Promise.resolve([]);
 const results=await Promise.allSettled([direct,probe]);if(results[0].status==='rejected'&&(!near||results[1].status==='rejected'))throw Error('Google Transit is unavailable.');
 const unique=new Map<string,Journey>();for(const result of results)if(result.status==='fulfilled')for(const j of result.value){const k=JSON.stringify(j.googleRoute!.steps.filter(s=>s.mode==='TRANSIT').map(s=>[s.name,s.fromName,s.departure,s.toName]));const prev=unique.get(k);if(!prev||j.walk_minutes<prev.walk_minutes)unique.set(k,j);}return{journeys:[...unique.values()]};
}
