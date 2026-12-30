import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Linking, Pressable, ScrollView, Text, useColorScheme, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { Crosshair } from './Crosshair';
import { smoothSelectedPath } from '../lib/map-display';
import MapView, { Marker, Polyline, PROVIDER_GOOGLE } from 'react-native-maps';
import type { Journey, Place } from '../lib/journeys';
import type { JourneyPreview } from '../lib/journey-flow';
import { loadSelectedMap, type SelectedMap } from '../lib/selected-map';
import { googleMapStyle } from '../lib/google-map-style';
import rail from '../assets/home-rail.json';
import commuterRail from '../assets/home-commuter-rail.json';

const HOME_RAIL_WIDTH=3;
const railLines=[
 ...rail.map(line=>({...line,width:HOME_RAIL_WIDTH,paths:[line.points]})),
 ...commuterRail.map(line=>({...line,width:HOME_RAIL_WIDTH})),
].map(line=>({...line,coordinates:line.paths.map(path=>path.map(([latitude,longitude])=>({latitude,longitude})))}));
const stations=[...new Map(railLines.flatMap(line=>line.stations.map(([name,latitude,longitude])=>{
 const point={latitude:Number(latitude),longitude:Number(longitude)};
 return [`${name}:${point.latitude.toFixed(4)}:${point.longitude.toFixed(4)}`,{title:String(name),point,color:line.color,line:line.name}] as const;
}))).values()];
const PUCHONG={latitude:3.0305,longitude:101.616,latitudeDelta:.049,longitudeDelta:.037};
const RAIL_LINE_NAMES:Record<string,string>={KJL:'Kelana Jaya',AGL:'Ampang',SPL:'Sri Petaling',PYL:'Putrajaya',KGL:'Kajang',MRL:'Monorail',SAL:'Shah Alam',BRT:'BRT Sunway'};
function homeRailColor(color:string,dark:boolean){
  if(!dark)return color;
  const match=/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(color||'');
  if(!match)return color;
  const mix=(hex:string)=>Math.round(parseInt(hex,16)+(255-parseInt(hex,16))*.28).toString(16).padStart(2,'0');
  return `#${mix(match[1])}${mix(match[2])}${mix(match[3])}`;
}
export type JourneyCanvasProps={journey:Journey|null;from:Place|null;to:Place|null;bottom:number;active:boolean;fix?:{latitude:number;longitude:number}|null;onPreview:(p:JourneyPreview)=>void;home?:boolean;darkMode?:boolean;onLocate?:()=>void;recenter?:number;locating?:boolean;creditsTop?:number;navigation?:boolean;navigationZoom?:number};
export function JourneyCanvas({journey,from,to,bottom,active,fix,onPreview,home=false,darkMode,onLocate,recenter=0,locating=false,creditsTop=12,navigation=false,navigationZoom=16.5}:JourneyCanvasProps){
 const system=useColorScheme(),dark=darkMode??system==='dark',map=useRef<MapView>(null);
 const centered=useRef(0),lastFollow=useRef<{latitude:number;longitude:number;at:number}|null>(null);
 const [following,setFollowing]=useState(true);
 const [creditsOpen,setCreditsOpen]=useState(false),[legendOpen,setLegendOpen]=useState(false);
 useEffect(()=>{setCreditsOpen(false);setLegendOpen(false);},[home,journey]);
 const [region,setRegion]=useState(PUCHONG);
 const visibleStations=useMemo(()=>region.latitudeDelta>.03?[]:stations.filter(({point})=>Math.abs(point.latitude-region.latitude)<region.latitudeDelta*.6&&Math.abs(point.longitude-region.longitude)<region.longitudeDelta*.6).slice(0,24),[region]);
 const owner=useRef<Journey|null>(null);
 const [data,setData]=useState<SelectedMap|null>(null),[ready,setReady]=useState(false),[failed,setFailed]=useState(false),[attempt,setAttempt]=useState(0),[mapHeight,setMapHeight]=useState(0);
 useEffect(()=>{
  if(!active)return;
  owner.current=null;setData(null);
  if(home||!journey||!from||!to)return;
  let current=true;const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),25000);
  const publish=(value:SelectedMap|null,loading:boolean,error='')=>{if(current){owner.current=journey;setData(value);onPreview({journey,data:value,loading,error});}};
  if(journey.provider==='google'){publish(null,false);clearTimeout(timer);return()=>{current=false;controller.abort();};}
  publish(null,true);
  let latest:SelectedMap|null=null;
  void loadSelectedMap(journey,from,to,controller.signal,process.env.EXPO_PUBLIC_API_URL,value=>{latest=value;publish(value,true);}).then(value=>publish(value,false)).catch(error=>{publish(latest,false,controller.signal.aborted?'Route details timed out.':error instanceof Error?error.message:'Route details unavailable.');}).finally(()=>clearTimeout(timer));
  return()=>{current=false;clearTimeout(timer);controller.abort();};
 },[home,journey,from,to,active,attempt,onPreview]);
 useEffect(()=>{if(ready||failed)return;const t=setTimeout(()=>setFailed(true),20000);return()=>clearTimeout(t);},[ready,failed,attempt]);
 const visibleData=!home&&journey&&owner.current===journey?data:null;
 const rawLines=useMemo(()=>home?[]:journey?.provider==='google'?(journey.googleRoute?.steps||[]).map(s=>({points:s.points,color:s.mode==='WALK'?'#52677F':s.color,walk:s.mode==='WALK'})):(visibleData?.collection.features||[]).flatMap(f=>f.geometry.type==='LineString'?[{points:f.geometry.coordinates.map(([longitude,latitude])=>({longitude,latitude})),color:String(f.properties?.color||'#52677F'),walk:f.properties?.kind!=='ride'||!!f.properties?.schematic}]:[]),[home,journey,visibleData]);
 const lines=useMemo(()=>rawLines.map(line=>line.walk?line:{...line,points:smoothSelectedPath(line.points)}),[rawLines]);
 const routedWalk=visibleData?.walks.some(w=>w.status==='routed');
 const ors=routedWalk&&visibleData?.walks.some(w=>w.status==='routed'&&w.provider==='openrouteservice');
 const points=useMemo(()=>lines.length?lines.flatMap(l=>l.points):[from,to].flatMap(p=>p?[{latitude:p.lat,longitude:p.lng}]:[]),[lines,from,to]);
 const overview=useCallback(()=>{if(!home&&ready&&points.length&&mapHeight-bottom>150)map.current?.fitToCoordinates(points,{edgePadding:{top:85,left:35,right:35,bottom:30},animated:true});},[home,ready,points,bottom,mapHeight]);
 useEffect(()=>{overview();},[overview]);
 useEffect(()=>{if(navigation){lastFollow.current=null;setFollowing(true);}},[navigation]);
 useEffect(()=>{
  if(!navigation||!following||!fix)return;
  const last=lastFollow.current,moved=last?Math.hypot((fix.latitude-last.latitude)*111320,(fix.longitude-last.longitude)*111320):Infinity;
  if(moved<12&&last&&Date.now()-last.at<8000)return;
  lastFollow.current={latitude:fix.latitude,longitude:fix.longitude,at:Date.now()};
  map.current?.animateCamera({center:fix,zoom:navigationZoom},{duration:600});
 },[navigation,following,fix,navigationZoom]);
 useEffect(()=>{
  if(!home||!ready||!fix||!recenter||centered.current===recenter)return;
  centered.current=recenter;
  map.current?.animateCamera({center:fix,zoom:14});
 },[home,ready,fix,recenter]);
 const stops=home?[]:journey?.provider==='google'?(journey.googleRoute?.steps||[]).filter(s=>s.mode==='TRANSIT').flatMap((s,i)=>[...(s.from?[{id:`board-${i}`,point:s.from,title:`Board ${s.name}: ${s.fromName}`,color:s.color}]:[]),...(s.to?[{id:`alight-${i}`,point:s.to,title:`Get off: ${s.toName}`,color:s.color}]:[])]):(visibleData?.legs||[]).flatMap((leg,i)=>leg.stops.map(s=>({id:`${i}:${s.id}`,point:{latitude:s.coordinate[1],longitude:s.coordinate[0]},title:s.name,color:leg.color})));
 return <View style={{position:'absolute',top:0,bottom:0,left:0,right:0}}>
  <MapView key={attempt} ref={map} provider={PROVIDER_GOOGLE} style={{flex:1}} onLayout={event=>setMapHeight(event.nativeEvent.layout.height)} customMapStyle={googleMapStyle(dark)} mapPadding={{top:0,right:0,left:0,bottom:Math.round(bottom)}} initialRegion={home?PUCHONG:{...PUCHONG,latitude:from?.lat??PUCHONG.latitude,longitude:from?.lng??PUCHONG.longitude}} onRegionChangeComplete={home?setRegion:undefined} onMapReady={()=>{setReady(true);setFailed(false);}} onMapLoaded={()=>{setReady(true);setFailed(false);}}>
   {home&&railLines.flatMap((line,order)=>line.coordinates.map((coordinates,index)=><Polyline key={`${line.id}:${index}`} coordinates={coordinates} strokeColor={homeRailColor(line.color,dark)} strokeWidth={line.width} zIndex={order+1} lineCap="round" lineJoin="round"/>))}
   {home&&visibleStations.map(station=><Marker key={`${station.title}:${station.point.latitude}:${station.point.longitude}`} coordinate={station.point} anchor={{x:.5,y:.5}} title={station.title} description={station.line} tracksViewChanges={false}><View style={{width:9,height:9,borderRadius:5,borderWidth:1.5,borderColor:dark?'#F3F6ED':'#172018',backgroundColor:dark?'#141814':'#FFFFFF'}}/></Marker>)}
   {lines.map((line,i)=><Polyline key={`line-${i}`} coordinates={line.points} strokeColor={line.color} strokeWidth={line.walk?4:10} zIndex={line.walk?2:1} lineCap="round" lineJoin="round" lineDashPattern={line.walk?[7,5]:undefined}/>)}
   {stops.map(stop=><Marker key={stop.id} coordinate={stop.point} title={stop.title} anchor={{x:.5,y:.5}}><View style={{width:12,height:12,borderRadius:8,borderWidth:3,borderColor:stop.color,backgroundColor:'#fff'}}/></Marker>)}
   {!home&&from&&<Marker coordinate={{latitude:from.lat,longitude:from.lng}} anchor={{x:.5,y:1}} title={`Start: ${from.name}`} zIndex={3}><EndpointMarker origin/></Marker>}
   {!home&&to&&<Marker coordinate={{latitude:to.lat,longitude:to.lng}} anchor={{x:.5,y:1}} title={`Destination: ${to.name}`} zIndex={4}><EndpointMarker/></Marker>}
   {fix&&<Marker coordinate={fix} anchor={{x:.5,y:.5}} title="Your current position"><View style={{width:34,height:34,borderRadius:17,backgroundColor:'#327CE844',alignItems:'center',justifyContent:'center'}}><View style={{width:16,height:16,borderRadius:8,backgroundColor:'#2563EB',borderColor:'#fff',borderWidth:2}}/></View></Marker>}
  </MapView>
  {!failed&&(home||routedWalk)&&<View style={{position:'absolute',right:12,top:creditsTop,alignItems:'flex-end',maxWidth:255}}>
   <View style={{flexDirection:'row',alignItems:'center',gap:6}}>
   <Pressable accessibilityRole="button" accessibilityLabel="Map data credits" accessibilityState={{expanded:creditsOpen}} onPress={()=>setCreditsOpen(value=>!value)} style={{minHeight:44,justifyContent:'center'}}>
    <Text style={{fontSize:11,color:dark?'#F3F6ED':'#172018',backgroundColor:dark?'#202620':'#fff',borderRadius:8,padding:6,fontFamily:'Inter'}}>© OpenStreetMap{ors?' · HeiGIT':''} {creditsOpen?'▴':'▾'}</Text>
   </Pressable>
   {home&&<Pressable accessibilityRole="button" accessibilityLabel="Rail line legend" accessibilityState={{expanded:legendOpen}} onPress={()=>setLegendOpen(value=>!value)} style={{minHeight:44,justifyContent:'center',marginTop:2}}>
     <Text style={{fontSize:11,color:dark?'#F3F6ED':'#172018',backgroundColor:dark?'#202620':'#fff',borderRadius:8,padding:6,fontFamily:'Inter'}}>Lines {legendOpen?'▴':'▾'}</Text>
   </Pressable>}
   </View>
   {home&&legendOpen&&<ScrollView nestedScrollEnabled showsVerticalScrollIndicator={false} style={{width:230,maxHeight:260,marginTop:4,borderRadius:10,backgroundColor:dark?'#202620':'#fff'}} contentContainerStyle={{paddingVertical:5,paddingHorizontal:7}}>
     {railLines.map((line,index)=><View key={`legend-${line.id}:${index}`} style={{flexDirection:'row',alignItems:'center',gap:7,minHeight:21}}>
       <View style={{width:14,height:4,borderRadius:2,flexShrink:0,backgroundColor:homeRailColor(line.color,dark)}}/>
       <Text numberOfLines={1} style={{flexShrink:1,fontSize:10,color:dark?'#F3F6ED':'#172018',fontFamily:'Inter'}}>{RAIL_LINE_NAMES[line.name]?`${line.name} · ${RAIL_LINE_NAMES[line.name]}`:`${line.id} · ${line.name}`}</Text>
     </View>)}
   </ScrollView>}
   {creditsOpen&&<View style={{backgroundColor:dark?'#202620':'#fff',borderRadius:8,paddingHorizontal:10}}>
    <Pressable accessibilityRole="link" onPress={()=>{void Linking.openURL('https://www.openstreetmap.org/copyright').catch(()=>{});}} style={{minHeight:44,justifyContent:'center'}}><Text style={{fontSize:11,color:dark?'#fff':'#172017'}}>{home?'Rail':'Walking'} © OpenStreetMap contributors</Text></Pressable>
    {ors&&<Pressable accessibilityRole="link" onPress={()=>{void Linking.openURL('https://openrouteservice.org/').catch(()=>{});}} style={{minHeight:44,justifyContent:'center'}}><Text style={{fontSize:11,color:dark?'#fff':'#172017'}}>© openrouteservice by HeiGIT</Text></Pressable>}
   </View>}
  </View>}
  <Pressable accessibilityRole="button" accessibilityLabel={home?'Recenter on current location':navigation?(following?'Show route overview':'Follow my location'):'Overview'} accessibilityState={{busy:locating}} disabled={home&&locating} onPress={home?onLocate:navigation?(following?()=>{setFollowing(false);overview();}:()=>{lastFollow.current=null;setFollowing(true);}):overview} style={{position:'absolute',right:16,bottom:bottom+16,minWidth:44,minHeight:44,borderRadius:22,alignItems:'center',justifyContent:'center',backgroundColor:dark?'#202620':'#fff'}}>
   {home&&!locating?<Crosshair color={dark?'#fff':'#172017'}/>:<Text style={{fontSize:23,color:dark?'#fff':'#172017'}}>{home?'…':'◎'}</Text>}
  </Pressable>
  {failed&&<View style={{position:'absolute',top:115,left:16,right:16,padding:12,borderRadius:12,backgroundColor:dark?'#202620':'#fff'}}><Text style={{color:dark?'#fff':'#172017',fontFamily:'Inter'}}>Map could not load. Route information is still available.</Text><Pressable accessibilityRole="button" onPress={()=>{setFailed(false);setReady(false);setAttempt(n=>n+1);map.current?.animateToRegion({latitude:from?.lat||3.04,longitude:from?.lng||101.615,latitudeDelta:.07,longitudeDelta:.07});}}><Text style={{paddingVertical:12,color:dark?'#fff':'#172017'}}>Retry</Text></Pressable></View>}
 </View>;
}
function EndpointMarker({origin=false}:{origin?:boolean}){
 return <Svg width={32} height={39} viewBox="0 0 32 39">
  <Path d="M16 38C13 34 2 24 2 16a14 14 0 1 1 28 0c0 8-11 18-14 22Z" fill={origin?'#226B50':'#AC3B44'} stroke="#FFFFFF" strokeWidth={2}/>
  {origin?<Circle cx={16} cy={16} r={5} fill="none" stroke="#FFFFFF" strokeWidth={2.5}/>:<Path d="M13 18v-6m0 0h7l-2 2 2 2h-7m0 2v3" fill="none" stroke="#FFFFFF" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"/>}
 </Svg>;
}
