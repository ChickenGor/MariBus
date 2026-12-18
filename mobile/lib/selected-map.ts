import type { Feature, FeatureCollection, LineString, Point } from 'geojson';
import { apiBase, displayLineColor, routeColor, validPlace, type Journey, type Leg, type Place } from './journeys';
export type Coordinate = [number, number];
export type RouteStop = { id: string; name: string; coordinate: Coordinate };
export type MapLeg = { route: string; color: string; terminus: string; stops: RouteStop[]; coordinates: Coordinate[]; schematic: boolean };
export type WalkingLink = { role: string; status: 'loading'|'routed'|'unavailable'; metres?: number; seconds?: number; community?: boolean; gaps?: boolean; snapshot?: string; provider?: 'osrm'|'openrouteservice' };
export type SelectedMap = { collection: FeatureCollection; legs: MapLeg[]; bounds: [Coordinate, Coordinate]; connections: number; schematic: boolean; walks: WalkingLink[] };
export type JourneyMapProps = { journey: Journey; from: Place; to: Place; onClose: () => void };
function coordinate(lng: unknown, lat: unknown): Coordinate | null {
  if (lng === null || lat === null || lng === '' || lat === '') return null;
  const x = Number(lng), y = Number(lat);
  return Number.isFinite(x) && Math.abs(x) <= 180 && Number.isFinite(y) && Math.abs(y) <= 85 ? [x,y] : null;
}
export function distance(a: Coordinate, b: Coordinate) {
  const x=(a[0]-b[0])*111320*Math.cos((a[1]+b[1])*Math.PI/360), y=(a[1]-b[1])*111320;
  return Math.hypot(x,y);
}
function project(shape: Coordinate[], point: Coordinate, minimum: number) {
  const scale=111320*Math.cos(point[1]*Math.PI/180), candidates: {index:number;coordinate:Coordinate;distance:number}[]=[];
  let best=Infinity;
  for(let i=Math.floor(minimum);i<shape.length-1;i++){
    const a=shape[i],b=shape[i+1],x=(b[0]-a[0])*scale,y=(b[1]-a[1])*111320;
    const length=x*x+y*y;
    const t=Math.max(Math.max(0,minimum-i),Math.min(1,length ? ((point[0]-a[0])*scale*x+(point[1]-a[1])*111320*y)/length : 0));
    if(t>1)continue;
    const p:Coordinate=[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t], d=distance(point,p);
    if(d<=150){best=Math.min(best,d);candidates.push({index:i+t,coordinate:p,distance:d});}
  }
  // Prefer the first near-equivalent match on loops instead of a later lap.
  return candidates.find(c=>c.distance<=best+3) || null;
}
export function trimRoute(data: unknown, fromId: string, toId: string, leg: Leg): MapLeg {
  const route=data as {stops?:unknown[];shape?:unknown[]};
  if(!route || !Array.isArray(route.stops) || route.stops.length>1000)throw new Error('Route stops are unavailable. Try another option.');
  const stops:RouteStop[]=route.stops.map(value=>{
    const stop=value as Record<string,unknown>, p=stop && coordinate(stop.stop_lon,stop.stop_lat);
    if(!p || typeof stop.stop_id!=='string' || typeof stop.stop_name!=='string')throw new Error('Route contains invalid station locations.');
    return {id:stop.stop_id,name:stop.stop_name,coordinate:p};
  });
  const start=stops.findIndex(s=>s.id===fromId), end=stops.findIndex((s,i)=>i>start && s.id===toId);
  if(start<0 || end<=start)throw new Error('The selected stops do not match this service direction.');
  const selected=stops.slice(start,end+1), shape:Coordinate[]=[];
  if(Array.isArray(route.shape) && route.shape.length<=100000)for(const value of route.shape){
    const p=value as Record<string,unknown>, c=p && coordinate(p.lon,p.lat);
    if(!c){shape.length=0;break;}shape.push(c);
  }
  const fallback={route:leg.route_short_name,terminus:stops.at(-1)!.name,color:routeColor(displayLineColor(leg.route_short_name,leg.route_color)),stops:selected,coordinates:selected.map(s=>s.coordinate),schematic:true};
  if(shape.length<2)return fallback;
  let cursor=0;const anchors=[];
  for(const stop of stops){const anchor=project(shape,stop.coordinate,cursor);if(!anchor)return fallback;anchors.push(anchor);cursor=anchor.index;}
  const first=anchors[start],last=anchors[end];
  if(last.index<=first.index)return fallback;
  const coordinates=[first.coordinate,...shape.slice(Math.floor(first.index)+1,Math.ceil(last.index)),last.coordinate];
  return {...fallback,coordinates,schematic:false};
}
export function requestedLegs(journey: Journey) {
  const legs=journey.legs?.length ? journey.legs : [journey];
  if(legs.length>2 || legs.length!==journey.transfers+1)throw new Error('This journey has unsupported transfer details.');
  const transfer=journey.transfer_stop;
  return legs.map((leg,index)=>{
    const from=index===0 ? journey.from_stop.stop_id : transfer?.to_stop?.stop_id || transfer?.board_stop_id;
    const to=index===legs.length-1 ? journey.to_stop.stop_id : transfer?.from_stop?.stop_id || transfer?.stop_id;
    if(!from || !to || typeof leg.route_id!=='string' || !leg.route_id || typeof leg.trip_id!=='string' || !leg.trip_id)throw new Error('Route details are unavailable for this option.');
    return {leg,from,to};
  });
}
export async function loadSelectedMap(journey: Journey, from: Place, to: Place, signal: AbortSignal, base?: string, onTransitReady?: (data: SelectedMap)=>void): Promise<SelectedMap> {
  if(!validPlace(from) || !validPlace(to) || !coordinate(from.lng,from.lat) || !coordinate(to.lng,to.lat))throw new Error('Choose valid journey endpoints.');
  const legs=await Promise.all(requestedLegs(journey).map(async request=>{
    const params=new URLSearchParams({agency:journey.agency,trip_id:request.leg.trip_id!});
    const response=await fetch(`${apiBase(base)}/api/routes/${encodeURIComponent(request.leg.route_id!)}?${params}`,{signal});
    if(!response.ok)throw new Error('Route details could not load. Check your connection and retry.');
    const body=await response.json();
    if(body?.success!==true || !body.data)throw new Error('Route details are unavailable.');
    return trimRoute(body.data,request.from,request.to,request.leg);
  }));
  const features:Feature<LineString|Point>[]=[], all:Coordinate[]=[];
  const addPoint=(p:Coordinate,label:string,role:string,color:string)=>{features.push({type:'Feature',properties:{kind:'station',label,role,color},geometry:{type:'Point',coordinates:p}});all.push(p);};
  let connections=0;
  const links:{a:Coordinate;b:Coordinate;role:string}[]=[];
  const link=(a:Coordinate,b:Coordinate,role:string)=>{if(distance(a,b)>25){features.push({type:'Feature',properties:{kind:'connection',role,color:'#6B7280'},geometry:{type:'LineString',coordinates:[a,b]}});all.push(a,b);links.push({a,b,role});connections++;}};
  legs.forEach((leg,index)=>{
    features.push({type:'Feature',properties:{kind:'ride',color:leg.color,schematic:leg.schematic},geometry:{type:'LineString',coordinates:leg.coordinates}});all.push(...leg.coordinates);
    leg.stops.forEach((stop,i)=>{
      let role='stop',label=stop.name;
      if(i===0){role=index===0?'board':'transfer';label=`${index===0?'Board':'Change'}: ${stop.name}`;}
      if(i===leg.stops.length-1){role=index===legs.length-1?'alight':'transfer';label=`${index===legs.length-1?'Get off':'Change'}: ${stop.name}`;}
      if(!features.some(f=>f.geometry.type==='Point' && distance(f.geometry.coordinates as Coordinate,stop.coordinate)<5 && f.properties?.role===role))addPoint(stop.coordinate,label,role,leg.color);
    });
    if(index)link(legs[index-1].stops.at(-1)!.coordinate,leg.stops[0].coordinate,'Transfer walk');
  });
  const origin:Coordinate=[from.lng,from.lat],destination:Coordinate=[to.lng,to.lat],board=legs[0].stops[0].coordinate,alight=legs.at(-1)!.stops.at(-1)!.coordinate;
  link(origin,board,'Walk to board');link(alight,destination,'Walk to destination');
  if(distance(origin,board)>25)addPoint(origin,`Start: ${from.name}`,'endpoint','#2563EB');
  if(distance(destination,alight)>25)addPoint(destination,`Destination: ${to.name}`,'endpoint','#C02678');
  const bounds=():[Coordinate,Coordinate]=>{
    const sw:Coordinate=[Infinity,Infinity],ne:Coordinate=[-Infinity,-Infinity];
    for(const p of all){sw[0]=Math.min(sw[0],p[0]);sw[1]=Math.min(sw[1],p[1]);ne[0]=Math.max(ne[0],p[0]);ne[1]=Math.max(ne[1],p[1]);}return [sw,ne];
  };
  const initial:SelectedMap={collection:{type:'FeatureCollection',features:[...features]},legs,bounds:bounds(),connections,schematic:legs.some(l=>l.schematic),walks:links.map(l=>({role:l.role,status:'loading'}))};
  if(signal.aborted)throw new Error('Route request aborted.');
  onTransitReady?.(initial);
  const walks=await Promise.all(links.map(async ({a,b,role}):Promise<WalkingLink>=>{
    try{
      const params=new URLSearchParams({from_lon:String(a[0]),from_lat:String(a[1]),to_lon:String(b[0]),to_lat:String(b[1])});
      const response=await fetch(`${apiBase(base)}/api/walking-route?${params}`,{signal});
      if(!response.ok)throw new Error('Walking unavailable');
      const body=await response.json(), route=body?.success===true&&body.data;
      if(!route || !Array.isArray(route.segments) || !route.segments.length || route.segments.length>2000 ||
        !['osm','osm+community'].includes(route.source)||!Number.isFinite(route.distance_m)||route.distance_m<0||route.distance_m>50000||!Number.isFinite(route.duration_seconds)||route.duration_seconds<0||route.duration_seconds>86400)throw new Error('Invalid walking response');
      let previous=a;const routed:Feature<LineString>[]=[];
      for(const part of route.segments){
        if(!['osm','community','gap'].includes(part.kind)||!Array.isArray(part.coordinates)||part.coordinates.length<2||part.coordinates.length>20000)throw new Error('Invalid walking geometry');
        const coords:Coordinate[]=part.coordinates.map((p:unknown)=>{if(!Array.isArray(p))throw new Error('Invalid coordinates');const c=coordinate(p[0],p[1]);if(!c)throw new Error('Invalid coordinates');return c;});
        if(distance(previous,coords[0])>1)throw new Error('Disconnected walking segments');
        if(part.kind==='gap'&&coords.slice(1).reduce((sum,p,i)=>sum+distance(coords[i],p),0)>15)throw new Error('Unconfirmed endpoint gap');
        previous=coords.at(-1)!;
        routed.push({type:'Feature',properties:{kind:part.kind==='gap'?'connection':'walk',role,source:part.kind,color:part.kind==='community'?'#B26A00':'#2563EB'},geometry:{type:'LineString',coordinates:coords}});
      }
      if(distance(previous,b)>1)throw new Error('Disconnected walking endpoint');
      const old=features.findIndex(f=>f.properties?.kind==='connection'&&f.properties.role===role);
      if(old>=0)features.splice(old,1);
      for(const feature of routed){features.push(feature);all.push(...feature.geometry.coordinates as Coordinate[]);}
      return {role,status:'routed',metres:route.distance_m,seconds:route.duration_seconds,community:route.source==='osm+community',gaps:route.segments.some((s:{kind:string})=>s.kind==='gap'),snapshot:typeof route.snapshot_date==='string'?route.snapshot_date:undefined,provider:route.provider==='openrouteservice'?'openrouteservice':'osrm'};
    }catch(error){if(signal.aborted)throw error;return {role,status:'unavailable'};}
  }));
  if(signal.aborted)throw new Error('Route request aborted.');
  return {...initial,collection:{type:'FeatureCollection',features},bounds:bounds(),walks};
}

// A measured pedestrian leg can invalidate an approximate itinerary. Never keep
// its old arrival time when a checked walk alone exceeds the walk budget.
export function walkingTiming(journey:Journey,data:SelectedMap|null){
 const walks=data?.walks||[];
 const checked=walks.filter(w=>w.status==='routed'&&Number.isFinite(w.seconds));
 const minutes=Math.ceil(checked.reduce((sum,w)=>sum+w.seconds!,0)/60);
 return {minutes,complete:!!data&&walks.every(w=>w.status==='routed'),conflict:minutes>journey.walk_minutes+2};
}
