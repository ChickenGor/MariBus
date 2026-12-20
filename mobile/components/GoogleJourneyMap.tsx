import React, { useRef, useState, useEffect } from 'react';
import { useColorScheme, Pressable, ScrollView, Text as NativeText, View } from 'react-native';
import MapView, { Marker, Polyline, PROVIDER_GOOGLE } from 'react-native-maps';
import { SafeAreaView } from 'react-native-safe-area-context';
import { googleMapStyle } from '../lib/google-map-style';
import { GoogleTimetableMap } from './GoogleTimetableMap';
import type { JourneyMapProps } from '../lib/selected-map';
import { displayTime, googleRouteParts } from '../lib/journeys';
function Text(props:React.ComponentProps<typeof NativeText>){const dark=useColorScheme()==='dark';return <NativeText {...props} style={[{fontFamily:'JetBrainsMono',color:dark?'#F4F7F1':'#182018'},props.style]}/>;}
export function GoogleJourneyMap(props:JourneyMapProps){return props.journey.provider==='google'?<GoogleRouteMap {...props}/>:<GoogleTimetableMap {...props}/>;}
export function GoogleRouteMap({journey,onClose}:JourneyMapProps){
 const dark=useColorScheme()==='dark';
 const map=useRef<MapView>(null),ready=useRef(false),[failed,setFailed]=useState(false);
 useEffect(()=>{const timer=setTimeout(()=>{if(!ready.current)setFailed(true);},20000);return()=>clearTimeout(timer);},[]);
 const steps=journey.googleRoute?.steps||[],points=steps.flatMap(s=>s.points);
 const fit=()=>{if(points.length)map.current?.fitToCoordinates(points,{edgePadding:{top:55,right:50,bottom:55,left:50},animated:false});};
 return <SafeAreaView style={{flex:1,backgroundColor:dark?'#171D17':'#fff'}}>
  <View style={{padding:16,flexDirection:'row',justifyContent:'space-between'}}><Pressable accessibilityRole="button" onPress={onClose}><Text>‹ Routes</Text></Pressable><Text>Google Maps journey</Text><Pressable accessibilityRole="button" onPress={fit}><Text>Overview</Text></Pressable></View>
  {failed||!points.length?<View style={{flex:1,padding:24}}><Text>The Google map could not load. Check your connection and reopen this journey.</Text></View>:<MapView ref={map} provider={PROVIDER_GOOGLE} style={{flex:1}} onMapReady={fit} onMapLoaded={()=>{ready.current=true;fit();}} initialRegion={{...points[0],latitudeDelta:.06,longitudeDelta:.06}} customMapStyle={googleMapStyle(dark)}>
   <Marker coordinate={points[0]} title="Start" pinColor="#2563EB"/><Marker coordinate={points[points.length-1]} title="Destination" pinColor="#BE2185"/>
   {steps.map((s,i)=><React.Fragment key={i}><Polyline coordinates={s.points} strokeColor="#ffffff" strokeWidth={10}/><Polyline coordinates={s.points} strokeColor={s.mode==='WALK'?'#52677F':s.color} strokeWidth={6} lineDashPattern={s.mode==='WALK'?[8,6]:undefined}/>{s.mode==='TRANSIT'&&s.from&&<Marker coordinate={s.from} title={`Board ${s.name}: ${s.fromName}`} pinColor={s.color} description={s.headsign?`Towards ${s.headsign}`:undefined}/>} {s.mode==='TRANSIT'&&s.to&&<Marker coordinate={s.to} title={`Get off: ${s.toName}`} pinColor={s.color}/>}</React.Fragment>)}
  </MapView>}
  <ScrollView style={{maxHeight:'38%'}} contentContainerStyle={{padding:18,gap:14}}><Text style={{fontSize:25,fontWeight:'700'}}>{journey.total_minutes} min · arrive ≈ {displayTime(journey.destinationTime)}</Text><Text>Google Transit estimates · {journey.walk_minutes} min walking · {journey.transfers} transfers</Text>
   {googleRouteParts(steps).map((s,i)=><View key={i}>{s.mode==='walk'?<Text>Walk {Math.ceil(s.seconds/60)} min · {Math.round(s.metres)} m</Text>:<><Text style={{fontWeight:'700'}}>{s.name} · towards {s.headsign||s.toName}</Text><Text>Board {s.fromName} · {displayTime(s.departure!)}</Text><Text>Get off at {s.toName} · {displayTime(s.arrival!)}</Text></>}</View>)}
  </ScrollView>
 </SafeAreaView>;
}
