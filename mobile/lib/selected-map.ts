import type { Feature, FeatureCollection, LineString, Point } from 'geojson';
import { apiBase, routeColor, validPlace, type Journey, type Leg, type Place } from './journeys';
export type Coordinate = [number, number];
export type RouteStop = { id: string; name: string; coordinate: Coordinate };
export type MapLeg = { route: string; color: string; terminus: string; stops: RouteStop[]; coordinates: Coordinate[]; schematic: boolean };
export type SelectedMap = { collection: FeatureCollection; legs: MapLeg[]; bounds: [Coordinate, Coordinate]; connections: number; schematic: boolean };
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
  const fallback={route:leg.route_short_name,terminus:stops.at(-1)!.name,color:routeColor(leg.route_color),stops:selected,coordinates:selected.map(s=>s.coordinate),schematic:true};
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
export async function loadSelectedMap(journey: Journey, from: Place, to: Place, signal: AbortSignal, base?: string): Promise<SelectedMap> {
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
  const link=(a:Coordinate,b:Coordinate)=>{if(distance(a,b)>25){features.push({type:'Feature',properties:{kind:'connection',color:'#6B7280'},geometry:{type:'LineString',coordinates:[a,b]}});all.push(a,b);connections++;}};
  legs.forEach((leg,index)=>{
    features.push({type:'Feature',properties:{kind:'ride',color:leg.color,schematic:leg.schematic},geometry:{type:'LineString',coordinates:leg.coordinates}});all.push(...leg.coordinates);
    leg.stops.forEach((stop,i)=>{
      let role='stop',label=stop.name;
      if(i===0){role=index===0?'board':'transfer';label=`${index===0?'Board':'Change'}: ${stop.name}`;}
      if(i===leg.stops.length-1){role=index===legs.length-1?'alight':'transfer';label=`${index===legs.length-1?'Get off':'Change'}: ${stop.name}`;}
      if(!features.some(f=>f.geometry.type==='Point' && distance(f.geometry.coordinates as Coordinate,stop.coordinate)<5 && f.properties?.role===role))addPoint(stop.coordinate,label,role,leg.color);
    });
    if(index)link(legs[index-1].stops.at(-1)!.coordinate,leg.stops[0].coordinate);
  });
  const origin:Coordinate=[from.lng,from.lat],destination:Coordinate=[to.lng,to.lat],board=legs[0].stops[0].coordinate,alight=legs.at(-1)!.stops.at(-1)!.coordinate;
  link(origin,board);link(alight,destination);
  if(distance(origin,board)>25)addPoint(origin,`Start: ${from.name}`,'endpoint','#2563EB');
  if(distance(destination,alight)>25)addPoint(destination,`Destination: ${to.name}`,'endpoint','#C02678');
  const sw:Coordinate=[Infinity,Infinity],ne:Coordinate=[-Infinity,-Infinity];
  for(const p of all){sw[0]=Math.min(sw[0],p[0]);sw[1]=Math.min(sw[1],p[1]);ne[0]=Math.max(ne[0],p[0]);ne[1]=Math.max(ne[1],p[1]);}
  return {collection:{type:'FeatureCollection',features},legs,bounds:[sw,ne],connections,schematic:legs.some(l=>l.schematic)};
}
