import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Linking, Pressable, Text, useColorScheme, View } from 'react-native';
import MapView, { Marker, Polyline, PROVIDER_GOOGLE } from 'react-native-maps';
import type { Journey, Place } from '../lib/journeys';
import type { JourneyPreview } from '../lib/journey-flow';
import { loadSelectedMap, type SelectedMap } from '../lib/selected-map';
import { googleMapStyle } from '../lib/google-map-style';
import rail from '../assets/home-rail.json';
import commuterRail from '../assets/home-commuter-rail.json';

const railLines=[
 ...rail.map(line=>({...line,width:4,paths:[line.points]})),
 ...commuterRail,
].map(line=>({...line,coordinates:line.paths.map(path=>path.map(([latitude,longitude])=>({latitude,longitude})))}));
const stations=[...new Map(railLines.flatMap(line=>line.stations.map(([name,latitude,longitude])=>{
 const point={latitude:Number(latitude),longitude:Number(longitude)};
 return [`${name}:${point.latitude.toFixed(4)}:${point.longitude.toFixed(4)}`,{title:String(name),point,color:line.color,line:line.name}] as const;
}))).values()];
const PUCHONG={latitude:3.0305,longitude:101.616,latitudeDelta:.049,longitudeDelta:.037};
export type JourneyCanvasProps={journey:Journey|null;from:Place|null;to:Place|null;bottom:number;active:boolean;fix?:{latitude:number;longitude:number}|null;onPreview:(p:JourneyPreview)=>void;home?:boolean;darkMode?:boolean;onLocate?:()=>void;recenter?:number;locating?:boolean};
export function JourneyCanvas({journey,from,to,bottom,active,fix,onPreview,home=false,darkMode,onLocate,recenter=0,locating=false}:JourneyCanvasProps){
 const system=useColorScheme(),dark=darkMode??system==='dark',map=useRef<MapView>(null);
 const centered=useRef(0);
 const [region,setRegion]=useState(PUCHONG);
 const visibleStations=useMemo(()=>region.latitudeDelta>.14?[]:stations.filter(({point})=>Math.abs(point.latitude-region.latitude)<region.latitudeDelta*.6&&Math.abs(point.longitude-region.longitude)<region.longitudeDelta*.6).slice(0,32),[region]);
 const owner=useRef<Journey|null>(null);
 const [data,setData]=useState<SelectedMap|null>(null),[ready,setReady]=useState(false),[failed,setFailed]=useState(false),[attempt,setAttempt]=useState(0),[mapHeight,setMapHeight]=useState(0);
 useEffect(()=>{
  if(!active)return;
  owner.current=null;setData(null);
  if(!journey||!from||!to)return;
  let current=true;const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),25000);
  const publish=(value:SelectedMap|null,loading:boolean,error='')=>{if(current){owner.current=journey;setData(value);onPreview({journey,data:value,loading,error});}};
  if(journey.provider==='google'){publish(null,false);clearTimeout(timer);return()=>{current=false;controller.abort();};}
  publish(null,true);
  let latest:SelectedMap|null=null;
  void loadSelectedMap(journey,from,to,controller.signal,process.env.EXPO_PUBLIC_API_URL,value=>{latest=value;publish(value,true);}).then(value=>publish(value,false)).catch(error=>{publish(latest,false,controller.signal.aborted?'Route details timed out.':error instanceof Error?error.message:'Route details unavailable.');}).finally(()=>clearTimeout(timer));
  return()=>{current=false;clearTimeout(timer);controller.abort();};
 },[journey,from,to,active,attempt,onPreview]);
 useEffect(()=>{if(ready||failed)return;const t=setTimeout(()=>setFailed(true),20000);return()=>clearTimeout(t);},[ready,failed,attempt]);
 const visibleData=owner.current===journey?data:null;
 const lines=useMemo(()=>journey?.provider==='google'?(journey.googleRoute?.steps||[]).map(s=>({points:s.points,color:s.mode==='WALK'?'#52677F':s.color,walk:s.mode==='WALK'})):(visibleData?.collection.features||[]).flatMap(f=>f.geometry.type==='LineString'?[{points:f.geometry.coordinates.map(([longitude,latitude])=>({longitude,latitude})),color:String(f.properties?.color||'#52677F'),walk:f.properties?.kind!=='ride'||!!f.properties?.schematic}]:[]),[journey,visibleData]);
 const points=useMemo(()=>lines.length?lines.flatMap(l=>l.points):[from,to].flatMap(p=>p?[{latitude:p.lat,longitude:p.lng}]:[]),[lines,from,to]);
 const overview=useCallback(()=>{if(!home&&ready&&points.length&&mapHeight-bottom>150)map.current?.fitToCoordinates(points,{edgePadding:{top:85,left:35,right:35,bottom:30},animated:true});},[home,ready,points,bottom,mapHeight]);
 useEffect(()=>{overview();},[overview]);
 useEffect(()=>{
  if(!home||!ready||!fix||!recenter||centered.current===recenter)return;
  centered.current=recenter;
  map.current?.animateCamera({center:fix,zoom:14});
 },[home,ready,fix,recenter]);
 const stops=journey?.provider==='google'?(journey.googleRoute?.steps||[]).filter(s=>s.mode==='TRANSIT').flatMap((s,i)=>[...(s.from?[{id:`board-${i}`,point:s.from,title:`Board ${s.name}: ${s.fromName}`,color:s.color}]:[]),...(s.to?[{id:`alight-${i}`,point:s.to,title:`Get off: ${s.toName}`,color:s.color}]:[])]):(visibleData?.legs||[]).flatMap((leg,i)=>leg.stops.map(s=>({id:`${i}:${s.id}`,point:{latitude:s.coordinate[1],longitude:s.coordinate[0]},title:s.name,color:leg.color})));
 return <View style={{position:'absolute',top:0,bottom:0,left:0,right:0}}>
  <MapView key={attempt} ref={map} provider={PROVIDER_GOOGLE} style={{flex:1}} onLayout={event=>setMapHeight(event.nativeEvent.layout.height)} customMapStyle={googleMapStyle(dark)} mapPadding={{top:0,right:0,left:0,bottom:Math.round(bottom)}} initialRegion={home?PUCHONG:{...PUCHONG,latitude:from?.lat??PUCHONG.latitude,longitude:from?.lng??PUCHONG.longitude}} onRegionChangeComplete={home?setRegion:undefined} onMapReady={()=>{setReady(true);setFailed(false);}} onMapLoaded={()=>{setReady(true);setFailed(false);}}>
   {home&&railLines.flatMap((line,order)=>line.coordinates.map((coordinates,index)=><Polyline key={`${line.id}:${index}`} coordinates={coordinates} strokeColor={dark&&line.id==='PH'?'#ed8b9a':line.color} strokeWidth={line.width} zIndex={order+1} lineCap="round" lineJoin="round"/>))}
   {home&&visibleStations.map(station=><Marker key={`${station.title}:${station.point.latitude}:${station.point.longitude}`} coordinate={station.point} anchor={{x:.5,y:.5}} title={station.title} description={station.line} tracksViewChanges={false}><View style={{width:11,height:11,borderRadius:6,borderWidth:2,borderColor:station.color,backgroundColor:dark?'#202620':'#fff'}}/></Marker>)}
   {lines.map((line,i)=><Polyline key={`line-${i}`} coordinates={line.points} strokeColor={line.color} strokeWidth={line.walk?4:7} lineCap="round" lineJoin="round" lineDashPattern={line.walk?[7,5]:undefined}/>)}
   {stops.map(stop=><Marker key={stop.id} coordinate={stop.point} title={stop.title}><View style={{width:12,height:12,borderRadius:8,borderWidth:3,borderColor:stop.color,backgroundColor:'#fff'}}/></Marker>)}
   {!home&&from&&<Marker coordinate={{latitude:from.lat,longitude:from.lng}} title={`Start: ${from.name}`} pinColor="#2563EB"/>}
   {!home&&to&&<Marker coordinate={{latitude:to.lat,longitude:to.lng}} title={`Destination: ${to.name}`} pinColor="#BE2185"/>}
   {fix&&<Marker coordinate={fix} anchor={{x:.5,y:.5}} title="Your current position"><View style={{width:34,height:34,borderRadius:17,backgroundColor:'#327CE844',alignItems:'center',justifyContent:'center'}}><View style={{width:16,height:16,borderRadius:8,backgroundColor:'#2563EB',borderColor:'#fff',borderWidth:2}}/></View></Marker>}
  </MapView>
  {home&&<Pressable accessibilityRole="link" accessibilityLabel="OpenStreetMap rail data attribution" onPress={()=>{void Linking.openURL('https://www.openstreetmap.org/copyright').catch(()=>{});}} style={{position:'absolute',right:12,top:12,minHeight:44,justifyContent:'center',paddingHorizontal:8}}>
   <Text style={{fontSize:11,color:dark?'#F3F6ED':'#172018',backgroundColor:dark?'#202620':'#fff',borderRadius:6,padding:4}}>Rail © OpenStreetMap contributors</Text>
  </Pressable>}
  {!failed&&mapHeight-bottom>240&&visibleData?.walks.some(w=>w.status==='routed')&&<View style={{position:'absolute',top:105,left:12,maxWidth:250,padding:5,borderRadius:6,backgroundColor:dark?'#202620':'#fff',gap:3}}><Pressable accessibilityRole="link" onPress={()=>{void Linking.openURL('https://www.openstreetmap.org/copyright').catch(()=>{});}}><Text style={{fontSize:11,color:dark?'#fff':'#172017'}}>Walking © OpenStreetMap contributors</Text></Pressable>{visibleData.walks.some(w=>w.provider==='openrouteservice')&&<Pressable accessibilityRole="link" onPress={()=>{void Linking.openURL('https://openrouteservice.org/').catch(()=>{});}}><Text style={{fontSize:11,color:dark?'#fff':'#172017'}}>© openrouteservice by HeiGIT</Text></Pressable>}</View>}
  <Pressable accessibilityRole="button" accessibilityLabel={home?'Recenter on current location':'Overview'} accessibilityState={{busy:locating}} disabled={home&&locating} onPress={home?onLocate:overview} style={{position:'absolute',right:16,bottom:bottom+16,minWidth:44,minHeight:44,borderRadius:22,alignItems:'center',justifyContent:'center',backgroundColor:dark?'#202620':'#fff'}}><Text style={{fontSize:23,color:dark?'#fff':'#172017'}}>{home&&locating?'…':'◎'}</Text></Pressable>
  {failed&&<View style={{position:'absolute',top:115,left:16,right:16,padding:12,borderRadius:12,backgroundColor:dark?'#202620':'#fff'}}><Text style={{color:dark?'#fff':'#172017',fontFamily:'JetBrainsMono'}}>Map could not load. Route information is still available.</Text><Pressable accessibilityRole="button" onPress={()=>{setFailed(false);setReady(false);setAttempt(n=>n+1);map.current?.animateToRegion({latitude:from?.lat||3.04,longitude:from?.lng||101.615,latitudeDelta:.07,longitudeDelta:.07});}}><Text style={{paddingVertical:12,color:dark?'#fff':'#172017'}}>Retry</Text></Pressable></View>}
 </View>;
}
