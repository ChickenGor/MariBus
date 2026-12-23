import { displayTime, serviceTimestamp, vehicleMode, type Journey, type VehicleMode } from './journeys';
import { distance, walkingTiming, type Coordinate, type SelectedMap } from './selected-map';

export type FlowScreen='home'|'menu'|'search'|'summary'|'time'|'routes'|'details'|'navigation'|'end'|'complete';
export type JourneyPreview={journey:Journey;data:SelectedMap|null;loading:boolean;error:string};
export type GuideStop={name:string;coordinate:Coordinate};
export type GuideLeg={kind:'walk'|'wait'|'ride';title:string;detail:string;seconds:number;confirm:string;until?:number;availableAt?:number;target?:Coordinate;stops?:GuideStop[];stop?:string;route?:string;color?:string;targetName?:string;mode?:VehicleMode};
export function backScreen(screen:FlowScreen,returnTo:FlowScreen='home'):FlowScreen|null{
 if(screen==='search')return returnTo;
 return ({home:null,menu:'home',summary:'home',time:returnTo,routes:'summary',details:'routes',navigation:'end',end:'navigation',complete:'home'} as const)[screen];
}
export function guideLegs(journey:Journey,data:SelectedMap|null,date:string):GuideLeg[]{
 const result:GuideLeg[]=[];
 let clock=journey.destinationTime-journey.total_minutes*60000;
 const walk=(seconds:number,title:string,target?:Coordinate,approximate=false,routeColor?:string,targetName?:string)=>{if(seconds>0){result.push({kind:'walk',title,detail:approximate?`${Math.ceil(seconds/60)} min approximate walking · not verified · confirm when you arrive`:`${Math.ceil(seconds/60)} min walking · confirm when you arrive`,seconds,confirm:'I’m here',target,color:routeColor,targetName});clock+=seconds*1000;}};
 const estimate=(metres:number|undefined)=>Number.isFinite(metres)&&metres!>0?Math.ceil(metres!/1.3):0;
 const ride=(name:string,from:string,to:string,departure:number,arrival:number,target?:Coordinate,stops?:GuideStop[],color?:string)=>{
  const mode=vehicleMode(name,journey.agency);
  const wait=Math.max(0,(departure-clock)/1000);
  result.push({kind:'wait',title:`Board ${name}`,detail:`${from} · scheduled ${displayTime(departure)}`,seconds:wait,until:departure,availableAt:clock,confirm:'I’ve boarded',stop:from,route:name,color,mode});
  result.push({kind:'ride',title:`Get off at ${to}`,detail:`${name} · scheduled arrival ${displayTime(arrival)}`,seconds:Math.max(0,(arrival-departure)/1000),confirm:'I’ve reached my stop',target,stops,route:name,color,targetName:to,mode});clock=arrival;
 };
 if(journey.provider==='google'){
  const steps=journey.googleRoute?.steps||[];
  for(let i=0;i<steps.length;i++){
   const s=steps[i];
   if(s.mode==='WALK'){
    let seconds=s.seconds,last=s;while(steps[i+1]?.mode==='WALK'){last=steps[++i];seconds+=last.seconds;}
    const next=steps.slice(i+1).find(v=>v.mode==='TRANSIT'),p=last.points.at(-1);
    walk(seconds,next?`Walk to ${next.fromName||'the stop'}`:'Walk to your destination',p?[p.longitude,p.latitude]:undefined,false,next?.color,next?.fromName);
   }else if(s.mode==='TRANSIT'&&Number.isFinite(s.departure)&&Number.isFinite(s.arrival))ride(s.name,s.fromName||'Boarding stop',s.toName||'Alighting stop',s.departure!,s.arrival!,s.to?[s.to.longitude,s.to.latitude]:undefined,undefined,s.color);
  }
 }else if(data){
  const legs=journey.legs?.length?journey.legs:[journey];
  const access=data.walks.find(w=>w.role==='Walk to board'),board=data.legs[0]?.stops[0];
  if(access&&board){
   const routed=access.status==='routed'&&Number.isFinite(access.seconds),seconds=routed?access.seconds!:estimate(journey.from_stop?.distance_m);
   walk(seconds||0,`Walk to ${board.name}`,board.coordinate,routed?!!access.gaps:true,data.legs[0]?.color,board.name);
  }
  data.legs.forEach((leg,i)=>{
   if(i){
    const transfer=data.walks.find(w=>w.role==='Transfer walk'),stop=leg.stops[0];
    if(transfer){
     const routed=transfer.status==='routed'&&Number.isFinite(transfer.seconds),seconds=routed?transfer.seconds!:estimate(journey.transfer_stop?.to_stop?.distance_m);
     walk(seconds||0,`Change to ${leg.route}`,stop.coordinate,routed?!!transfer.gaps:true,leg.color,stop.name);
    }
   }
   ride(leg.route,leg.stops[0].name,leg.stops.at(-1)!.name,serviceTimestamp(date,legs[i].departure_time),serviceTimestamp(date,legs[i].arrival_time),leg.stops.at(-1)!.coordinate,leg.stops.map(s=>({name:s.name,coordinate:s.coordinate})),leg.color);
  });
  const exit=data.walks.find(w=>w.role==='Walk to destination');
  if(exit){
   const routed=exit.status==='routed'&&Number.isFinite(exit.seconds),seconds=routed?exit.seconds!:estimate(journey.to_stop?.distance_m);
   walk(seconds||0,'Walk to your destination',undefined,routed?!!exit.gaps:true,data.legs.at(-1)?.color);
  }
 }
 return result;
}
export function transferConflict(legs:GuideLeg[]){
 return legs.filter(l=>l.kind==='wait').slice(1).find(l=>l.availableAt!+30000>l.until!)||null;
}
export function walkingAccessReason(data:SelectedMap):string{
 const broken=data.walks.filter(w=>w.status!=='routed'||w.gaps);
 if(!broken.length)return '';
 const roles=[...new Set(broken.map(w=>(w.role||'walk').toLowerCase()))];
 const list=roles.length>1?`${roles.slice(0,-1).join(', ')} and ${roles.at(-1)}`:roles[0];
 return broken.some(w=>w.gaps)
  ?`Walking access is not fully verified: the ${list} has an unverified gap. Refresh or choose another route.`
  :`Walking access is not fully verified: the ${list} could not be routed by the walking service. Wait a minute and refresh, or choose another route.`;
}
export function navigationBlock(journey:Journey,preview:JourneyPreview|null,date:string,now=Date.now(),allowApproximate=false):string{
 if(journey.provider!=='google'){
  if(!preview||preview.journey!==journey||preview.loading)return 'Checking walking paths…';
  if(preview.error||!preview.data)return 'Route details could not be verified. Retry or choose another route.';
  const timing=walkingTiming(journey,preview.data);
  if(timing.conflict)return 'The walking check exceeds this journey’s estimate. Choose another route.';
  if((!timing.complete||preview.data.walks.some(w=>w.gaps))&&!allowApproximate)return walkingAccessReason(preview.data)||'Walking access is not fully verified. Choose another route or compare in the web planner.';
  if(preview.data.schematic)return 'The route shape is approximate, so walking access is not fully verified. Choose another route or compare in the web planner.';
 }
 const legs=guideLegs(journey,preview?.data||null,date);
 if(!legs.some(s=>s.kind==='ride'))return 'This route has no usable guidance steps.';
 let access=0;for(const leg of legs){if(leg.kind==='wait'||leg.kind==='ride')break;access+=leg.seconds;}
 const departure=journey.provider==='google'?journey.googleRoute?.steps.find(s=>s.mode==='TRANSIT')?.departure:serviceTimestamp(date,journey.departure_time);
 const tight=transferConflict(legs);
 if(!Number.isFinite(departure)||departure!<now+access*1000+30000)return 'The boarding time is no longer reachable. Refresh routes for a later departure.';
 if(tight){
  const stop=tight.stop||'the interchange',gap=Math.max(0,Math.round((tight.until!-tight.availableAt!)/60000));
  return gap?`The ${displayTime(tight.until!)} change at ${stop} leaves ${gap} min for the transfer walk. Choose a later trip.`:`The ${displayTime(tight.until!)} change at ${stop} leaves no time for the transfer walk. Choose a later trip.`;
 }
 return '';
}
export type RideProgress={index:number;next?:GuideStop;stopsToExit:number;distanceToNext:number};
export function rideProgress(stops:GuideStop[]|undefined,fix:Coordinate|null|undefined,previous=-1):RideProgress|null{
 if(!stops?.length)return null;
 const last=stops.length-1;
 if(!fix)return previous>=0?{index:previous,next:stops[previous+1],stopsToExit:last-previous,distanceToNext:0}:null;
 let index=0,best=Infinity;
 stops.forEach((stop,i)=>{const metres=distance(stop.coordinate,fix);if(metres<best){best=metres;index=i;}});
 if(best>250&&previous>=0&&previous<=last)index=previous;
 const next=stops[index+1];
 return {index,next,stopsToExit:last-index,distanceToNext:next?distance(next.coordinate,fix):0};
}
export function remainingMinutes(legs:GuideLeg[],index:number,started:number,now:number){
 const current=legs[index],seconds=current?.kind==='wait'&&Number.isFinite(current.until)?Math.max(0,(current.until!-now)/1000):Math.max(0,(current?.seconds||0)-Math.max(0,(now-started)/1000));
 return Math.ceil((seconds+legs.slice(index+1).reduce((n,s)=>n+s.seconds,0))/60);
}
