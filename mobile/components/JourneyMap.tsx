import { Camera, GeoJSONSource, Layer, Map, type CameraRef } from '@maplibre/maplibre-react-native';
import { useFonts } from 'expo-font';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, StyleSheet, Text, useColorScheme, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { displayTime, journeyTimingLabel, routeInk, vehicleMode } from '../lib/journeys';
import { PlaceIcon } from './PlaceRowContent';
import { mapStyle } from '../lib/map-trial';
import { walkingTiming, loadSelectedMap, type JourneyMapProps, type SelectedMap } from '../lib/selected-map';

export function JourneyMap({ journey, from, to, onClose }: JourneyMapProps) {
  const dark=useColorScheme()==='dark';
  const [fonts]=useFonts({JetBrainsMono:require('../assets/JetBrainsMono.ttf'),Inter:require('../assets/Inter-Regular.ttf'),InterMedium:require('../assets/Inter-Medium.ttf'),InterSemiBold:require('../assets/Inter-SemiBold.ttf')});
  const surface={backgroundColor:dark?'#171D17':'#FFFFFF'};
  const text={color:dark?'#F4F7F1':'#172017',fontFamily:fonts?'Inter':undefined};
  const [data,setData]=useState<SelectedMap|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState('');
  const [attempt,setAttempt]=useState(0),[mapKey,setMapKey]=useState(0),[ready,setReady]=useState(false),[mapError,setMapError]=useState(false);
  const camera=useRef<CameraRef>(null);
  useEffect(()=>{
    let current=true;const controller=new AbortController();
    setLoading(true);setError('');setData(null);
    const timeout=setTimeout(()=>controller.abort(),25000);
    void loadSelectedMap(journey,from,to,controller.signal,process.env.EXPO_PUBLIC_API_URL,value=>{if(current)setData(value);}).then(value=>{if(current)setData(value);}).catch(reason=>{
      if(current)setError(controller.signal.aborted?'Route details timed out. Please retry.':reason instanceof Error?reason.message:'Could not load this journey.');
      if(current)setData(prior=>prior?{...prior,walks:prior.walks.map(w=>w.status==='loading'?{...w,status:'unavailable'}:w)}:prior);
      controller.abort();
    }).finally(()=>{clearTimeout(timeout);if(current)setLoading(false);});
    return()=>{current=false;clearTimeout(timeout);controller.abort();};
  },[journey,from,to,attempt]);
  useEffect(()=>{
    if(ready||mapError)return;
    const timer=setTimeout(()=>setMapError(true),20000);return()=>clearTimeout(timer);
  },[ready,mapError,mapKey]);
  const overview=useCallback(()=>{
    if(!data||!ready)return;
    const [sw,ne]=data.bounds;
    camera.current?.fitBounds([sw[0],sw[1],ne[0],ne[1]],{padding:{top:45,right:45,bottom:45,left:45},duration:400});
  },[data,ready]);
  useEffect(()=>{overview();},[overview]);
  const timing=walkingTiming(journey,data);
  function action(label:string,onPress:()=>void,disabled=false){return <Pressable accessibilityRole="button" accessibilityState={{disabled}} disabled={disabled} onPress={onPress} style={[styles.button,{borderColor:dark?'#667066':'#B5C1B5',opacity:disabled?.5:1}]}><Text style={[text,styles.small]}>{label}</Text></Pressable>;}
  return <SafeAreaView style={[styles.screen,surface]}>
    <View style={styles.header}>{action('‹ Routes',onClose)}<Text numberOfLines={1} style={[text,styles.title,{flex:1,textAlign:'center'}]}>Your journey</Text>{action('Overview',overview,!data||!ready)}</View>
    <View style={styles.map}>
      <Map key={mapKey} attribution compass mapStyle={mapStyle(process.env.EXPO_PUBLIC_MAP_STYLE_URL)}
        onDidFinishLoadingStyle={()=>{setReady(true);setMapError(false);}}
        onDidFailLoadingMap={()=>{setReady(false);setMapError(true);}}>
        <Camera ref={camera} initialViewState={{center:[from.lng,from.lat],zoom:13}} />
        {data&&<GeoJSONSource id="selected-journey" data={data.collection}>
          <Layer id="journey-ride-halo" type="line" filter={['==',['get','kind'],'ride']} layout={{'line-cap':'round','line-join':'round'}} paint={{'line-color':'#FFFFFF','line-width':10}} />
          <Layer id="journey-ride-line" type="line" filter={['all',['==',['get','kind'],'ride'],['!=',['get','schematic'],true]]} layout={{'line-cap':'round','line-join':'round'}} paint={{'line-color':['get','color'],'line-width':7}} />
          <Layer id="journey-schematic-line" type="line" filter={['all',['==',['get','kind'],'ride'],['==',['get','schematic'],true]]} paint={{'line-color':['get','color'],'line-width':5,'line-dasharray':[2,2]}} />
          <Layer id="journey-connection" type="line" filter={['==',['get','kind'],'connection']} paint={{'line-color':'#6B7280','line-width':3,'line-dasharray':[1,2]}} />
          <Layer id="journey-walking-line" type="line" filter={['==',['get','kind'],'walk']} layout={{'line-cap':'round','line-join':'round'}} paint={{'line-color':['get','color'],'line-width':4,'line-dasharray':[2,1]}} />
          <Layer id="journey-stations" type="circle" filter={['==',['get','kind'],'station']} paint={{'circle-radius':['case',['==',['get','role'],'stop'],4,7],'circle-color':'#FFFFFF','circle-stroke-color':['get','color'],'circle-stroke-width':3}} />
          <Layer id="journey-station-labels" type="symbol" filter={['==',['get','role'],'stop']} minzoom={12} layout={{'text-field':['get','label'],'text-font':['Noto Sans Regular'],'text-size':11,'text-offset':[1,0],'text-anchor':'left','text-max-width':14}} paint={{'text-color':'#172017','text-halo-color':'#FFFFFF','text-halo-width':2}} />
          <Layer id="journey-boarding-labels" type="symbol" filter={['all',['==',['get','kind'],'station'],['!=',['get','role'],'stop']]} layout={{'text-field':['get','label'],'text-font':['Noto Sans Regular'],'text-size':12,'text-offset':[1,0],'text-anchor':'left','text-max-width':17}} paint={{'text-color':'#172017','text-halo-color':'#FFFFFF','text-halo-width':2}} />
        </GeoJSONSource>}
      </Map>
      {(!ready||mapError)&&<View style={[styles.notice,surface]}><Text style={[text,styles.small]}>{mapError?'Map could not load. Check your connection.':'Loading map…'}</Text>{mapError&&action('Retry map',()=>{setReady(false);setMapError(false);setMapKey(k=>k+1);})}</View>}
    </View>
    <ScrollView style={styles.card} contentContainerStyle={styles.cardContent}>
      {timing.conflict?<View accessibilityLiveRegion="polite" style={{gap:6}}><Text style={[text,styles.title]}>Journey time needs review</Text><Text style={[text,styles.small]}>Checked walking alone takes {timing.complete?'':'at least '}{timing.minutes} min, exceeding the planner's {journey.walk_minutes} min walking estimate. The previous arrival time is unreliable. Return to routes and compare another option.</Text>{action('Compare routes',onClose)}</View>:<><View style={styles.row}><Text style={[text,styles.title]}>≈ {Math.ceil(journey.total_minutes)} min</Text><Text style={[text,styles.small]}>Arrive ≈ {displayTime(journey.destinationTime)}</Text></View><Text style={[text,styles.small]}>{journeyTimingLabel(journey)} · {journey.walk_minutes} min approximate walking · {journey.transfers} transfers</Text></>}
      {loading&&<View style={styles.row}><ActivityIndicator color={text.color}/><Text style={[text,styles.small]}>Loading your route…</Text></View>}
      {!!error&&<><Text accessibilityLiveRegion="polite" style={[text,styles.small]}>{error}</Text>{action('Retry route',()=>setAttempt(n=>n+1))}</>}
      {!!data?.schematic&&<Text style={[text,styles.small]}>Transit line is schematic where route geometry is unavailable.</Text>}
      {data?.legs.map((leg,index)=><View key={index} style={{gap:4}}>
        <View style={styles.row}><View style={[styles.badge,{backgroundColor:leg.color}]}><PlaceIcon icon={vehicleMode(leg.route,journey.agency)} color={routeInk(leg.color)} size={14}/><Text style={[styles.small,{fontFamily:text.fontFamily,color:routeInk(leg.color)}]}>{leg.route}</Text></View><Text style={[text,styles.small]}>{leg.stops.length-1} {leg.stops.length===2?'stop':'stops'}</Text></View>
        <Text style={[text,styles.small]}>Towards {leg.terminus}</Text>
        <Text style={[text,styles.small]}>{index?'Change at':'Board'} {leg.stops[0].name}</Text>
        <Text style={[text,styles.small]}>{index===data.legs.length-1?'Get off at':'Transfer at'} {leg.stops.at(-1)!.name}</Text>
      </View>)}
      {data?.walks?.map(walk=><View key={walk.role} style={{gap:4}}><Text style={[text,styles.small]}>{walk.role}: {walk.status==='loading'?'checking pedestrian paths…':walk.status==='unavailable'?'pedestrian route unavailable · grey link is approximate':`${Math.ceil(walk.seconds!/60)} min · ${Math.round(walk.metres!)} m · OSM${walk.community?' + saved paths':''}`}</Text>{walk.community&&<Text style={[text,styles.small]}>Amber: published community paths · not field-verified. Snapshot {walk.snapshot}.</Text>}{walk.gaps&&<Text style={[text,styles.small]}>Grey endpoint gaps need an access check.</Text>}</View>)}
      {!!data?.connections&&<Text style={[text,styles.small]}>Planner times above still use approximate walks. Walking previews do not confirm boarding feasibility or step-free access.</Text>}
      <Text style={[text,styles.small]}>Route preview · navigation has not started</Text>
      {data?.walks?.some(w=>w.provider==='openrouteservice')&&<Pressable accessibilityRole="link" onPress={()=>{void Linking.openURL('https://openrouteservice.org/').catch(()=>{});}}><Text style={[text,styles.credit]}>© openrouteservice by HeiGIT · walking routes</Text></Pressable>}
      <View style={styles.row}><Pressable accessibilityRole="link" onPress={()=>{void Linking.openURL('https://www.openstreetmap.org/copyright').catch(()=>{});}}><Text style={[text,styles.credit]}>© OpenStreetMap contributors</Text></Pressable><Pressable accessibilityRole="link" onPress={()=>{void Linking.openURL('https://openfreemap.org/').catch(()=>{});}}><Text style={[text,styles.credit]}>OpenFreeMap</Text></Pressable></View>
    </ScrollView>
  </SafeAreaView>;
}
const styles=StyleSheet.create({screen:{flex:1},header:{paddingHorizontal:12,paddingVertical:6,flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8},title:{fontSize:16,fontWeight:'700'},small:{fontSize:12,lineHeight:19},button:{minHeight:48,paddingHorizontal:12,paddingVertical:10,borderWidth:1,borderRadius:12,justifyContent:'center'},map:{flex:1,minHeight:180},notice:{position:'absolute',top:12,left:12,right:12,borderRadius:12,padding:12,gap:6},card:{maxHeight:'38%',flexGrow:0},cardContent:{padding:16,gap:10},row:{flexDirection:'row',flexWrap:'wrap',alignItems:'center',justifyContent:'space-between',gap:8},badge:{flexDirection:'row',alignItems:'center',gap:4,paddingVertical:6,paddingHorizontal:12,borderRadius:8},credit:{fontSize:10,textDecorationLine:'underline',paddingVertical:8}});
