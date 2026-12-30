import AsyncStorage from '@react-native-async-storage/async-storage';
import { BlurTargetView, BlurView } from 'expo-blur';
import { useFonts } from 'expo-font';
import * as Location from 'expo-location';
import { useFocusEffect } from 'expo-router';
import DateTimePicker from '@react-native-community/datetimepicker';
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, AppState, BackHandler, Keyboard, KeyboardAvoidingView, Linking, Modal, PanResponder, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, useColorScheme, useWindowDimensions, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { AGENCIES, apiRequest, displayTime, journeyKey, malaysiaClock, serviceTimestamp, normalizeJourneys, rankJourneys, remember, restorePlaces, routeColor, routeInk, storablePlaces, unrejectedJourneys, googleRouteParts, vehicleMode, type Journey, type Place, type VehicleMode } from '../lib/journeys';
import { googleJourneys } from '../lib/google-transit';
import { backScreen, guideLegs, navigationBlock, remainingMinutes, rideProgress, walkingAccessReason, type FlowScreen, type GuideLeg, type JourneyPreview } from '../lib/journey-flow';
import { distance, walkingTiming } from '../lib/selected-map';
import { usableFix } from '../lib/map-trial';
import { Crosshair } from '../components/Crosshair';
import { JourneyCanvas } from '../components/JourneyCanvas';
import { PlaceIcon, PlaceName, placeIcon } from '../components/PlaceRowContent';
import { TransitStopSuggestions } from '../components/TransitStopSuggestions';
import { InlineGooglePlaces } from '../components/InlineGooglePlaces';
import appInfo from '../app.json';
import { designTokens } from '../lib/design-tokens';
const QUARTER = 15 * 60_000;
const DAY = 24 * 60 * 60_000;
const PLAN_MODES = [['now','Leave now'],['depart_at','Depart at'],['arrive_by','Arrive by']] as const;
const WHEEL_ROW = 34;
const WHEEL_HOURS = Array.from({length:12}, (_, index) => String(index + 1));
const WHEEL_MINUTES = Array.from({length:12}, (_, index) => String(index * 5).padStart(2, '0'));
const WHEEL_AMPM = ['am', 'pm'];
const TIME_PRESETS = [9, 12, 16, 18];
function TimeWheel({values,index,onSelect,dark}:{values:string[];index:number;onSelect:(index:number)=>void;dark:boolean}){
 const scroll=useRef<ComponentRef<typeof ScrollView>>(null),[ready,setReady]=useState(false);
 useEffect(()=>{if(ready)scroll.current?.scrollTo({y:index*WHEEL_ROW,animated:false});},[index,ready]);
 const ink=dark?'#F3F6ED':'#172018',muted=dark?'#AFBAAF':'#626C63',band=dark?'#FFFFFF12':'#00000008';
 return <View style={{height:WHEEL_ROW*5,width:56,overflow:'hidden'}}>
  <View pointerEvents="none" style={{position:'absolute',top:WHEEL_ROW*2,left:0,right:0,height:WHEEL_ROW,borderRadius:10,backgroundColor:band}}/>
  <ScrollView ref={scroll} style={{height:WHEEL_ROW*5}} nestedScrollEnabled showsVerticalScrollIndicator={false}
   snapToInterval={WHEEL_ROW} decelerationRate="fast" contentContainerStyle={{paddingVertical:WHEEL_ROW*2}}
   onLayout={()=>setReady(true)}
   onMomentumScrollEnd={event=>onSelect(Math.max(0,Math.min(values.length-1,Math.round(event.nativeEvent.contentOffset.y/WHEEL_ROW))))}>
   {values.map((value,index2)=><View key={`${value}:${index2}`} style={{height:WHEEL_ROW,alignItems:'center',justifyContent:'center'}}>
    <Text style={{fontFamily:'JetBrainsMono',fontSize:16,fontWeight:index2===index?'700':'500',color:index2===index?ink:muted,opacity:Math.abs(index2-index)>1?.35:1}}>{value}</Text>
   </View>)}
  </ScrollView>
 </View>;
}
type PlanMode = typeof PLAN_MODES[number][0];
const dayStart = (at:number) => serviceTimestamp(malaysiaClock(at).date, '00:00');
const nextQuarter = (at:number) => (Math.floor(at / QUARTER) + 1) * QUARTER;
const RECENT='maribus.native.recent.v1',SAVED='maribus.native.saved.v1',APPEARANCE='maribus.native.appearance.v1',base=process.env.EXPO_PUBLIC_API_URL;
export default function JourneySearch(){
 const system=useColorScheme(),[appearance,setAppearance]=useState<'system'|'light'|'dark'>('system');
 const dark=appearance==='dark'||appearance==='system'&&system==='dark',[fonts]=useFonts({JetBrainsMono:require('../assets/JetBrainsMono.ttf'),Inter:require('../assets/Inter-Regular.ttf'),InterMedium:require('../assets/Inter-Medium.ttf'),InterSemiBold:require('../assets/Inter-SemiBold.ttf'),InterBold:require('../assets/Inter-Bold.ttf')}),{height,width}=useWindowDimensions(),insets=useSafeAreaInsets();
 const tone=dark?designTokens.color.dark:designTokens.color.light;
 const color={bg:tone.canvas,card:tone.surface,ink:tone.ink,muted:tone.muted,border:tone.border};
 const text={fontFamily:fonts?designTokens.type.native.ui:'sans-serif',color:color.ink},muted={...text,color:color.muted},data={fontFamily:fonts?designTokens.type.native.data:'monospace',fontWeight:'400' as const};
 const ui={fontFamily:fonts?designTokens.type.native.ui:'sans-serif',fontWeight:'400' as const},uiMedium={fontFamily:fonts?designTokens.type.native.uiMedium:'sans-serif',fontWeight:'400' as const},uiSemi={fontFamily:fonts?designTokens.type.native.uiSemi:'sans-serif',fontWeight:'400' as const},uiBold={fontFamily:fonts?designTokens.type.native.uiBold:'sans-serif',fontWeight:'400' as const};
 const [screen,setScreen]=useState<FlowScreen>('home'),[from,setFrom]=useState<Place|null>(null),[to,setTo]=useState<Place|null>(null),[field,setField]=useState<'from'|'to'>('to');
 const [fromText,setFromText]=useState(''),[toText,setToText]=useState(''),[recent,setRecent]=useState<Place[]>([]),[saved,setSaved]=useState<Place[]>([]),[hydrated,setHydrated]=useState(false);
 const [busy,setBusy]=useState(false),[locating,setLocating]=useState(false),[message,setMessage]=useState(''),[results,setResults]=useState<Journey[]>([]),[selected,setSelected]=useState<Journey|null>(null),[mode,setMode]=useState<'fastest'|'walking'|'transfers'>('fastest'),[date,setDate]=useState(''),[timeMode,setTimeMode]=useState<'now'|'depart_at'|'arrive_by'>('now'),[plannedAt,setPlannedAt]=useState<Date|null>(null),[draftPlan,setDraftPlan]=useState<{mode:PlanMode;at:number}|null>(null);
 const [preview,setPreview]=useState<JourneyPreview|null>(null),[rejectedKeys,setRejectedKeys]=useState<Set<string>>(new Set()),[expanded,setExpanded]=useState(false),[foreground,setForeground]=useState(true),[legIndex,setLegIndex]=useState(0),[legStarted,setLegStarted]=useState(0),[now,setNow]=useState(Date.now()),[guideMessage,setGuideMessage]=useState(''),[fix,setFix]=useState<Location.LocationObject|null>(null),[activeLegs,setActiveLegs]=useState<GuideLeg[]>([]);
 const alive=useRef(true),generation=useRef(0),requests=useRef(new Set<AbortController>()),writeQueue=useRef(Promise.resolve()),returnScreen=useRef<FlowScreen>('home');
 const fromInput=useRef<ComponentRef<typeof TextInput>>(null),toInput=useRef<ComponentRef<typeof TextInput>>(null),scroll=useRef<ComponentRef<typeof ScrollView>>(null),focusIntent=useRef<'from'|'to'|null>(null),selectedRef=useRef(selected),resultsRef=useRef(results),rejectedRef=useRef(rejectedKeys),lastFixTime=useRef(0),walkNear=useRef({leg:-1,count:0}),rideStop=useRef({leg:-1,index:-1});selectedRef.current=selected;resultsRef.current=results;rejectedRef.current=rejectedKeys;
 const [nativePicker,setNativePicker]=useState<'date'|'time'|null>(null);
 const blurTarget=useRef<ComponentRef<typeof BlurTargetView>>(null);
 const timeReturn=useRef<FlowScreen>('summary');
 const [homeFix,setHomeFix]=useState<Location.LocationObject|null>(null),[recenter,setRecenter]=useState(0),[menuView,setMenuView]=useState<'root'|'saved'|'settings'|'about'>('root'),[nearby,setNearby]=useState<{name:string;agency:string;minutes:number|null}|null>(null);
 useEffect(()=>{
  if(screen!=='home'||!foreground)return;
  let current=true;
  void Location.getForegroundPermissionsAsync().then(permission=>permission.granted?Location.getLastKnownPositionAsync({maxAge:30000,requiredAccuracy:100}):null).then(position=>{
   if(current)setHomeFix(prior=>position&&(!prior||position.timestamp>prior.timestamp)?position:prior);
  }).catch(()=>{});
  return()=>{current=false;};
 },[screen,foreground]);
 useEffect(()=>{
  if(screen!=='home'||!homeFix){setNearby(null);return;}
  let current=true;const controller=new AbortController(),coords=homeFix.coords;
  void (async()=>{
   try{
    const stops=await Promise.allSettled(['rapid-rail-kl','rapid-bus-kl'].map(agency=>apiRequest('/api/stops',{agency,lat:String(coords.latitude),lng:String(coords.longitude),radius_km:'1.2',limit:'3'},controller.signal,base).then(result=>({agency,rows:result.data as any[]}))));
    if(!current)return;
    const nearest=stops.flatMap(result=>result.status==='fulfilled'?result.value.rows.map(row=>({...row,agency:result.value.agency})):[])
     .filter(row=>row&&typeof row.stop_id==='string'&&typeof row.stop_name==='string'&&Number.isFinite(row.distance_m))
     .sort((a,b)=>a.distance_m-b.distance_m)[0];
    if(!nearest){setNearby(null);return;}
    const arrivals=await apiRequest(`/api/stops/${encodeURIComponent(nearest.stop_id)}/arrivals`,{agency:nearest.agency,limit:'1'},controller.signal,base);
    if(!current)return;
    const next=(arrivals.data as any[])[0];
    setNearby({name:nearest.stop_name,agency:nearest.agency,minutes:next&&Number.isFinite(next.minutes)?next.minutes:null});
   }catch{if(current)setNearby(null);}
  })();
  return()=>{current=false;controller.abort();};
 },[screen,homeFix]);
 const [editingRecents,setEditingRecents]=useState(false);
 const [namingPlace,setNamingPlace]=useState<Place|null>(null),[nickname,setNickname]=useState('');
 const cancel=useCallback(()=>{generation.current++;for(const c of requests.current)c.abort();requests.current.clear();setBusy(false);setLocating(false);},[]);
 function persist(key:string,places:Place[]){writeQueue.current=writeQueue.current.then(()=>AsyncStorage.setItem(key,JSON.stringify(storablePlaces(places)))).catch(()=>{if(alive.current)setMessage('Could not save places on this phone.');});}
 useEffect(()=>{alive.current=true;let current=true;void Promise.all([AsyncStorage.getItem(RECENT),AsyncStorage.getItem(SAVED),AsyncStorage.getItem(APPEARANCE)]).then(([r,s,a])=>{if(current){const rr=restorePlaces(r),ss=restorePlaces(s);setRecent(rr);setSaved(ss);if(a==='system'||a==='light'||a==='dark')setAppearance(a);if((r||'[]')!==JSON.stringify(rr))persist(RECENT,rr);if((s||'[]')!==JSON.stringify(ss))persist(SAVED,ss);}}).catch(()=>{if(current)setMessage('Recent places could not load.');}).finally(()=>{if(current)setHydrated(true);});const sub=AppState.addEventListener('change',value=>{setForeground(value==='active');if(value==='background')cancel();else if(value==='active')setNow(Date.now());});return()=>{alive.current=false;current=false;sub.remove();generation.current++;for(const c of requests.current)c.abort();};},[cancel]);
 useFocusEffect(useCallback(()=>()=>cancel(),[cancel]));
 useEffect(()=>{scroll.current?.scrollTo({y:0,animated:false});},[screen]);
 function transition(next:FlowScreen){setEditingRecents(false);setScreen(next);}
 function setPanelExpanded(value:boolean|((prior:boolean)=>boolean)){setExpanded(value);}
 function dismiss(){focusIntent.current=null;fromInput.current?.blur();toInput.current?.blur();Keyboard.dismiss();}
 function closeSearch(){dismiss();cancel();setFromText(from?.name||'');setToText(to?.name||'');transition(returnScreen.current);setPanelExpanded(false);setMessage('');}
 const back=useCallback(()=>{if(screen==='search'){closeSearch();return true;}if(screen==='time'&&nativePicker){setNativePicker(null);return true;}if(screen==='menu'&&menuView!=='root'){setMenuView('root');return true;}const next=backScreen(screen,timeReturn.current);if(!next)return false;if(screen==='routes'||screen==='menu')cancel();if(screen==='complete'){setSelected(null);setPreview(null);}transition(next);setPanelExpanded(false);return true;},[screen,from,to,cancel,nativePicker,menuView]);
 useFocusEffect(useCallback(()=>{const sub=BackHandler.addEventListener('hardwareBackPress',back);return()=>sub.remove();},[back]));
 const previewLegs=useMemo(()=>selected?guideLegs(selected,preview?.journey===selected?preview.data:null,date):[],[selected,preview,date]),guiding=screen==='navigation'||screen==='end',legs=guiding?activeLegs:previewLegs;
 useEffect(()=>{if(!foreground||!selected||!['details','navigation','end'].includes(screen))return;setNow(Date.now());const timer=setInterval(()=>setNow(Date.now()),15000);return()=>clearInterval(timer);},[selected,screen,foreground]);
 useEffect(()=>{if(screen!=='navigation'||!foreground)return;let current=true,watch:Location.LocationSubscription|undefined;lastFixTime.current=0;setGuideMessage('Requesting foreground GPS…');void Location.requestForegroundPermissionsAsync().then(async permission=>{if(!current)return;if(permission.status!=='granted'){setGuideMessage('GPS off · confirm each step manually');return;}const subscription=await Location.watchPositionAsync({accuracy:Location.Accuracy.High,timeInterval:5000,distanceInterval:10},position=>{if(!current||!usableFix({...position.coords,timestamp:position.timestamp},Date.now(),lastFixTime.current))return;lastFixTime.current=position.timestamp;setFix(position);setGuideMessage((position.coords.accuracy??Infinity)<=100?'Foreground GPS · confirm boarding and stops':'GPS accuracy is low · confirm each step');});if(current)watch=subscription;else subscription.remove();}).catch(()=>{if(current)setGuideMessage('GPS unavailable · confirm each step manually');});return()=>{current=false;watch?.remove();if(alive.current)setFix(null);};},[screen,foreground]);
 useEffect(()=>{
  const leg=legs[legIndex];
  if(screen!=='navigation'||!fix||leg?.kind!=='walk'||!leg.target)return;
  const track=walkNear.current;if(track.leg!==legIndex){track.leg=legIndex;track.count=0;}
  const accurate=(fix.coords.accuracy??Infinity)<=35&&Date.now()-fix.timestamp<=15000;
  const metres=accurate?distance([fix.coords.longitude,fix.coords.latitude],leg.target):Infinity;
  if(metres<=25)track.count+=1;else if(metres>40)track.count=0;
  if(track.count>=2){track.count=0;advance();}
 },[screen,fix,legs,legIndex]);
 const keepSelection=useRef(false);
 const clearRejected=useCallback(()=>{keepSelection.current=false;const next=new Set<string>();rejectedRef.current=next;setRejectedKeys(next);},[]);
 const onPreview=useCallback((value:JourneyPreview)=>{
  if(value.journey!==selectedRef.current)return;
  if(!keepSelection.current&&!value.loading&&value.data&&walkingTiming(value.journey,value.data).conflict){
   const key=journeyKey(value.journey),nextRejected=new Set(rejectedRef.current).add(key),alternatives=unrejectedJourneys(resultsRef.current,nextRejected);
   rejectedRef.current=nextRejected;setRejectedKeys(nextRejected);
   const replacement=rankJourneys(alternatives)[0];
   if(replacement){selectedRef.current=replacement;setSelected(replacement);setPreview(null);setMessage('A route was removed because its checked walking time does not match its timetable ETA.');return;}
  }
  setPreview(value);
 },[]);
 function openSearch(which:'from'|'to'){returnScreen.current=screen==='search'?returnScreen.current:screen;cancel();setMessage('');focusIntent.current=which;setField(which);setFromText(which==='from'?'':from?.name||'');setToText(which==='to'?'':to?.name||'');transition('search');setPanelExpanded(false);}
 function edit(which:'from'|'to',value:string){focusIntent.current=which;setField(which);if(which==='from')setFromText(value);else setToText(value);}
 function acceptFocus(which:'from'|'to'){if(focusIntent.current===which)setField(which);else (which==='from'?fromInput:toInput).current?.blur();}
 async function locate(useAsOrigin=true):Promise<Place|null>{cancel();const ticket=++generation.current;setLocating(true);setMessage('');let timeout:ReturnType<typeof setTimeout>|undefined;try{const permission=await Location.requestForegroundPermissionsAsync();if(!alive.current||ticket!==generation.current)return null;if(permission.status!=='granted')throw Error('Allow location access, or choose a starting point.');const position=await Promise.race([Location.getCurrentPositionAsync({accuracy:Location.Accuracy.High}),new Promise<never>((_,reject)=>{timeout=setTimeout(()=>reject(Error('Location took too long. Choose a starting point.')),15000);})]);if(!alive.current||ticket!==generation.current)return null;if(!usableFix({...position.coords,timestamp:position.timestamp},Date.now())||(position.coords.accuracy??Infinity)>100)throw Error('Location is not accurate enough. Go outdoors or choose a starting point.');const p:Place={id:'current',name:'Current location',lat:position.coords.latitude,lng:position.coords.longitude,kind:'location'};if(useAsOrigin){setFrom(p);setFromText(p.name);}setHomeFix(position);if(!useAsOrigin)setRecenter(value=>value+1);return p;}catch(error){if(alive.current&&ticket===generation.current)setMessage(error instanceof Error?error.message:'Location unavailable.');return null;}finally{clearTimeout(timeout);if(alive.current&&ticket===generation.current)setLocating(false);}}
 async function search(origin:Place=from!,destination:Place=to!,plan:{mode:'now'|'depart_at'|'arrive_by';at?:number}={mode:timeMode,at:plannedAt?.getTime()}){
  if(!origin||!destination)return;if(plan.mode!=='now'&&(!plan.at||plan.at<=Date.now())){setMessage('Choose a future trip time.');return;}dismiss();cancel();const ticket=++generation.current,controller=new AbortController();requests.current.add(controller);
  if(Math.abs(origin.lat-destination.lat)+Math.abs(origin.lng-destination.lng)<.0001){setMessage('Choose different starting and destination points.');requests.current.delete(controller);controller.abort();return;}
  transition('routes');setPanelExpanded(false);setResults([]);setSelected(null);setPreview(null);clearRejected();setBusy(true);setMessage('');const at=plan.mode==='now'?Date.now():plan.at||Date.now(),clock=malaysiaClock(at),requestMode=plan.mode==='arrive_by'?'arrive_by':'depart_at';setDate(clock.date);setNow(Date.now());const timeout=setTimeout(()=>controller.abort(),25000);
  try{const rows=await Promise.allSettled([...AGENCIES.map(agency=>apiRequest('/api/journeys/nearby',{agency,from_lat:String(origin.lat),from_lng:String(origin.lng),to_lat:String(destination.lat),to_lng:String(destination.lng),date:clock.date,departure_time:clock.time,time_mode:requestMode,limit:'8'},controller.signal,base).then(r=>normalizeJourneys(r.data,agency,clock.date))),googleJourneys(origin,destination,clock.date,at,controller.signal,base,requestMode).then(r=>r.journeys)]);if(!alive.current||ticket!==generation.current)return;const options=rows.flatMap(r=>r.status==='fulfilled'?r.value:[]),failures=rows.filter(r=>r.status==='rejected').length;if(failures===rows.length)throw Error(controller.signal.aborted?'Search timed out. Please retry.':'Could not reach the transit services. Please retry.');setResults(options);setSelected(rankJourneys(options)[0]||null);setMessage(!options.length?'No routes found. Try another time, nearby stations, or compare in the web planner.':failures?'Some services could not be checked. Results may be incomplete.':'');}catch(error){if(alive.current&&ticket===generation.current)setMessage(error instanceof Error?error.message:'Search failed.');}finally{clearTimeout(timeout);requests.current.delete(controller);if(alive.current&&ticket===generation.current)setBusy(false);}
 }
 async function choose(place:Place,which:'from'|'to'=field){dismiss();cancel();if(hydrated&&place.kind!=='location'){const next=remember(recent,place);setRecent(next);persist(RECENT,next);}if(which==='from'){setFrom(place);setFromText(place.name);setField('to');if(to)confirmPlaces();else{setSelected(null);setPreview(null);setResults([]);focusIntent.current='to';transition('search');setToText('');}}else{setTo(place);setToText(place.name);setField('to');let origin=from;if(!origin||origin.kind==='location'){const lookup=locate(),ticket=generation.current;origin=await lookup;if(!alive.current||ticket!==generation.current)return;}if(origin)confirmPlaces();else{transition('search');setField('from');focusIntent.current='from';setFromText('');}}}
 function removeRecent(place:Place){
  if(!hydrated)return;
  const next=recent.filter(item=>item.id!==place.id);
  setRecent(next);persist(RECENT,next);
  if(!next.length||screen==='search'&&!next.some(item=>!saved.some(bookmark=>bookmark.id===item.id)))setEditingRecents(false);
 }
 function recentHeading(showEdit:boolean,hasRecents=recent.length>0){
  return <View style={[styles.row,{justifyContent:'space-between'}]}>
   <Text style={[muted,styles.small,styles.recentHeading,uiSemi]}>Recent searches</Text>
   {(hasRecents||editingRecents)&&(showEdit||editingRecents)&&<Pressable accessibilityRole="button" accessibilityLabel={editingRecents?'Finish editing recent searches':'Edit recent searches'} onPress={()=>setEditingRecents(value=>!value)} style={styles.iconButton}>
    <Text style={[text,styles.buttonText,uiMedium]}>{editingRecents?'Done':'Edit'}</Text>
   </Pressable>}
  </View>;
 }
 function openPlaceName(place:Place){
  Keyboard.dismiss();
  setNickname(place.nickname||'');setNamingPlace(place);
 }
 function toggleSaved(place:Place){
  if(!hydrated||place.kind==='location')return;
  if(!saved.some(item=>item.id===place.id)){openPlaceName(place);return;}
  const next=saved.filter(item=>item.id!==place.id);setSaved(next);persist(SAVED,next);
 }
 function saveNamedPlace(){
  if(!namingPlace)return;
  const updated={...namingPlace,nickname:nickname.trim().slice(0,48)||undefined};
  const next=saved.some(item=>item.id===updated.id)?saved.map(item=>item.id===updated.id?updated:item):remember(saved,updated);
  setSaved(next);persist(SAVED,next);setNamingPlace(null);
 }
 function confirmPlaces(){
  setSelected(null);setPreview(null);setResults([]);setMessage('');
  transition('summary');setPanelExpanded(false);
 }
 function openTime(){
  timeReturn.current=screen;
  const at=plannedAt?.getTime();
  setDraftPlan({mode:timeMode,at:at&&at>Date.now()?at:nextQuarter(Date.now())});
  setNativePicker(null);setMessage('');transition('time');setPanelExpanded(false);
 }
 function applyTime(){
  if(!draftPlan)return;
  const {mode,at}=draftPlan;
  if(mode!=='now'&&at<=Date.now()){setMessage('Choose a future trip time.');return;}
  setTimeMode(mode);setPlannedAt(mode==='now'?null:new Date(at));setNativePicker(null);setMessage('');
  if(timeReturn.current==='routes'&&from&&to)void search(from,to,{mode,at});
  else transition('summary');
 }
 function chooseDay(start:number){
  if(!draftPlan)return;
  const at=start+draftPlan.at-dayStart(draftPlan.at);
  setDraftPlan({...draftPlan,at:Math.max(at,nextQuarter(Date.now()))});
 }
 const draftDay=draftPlan?dayStart(draftPlan.at):0;
 const selectedClock=draftPlan?malaysiaClock(draftPlan.at):null;
 const selectedHour=selectedClock?Number(selectedClock.time.slice(0,2)):0;
 const selectedMinute=selectedClock?Number(selectedClock.time.slice(3,5)):0;
 const hourIndex=((selectedHour%12)||12)-1;
 const minuteIndex=Math.round(selectedMinute/5)%12;
 const ampmIndex=selectedHour<12?0:1;
 const todayStart=dayStart(Date.now());
 function setWheelPart(part:'hour'|'minute'|'ampm',index:number){
  if(!draftPlan)return;
  let hour=selectedHour,minute=selectedMinute,pm=selectedHour>=12;
  if(part==='hour')hour=index+1;
  if(part==='minute')minute=index*5;
  if(part==='ampm')pm=index===1;
  const nextHour=(hour%12)+(pm?12:0);
  let at=draftDay+nextHour*3600000+minute*60000;
  if(draftDay===todayStart&&at<=Date.now())at=nextQuarter(Date.now());
  setDraftPlan({...draftPlan,at});
 }
 function applyPreset(hour:number){
  if(!draftPlan)return;
  const at=draftDay+hour*3600000;
  if(at<=Date.now()){setMessage('That preset has already passed today.');return;}
  setDraftPlan({...draftPlan,at});
 }
 const glass=screen==='home'||screen==='summary'||screen==='time';
 const fullScreen=screen==='search'||screen==='menu';
 const contentMax=Math.min(width-32,680),topMax=Math.min(width-28,720),sheetMax=Math.min(width-16,720);
 const glassFill=dark?'#151C17F4':'#FFFFFFF7';
 const mapJourney=screen==='home'||screen==='summary'||screen==='menu'||screen==='time'?null:selected;
 function selectRoute(journey:Journey){
  keepSelection.current=true;
  if(selectedRef.current===journey)return;
  selectedRef.current=journey;
  setSelected(journey);setPreview(null);setMessage('');
 }
 const usableResults=useMemo(()=>{const alternatives=unrejectedJourneys(results,rejectedKeys);return alternatives.length?alternatives:results;},[results,rejectedKeys]);
 const sorted=useMemo(()=>mode==='transfers'?[...usableResults].sort((a,b)=>a.transfers-b.transfers||a.destinationTime-b.destinationTime):rankJourneys(usableResults,mode),[usableResults,mode]);
 const currentPreview=preview?.journey===selected?preview:null,conflict=!!selected&&walkingTiming(selected,currentPreview?.data||null).conflict,blocked=selected?navigationBlock(selected,currentPreview,date,now,true):'Choose a route.',walkWarning=selected&&currentPreview?.data?walkingAccessReason(currentPreview.data):'';
 const searchRecents=recent.filter(place=>!saved.some(item=>item.id===place.id));
 const homeRecents=expanded||editingRecents?recent:recent.slice(0,2);
 const canExpandHome=recent.length>2;
 const sheetHeight=fullScreen?Math.max(0,height-insets.top-insets.bottom):Math.min(height-insets.top-insets.bottom-100,screen==='home'?108+(homeRecents.length?(editingRecents?50:24)+homeRecents.length*48:0):expanded?height*.76:screen==='summary'?310:screen==='time'?430:screen==='routes'?380:screen==='details'?height*.61:screen==='navigation'?300:240);
 const pan=useMemo(()=>PanResponder.create({onStartShouldSetPanResponder:()=>false,onMoveShouldSetPanResponderCapture:(_,g)=>Math.abs(g.dy)>10,onMoveShouldSetPanResponder:(_,g)=>Math.abs(g.dy)>10,onPanResponderRelease:(_,g)=>{if(g.dy<-25)setPanelExpanded(true);else if(g.dy>25)setPanelExpanded(false);}}),[]);
 const query=field==='from'?fromText:toText;
 function button(label:string,onPress:()=>void,primary=false,disabled=false,ui=false){return <Pressable accessibilityRole="button" accessibilityLabel={label==='‹'?'Back':label} accessibilityState={{disabled}} disabled={disabled} onPress={onPress} style={[styles.button,{backgroundColor:primary?'#C8FF24':color.bg,borderColor:color.border,borderRadius:primary&&glass?40:14,opacity:disabled?.5:1}]}><Text style={[text,styles.buttonText,primary&&{color:'#142000'},ui&&uiMedium]}>{label}</Text></Pressable>;}
 function changeAppearance(value:'system'|'light'|'dark'){setAppearance(value);void AsyncStorage.setItem(APPEARANCE,value).catch(()=>{});}
 function clearRecentHistory(){if(!recent.length)return;setRecent([]);persist(RECENT,[]);setEditingRecents(false);setMessage('Recent searches cleared.');}
 function clearSavedPlaces(){if(!saved.length)return;setSaved([]);persist(SAVED,[]);setMessage('Saved places cleared.');}
 function menuAction(label:string,icon:'home'|'bookmark'|'settings'|'info',onPress:()=>void,trailing=''){
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} android_ripple={{color:dark?'#FFFFFF18':'#00000010'}} style={styles.menuRow}>
   <PlaceIcon icon={icon} color={color.muted} size={20}/>
   <Text style={[text,styles.menuLabel,uiMedium]}>{label}</Text>
   {!!trailing&&<Text style={[muted,styles.small,ui]}>{trailing}</Text>}
  </Pressable>;
 }
 function timelineColor(value?:string){
  if(!value)return color.border;
  const base=routeColor(value);
  if(!dark)return base;
  const match=/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(base);
  if(!match)return base;
  const mix=(hex:string)=>Math.round(parseInt(hex,16)+(255-parseInt(hex,16))*.28).toString(16).padStart(2,'0');
  return `#${mix(match[1])}${mix(match[2])}${mix(match[3])}`;
 }
 function routeResultRow(journey:Journey,index:number){
  const isSelected=selected===journey;
  const checked=isSelected?walkingTiming(journey,currentPreview?.data||null):null;
  const needsReview=!!checked?.conflict;
  const legs=journey.legs?.length?journey.legs:[journey];
  const source=journey.provider==='google'?'Google estimate':'Timetable';
  const duration=Math.ceil(journey.total_minutes);
  const hours=Math.floor(duration/60),minutes=duration%60;
  const durationLabel=hours?`${hours} hr${minutes?` ${minutes} min`:''}`:`${minutes} min`;
  type RoutePart={label:string;color?:string;mode?:VehicleMode;walk?:{minutes:number}};
  const walkPart=(seconds:number):RoutePart[]=>seconds>0?[{label:`${Math.ceil(seconds/60)} min walk`,walk:{minutes:Math.ceil(seconds/60)}}]:[];
  const transitParts:RoutePart[]=legs.map(leg=>({label:leg.route_short_name,color:leg.route_color,mode:vehicleMode(leg.route_short_name||leg.route_id,journey.agency)}));
  const parts:RoutePart[]=journey.googleRoute
   ?googleRouteParts(journey.googleRoute.steps).flatMap<RoutePart>(part=>part.mode==='walk'?walkPart(part.seconds):[{label:part.name,color:part.color,mode:vehicleMode(part.name,journey.agency)}])
   :[...walkPart(journey.from_stop.distance_m/1.3),...transitParts,...walkPart(journey.to_stop.distance_m/1.3)];
  const arrival=displayTime(journey.destinationTime);
  const transfers=`${journey.transfers} ${journey.transfers===1?'transfer':'transfers'}`;
  const walking=`total ${journey.walk_minutes} min walk · ${transfers}`;
  const warning=`Checked walk: ${checked?.minutes} min · ETA invalid`;
  const label=`Select ${legs.map(leg=>leg.route_short_name).join(', ')}, ${needsReview?`time needs review, ${warning}`:`about ${durationLabel}, arrive ${arrival}, ${parts.map(part=>part.label).join(', ')}, ${walking}`}, ${source}`;
  const accent=tone.accent;
  return <Pressable key={`${journeyKey(journey)}:${index}`} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{selected:isSelected}}
   onPress={()=>selectRoute(journey)} style={[styles.resultRow,{borderColor:isSelected?tone.selectedBorder:'transparent',backgroundColor:isSelected?tone.selected:'transparent'}]}>
   <View style={styles.resultHead}>
    <View style={styles.resultHeadMain}>
     {needsReview?<Text style={[text,styles.resultWarning,uiMedium]}>Time needs review</Text>:<>
      <View style={styles.resultDurationValue}>
       <Text style={[text,styles.resultMinutes,data]}>{hours?`${hours} hr`:minutes}</Text>
       {(!hours||minutes>0)&&<Text style={[muted,styles.resultUnit,ui]}>{hours?`${minutes} min`:'min'}</Text>}
      </View>
      <Text style={[text,styles.resultArrival,uiSemi]}>Arrive <Text style={data}>{arrival}</Text></Text>
     </>}
     <Text style={[muted,styles.resultMeta,ui]}>{source}</Text>
    </View>
    {isSelected&&<Text style={[text,styles.resultSelected,{color:accent},uiSemi]}>✓ Selected</Text>}
   </View>
   <View style={styles.resultBadges}>
    {parts.map((part,i)=><View key={i} style={styles.resultLeg}>
     {i>0&&<Text style={[muted,styles.resultMeta]}>→</Text>}
     {part.walk?<View style={styles.walkMeta}><PlaceIcon icon="walk" color={color.muted} size={13}/><Text style={[muted,styles.resultMeta,data]}>{part.walk.minutes}</Text></View>
      :part.color?<View style={[styles.resultBadge,{backgroundColor:routeColor(part.color)}]}>
      {part.mode&&<PlaceIcon icon={part.mode} color={routeInk(part.color)} size={12}/>}
      <Text style={[text,styles.resultMeta,{color:routeInk(part.color)},data]}>{part.label}</Text>
     </View>:<Text style={[muted,styles.resultMeta]}>{part.label}</Text>}
    </View>)}
   </View>
   {needsReview?<Text style={[text,styles.resultMeta,uiMedium]}>{warning}</Text>:<Text style={[muted,styles.resultMeta,ui]}>Total: {journey.walk_minutes} min walk · {transfers}</Text>}
  </Pressable>;
 }
 function badge(journey:Journey){return <View style={styles.row}>{(journey.legs?.length?journey.legs:[journey]).map((leg,i)=><View key={i} style={[styles.badge,{backgroundColor:routeColor(leg.route_color)}]}><PlaceIcon icon={vehicleMode(leg.route_short_name||leg.route_id,journey.agency)} color={routeInk(leg.route_color)} size={13}/><Text style={[text,styles.small,{color:routeInk(leg.route_color)},data]}>{leg.route_short_name}</Text></View>)}</View>;}
 function placeRow(place:Place,which:'from'|'to'=field){
  const isSaved=saved.some(item=>item.id===place.id);
  return <View key={place.id} style={[styles.place,{borderColor:color.border}]}>
   <Pressable accessibilityRole="button" accessibilityLabel={`Use ${place.name} as ${which==='from'?'starting point':'destination'}`} onPress={()=>{if(!editingRecents)void choose(place,which);}} onLongPress={()=>setEditingRecents(true)} accessibilityState={{disabled:editingRecents}} style={styles.placeMain}>
    <View style={[styles.placeIcon,{backgroundColor:dark?'#303930':'#F0F2EF'}]}><PlaceIcon icon={placeIcon(place)} color={color.muted}/></View>
    <PlaceName name={place.name} style={{...text,...uiMedium,fontSize:14}} active={false}/>
   </Pressable>
   {editingRecents?<Pressable accessibilityRole="button" accessibilityLabel={`Remove ${place.name} from recent searches`} onPress={()=>removeRecent(place)} style={styles.iconButton}><Text style={[text,{fontSize:23}]}>×</Text></Pressable>:<Pressable accessibilityRole="button" accessibilityLabel={`${isSaved?'Unsave':'Save'} ${place.name}`} accessibilityState={{selected:isSaved}} onPress={()=>toggleSaved(place)} style={styles.iconButton}>
    <PlaceIcon icon="bookmark" filled={isSaved} color={isSaved?(dark?'#D1F66E':'#507218'):color.muted}/>
   </Pressable>}
  </View>;
 }
 function webPlanner(){void Linking.openURL('https://mari-bus.vercel.app').catch(()=>setMessage('Could not open the web planner.'));}
 const timeLabel=timeMode==='now'||!plannedAt?'Leave now':`${timeMode==='depart_at'?'Depart at':'Arrive by'} ${displayTime(plannedAt.getTime())}${dayStart(plannedAt.getTime())===dayStart(Date.now())?'':` · ${malaysiaClock(plannedAt.getTime()).date}`}`;
 const activeLeg=legs[legIndex],remaining=remainingMinutes(legs,legIndex,legStarted,now),target=activeLeg?.target,metres=fix&&target&&Date.now()-fix.timestamp<30000&&(fix.coords.accuracy??Infinity)<=100?Math.round(distance([fix.coords.longitude,fix.coords.latitude],target)):null;
 const rideFix=fix&&Date.now()-fix.timestamp<30000&&(fix.coords.accuracy??Infinity)<=100?[fix.coords.longitude,fix.coords.latitude] as [number,number]:null;
 if(activeLeg?.kind==='ride'&&rideStop.current.leg!==legIndex)rideStop.current={leg:legIndex,index:-1};
 const ride=activeLeg?.kind==='ride'?rideProgress(activeLeg.stops,rideFix,rideStop.current.index):null;
 if(ride)rideStop.current.index=ride.index;
 function start(){if(!selected)return;const reason=navigationBlock(selected,currentPreview,date,Date.now(),true);if(reason){setMessage(reason);setNow(Date.now());return;}setActiveLegs(previewLegs);setLegIndex(0);setLegStarted(Date.now());setNow(Date.now());transition('navigation');setPanelExpanded(false);}
 function advance(){if(legIndex>=legs.length-1){transition('complete');setPanelExpanded(false);}else{setLegIndex(i=>i+1);setLegStarted(Date.now());setNow(Date.now());}}
 return <SafeAreaView style={{flex:1,backgroundColor:color.bg}} edges={['top','left','right']}><View style={{flex:1}}>
  <BlurTargetView ref={blurTarget} style={{flex:1}} accessibilityElementsHidden={fullScreen} importantForAccessibility={fullScreen?'no-hide-descendants':'auto'}>
   <JourneyCanvas journey={mapJourney} from={from} to={to} bottom={fullScreen?0:sheetHeight+insets.bottom} creditsTop={glass?12:89}
    active={foreground} home={screen==='home'} darkMode={dark} locating={locating} navigation={screen==='navigation'} navigationZoom={activeLeg?.kind==='walk'?17:15.5}
    onLocate={()=>{void locate(false);}} recenter={recenter}
    fix={screen==='home'?(homeFix&&Date.now()-homeFix.timestamp<=30000?homeFix.coords:null):fix&&now-fix.timestamp<=30000&&(fix.coords.accuracy??Infinity)<=100?fix.coords:null}
    onPreview={onPreview}/>
  </BlurTargetView>
  {screen==='home'&&<Pressable accessibilityRole="button" accessibilityLabel="Open MariBus menu" onPress={()=>{cancel();setMessage('');setMenuView('root');transition('menu');}} style={styles.homeLogo}>
   <Text style={[text,{fontSize:20,fontWeight:'700',color:'#FFFFFF'}]}>M</Text>
  </Pressable>}
  {!fullScreen&&!glass&&<View style={[styles.top,{left:Math.max(14,(width-topMax)/2),right:Math.max(14,(width-topMax)/2)}]}>{guiding?<View style={[styles.searchBar,{backgroundColor:color.card,justifyContent:'space-between'}]}><Text numberOfLines={1} style={[text,styles.name,{flex:1}]}>{to?.name}</Text><Text style={[text,styles.subtitle]}>{remaining} min</Text></View>:<View style={[styles.searchBar,{backgroundColor:color.card}]}>{button('‹',()=>back())}<View style={{flex:1}}><Text numberOfLines={1} style={[muted,styles.small]}>{from?.name}</Text><Text numberOfLines={1} style={[text,styles.name]}>{to?.name}</Text></View>{button('Edit',()=>openSearch('to'))}</View>}</View>}
  <KeyboardAvoidingView behavior={Platform.OS==='ios'?'padding':undefined} style={[styles.sheet,{height:sheetHeight+insets.bottom,backgroundColor:glass?'transparent':color.card,paddingBottom:insets.bottom},glass&&{left:(width-sheetMax)/2,right:(width-sheetMax)/2,borderWidth:1,borderColor:dark?'#FFFFFF36':'#FFFFFFE0',borderBottomWidth:0},fullScreen&&{top:0,height:undefined,borderRadius:0}]}>
   {glass&&<BlurView pointerEvents="none" blurTarget={blurTarget} blurMethod="dimezisBlurViewSdk31Plus" tint={dark?'dark':'light'} intensity={28} style={{position:'absolute',top:0,right:0,bottom:0,left:0,backgroundColor:glassFill}}/>}
   {!fullScreen&&(screen==='home'&&!canExpandHome?<View style={styles.grip}/>:<View {...pan.panHandlers}><Pressable accessibilityRole="button" accessibilityLabel={screen==='home'?(expanded?'Collapse recent searches':'Expand recent searches'):(expanded?'Collapse journey panel':'Expand journey panel')} accessibilityState={{expanded}} onPress={()=>setPanelExpanded(v=>!v)} style={styles.grip}><View style={[styles.gripLine,{backgroundColor:color.border}]}/></Pressable></View>)}
   <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.content,(screen==='home'||screen==='search')&&styles.compactContent,{width:'100%',maxWidth:contentMax,alignSelf:'center'}]} style={{flex:1}}>
    {screen==='home'&&<>
     <Pressable accessibilityRole="button" accessibilityLabel="Search destination" onPress={()=>openSearch('to')} style={[styles.searchBar,{backgroundColor:color.card,borderWidth:1,borderColor:color.border}]}>
      <Text style={[muted,{fontSize:21}]}>⌕</Text><Text style={[text,styles.subtitle,uiMedium]}>Where to?</Text>
     </Pressable>
     {homeRecents.length>0&&recentHeading(false)}{homeRecents.length>0&&<View>{homeRecents.map(p=>placeRow(p,'to'))}</View>}
    </>}
    {screen==='menu'&&<>
     <View style={[styles.row,{justifyContent:'space-between'}]}>
      <View style={styles.row}>{button('‹',()=>{if(menuView==='root')back();else setMenuView('root');})}<Text style={[text,styles.title,uiSemi]}>{menuView==='root'?'MariBus':menuView==='saved'?'Saved places':menuView==='settings'?'Settings':'About MariBus'}</Text></View>
      {menuView==='root'&&<Text style={[muted,styles.small,ui]}>v{appInfo.expo.version}</Text>}
     </View>
     {menuView==='root'&&<>
      <View style={styles.menuProfile}>
       <View style={[styles.menuAvatar,{backgroundColor:dark?'#303930':'#F0F2EF'}]}><PlaceIcon icon="user" color={color.muted} size={28}/></View>
       <Text style={[text,styles.menuName,uiSemi]}>Guest rider</Text>
       <Text style={[muted,styles.small,ui]}>Local profile · saved on this phone</Text>
      </View>
      <View style={[styles.menuDivider,{backgroundColor:color.border}]}/>
      <View style={{gap:2}}>
       {menuAction('Home','home',()=>back())}
       {menuAction('Saved places','bookmark',()=>setMenuView('saved'),saved.length?String(saved.length):'')}
       {menuAction('Settings','settings',()=>setMenuView('settings'))}
       {menuAction('About MariBus','info',()=>setMenuView('about'))}
      </View>
     </>}
     {menuView==='saved'&&(saved.length===0?<Text style={[muted,styles.small]}>No saved places yet. Bookmark a place from Home or search.</Text>:<View style={[styles.menuGroup,{backgroundColor:color.card,borderColor:color.border}]}>
      {saved.map((place,index)=><View key={place.id} style={[styles.menuRow,index<saved.length-1&&{borderBottomWidth:1,borderBottomColor:color.border}]}>
       <PlaceIcon icon={placeIcon(place)} color={color.muted} size={18}/>
       <View style={{flex:1,minWidth:0}}>
        <Text numberOfLines={1} style={[text,styles.name,uiMedium]}>{place.nickname||place.name}</Text>
        {!!place.nickname&&<Text numberOfLines={1} style={[muted,styles.small,ui]}>{place.name}</Text>}
       </View>
       <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${place.nickname||place.name} from saved places`} onPress={()=>{const next=saved.filter(item=>item.id!==place.id);setSaved(next);persist(SAVED,next);}} style={styles.iconButton}><Text style={[muted,{fontSize:20}]}>×</Text></Pressable>
      </View>)}
     </View>)}
     {menuView==='settings'&&<>
      <Text style={[muted,styles.small,styles.recentHeading,uiSemi]}>Appearance</Text>
      <View style={[styles.segments,{backgroundColor:color.bg}]}>
       {(['system','light','dark'] as const).map(value=><Pressable key={value} accessibilityRole="radio" accessibilityState={{checked:appearance===value}} onPress={()=>changeAppearance(value)} style={[styles.segment,appearance===value&&{backgroundColor:color.card}]}><Text style={[text,styles.buttonText,uiMedium]}>{value[0].toUpperCase()+value.slice(1)}</Text></Pressable>)}
      </View>
      <Text style={[muted,styles.small,styles.recentHeading,uiSemi]}>Local data</Text>
      <View style={[styles.menuGroup,{backgroundColor:color.card,borderColor:color.border}]}>
       <Pressable accessibilityRole="button" accessibilityLabel="Clear recent searches" accessibilityState={{disabled:!recent.length}} disabled={!recent.length} onPress={clearRecentHistory} style={[styles.menuRow,{borderBottomWidth:1,borderBottomColor:color.border,opacity:recent.length?1:.45}]}><Text style={[text,styles.name,{flex:1},uiMedium]}>Clear recent searches</Text><Text style={[muted,styles.small,ui]}>{recent.length}</Text></Pressable>
       <Pressable accessibilityRole="button" accessibilityLabel="Clear saved places" accessibilityState={{disabled:!saved.length}} disabled={!saved.length} onPress={clearSavedPlaces} style={[styles.menuRow,{opacity:saved.length?1:.45}]}><Text style={[text,styles.name,{flex:1},uiMedium]}>Clear saved places</Text><Text style={[muted,styles.small,ui]}>{saved.length}</Text></Pressable>
      </View>
      <Text style={[muted,styles.small,ui]}>Recent searches and saved places are stored on this phone only.</Text>
     </>}
     {menuView==='about'&&<>
      <View style={[styles.menuGroup,{backgroundColor:color.card,borderColor:color.border,padding:14,gap:8}]}>
       <Text style={[text,styles.subtitle,uiSemi]}>MariBus</Text>
       <Text style={[muted,styles.small,ui]}>A public transport planner for Malaysia.</Text>
       <Text style={[muted,styles.small,ui]}>Version {appInfo.expo.version} ({appInfo.expo.android.versionCode})</Text>
      </View>
      <Text style={[muted,styles.small,styles.recentHeading,uiSemi]}>Data & services</Text>
      <Text style={[muted,styles.small,ui]}>Timetables: Rapid Rail, Rapid Bus and partner GTFS feeds. Maps: Google Maps and OpenStreetMap contributors. Walking: openrouteservice by HeiGIT or OSRM. Live positions: GTFS-Realtime where available.</Text>
      <Text style={[muted,styles.small,ui]}>Times are estimates, not live arrivals. Check operator information when travelling.</Text>
     </>}
    </>}
    {screen==='search'&&<>
     <View style={[styles.row,{justifyContent:'space-between'}]}><Text style={[text,styles.subtitle]}>{field==='to'?'Choose destination':'Choose starting point'}</Text>{button('Cancel',closeSearch)}</View>
     <View style={[styles.inputBox,{backgroundColor:color.bg}]}><View style={[styles.inputRow,{borderBottomWidth:1,borderBottomColor:color.border}]}><Text style={[muted,styles.label]}>From</Text><TextInput ref={fromInput} accessibilityLabel="Starting point" autoFocus={field==='from'} value={fromText} placeholder="Current location" placeholderTextColor={color.muted} style={[text,styles.input]} autoCorrect={false} onPressIn={()=>{focusIntent.current='from';setField('from');}} onFocus={()=>acceptFocus('from')} onChangeText={v=>edit('from',v)}/><Pressable accessibilityRole="button" accessibilityLabel="Use current location" disabled={locating} onPress={()=>{dismiss();void locate().then(p=>{if(!p)return;if(to)confirmPlaces();else{focusIntent.current='to';setField('to');}});}} style={styles.iconButton}>{locating?<ActivityIndicator color={color.ink}/>:<Crosshair color={color.muted}/>}</Pressable></View><View style={styles.inputRow}><Text style={[muted,styles.label]}>To</Text><TextInput ref={toInput} accessibilityLabel="Destination" autoFocus={field==='to'} value={toText} placeholder="Search places or addresses" placeholderTextColor={color.muted} style={[text,styles.input]} autoCorrect={false} onPressIn={()=>{focusIntent.current='to';setField('to');}} onFocus={()=>acceptFocus('to')} onChangeText={v=>edit('to',v)}/>{query&&field==='to'?<Pressable accessibilityRole="button" accessibilityLabel="Clear destination" onPress={()=>edit('to','')} style={styles.iconButton}><Text style={[muted,{fontSize:22}]}>×</Text></Pressable>:null}</View></View>
     {locating&&<Text style={[muted,styles.small]}>Finding your starting location…</Text>}{!locating&&query.trim().length>=3?<>
      <TransitStopSuggestions key={`stops-${field}`} query={query} dark={dark} onSelect={p=>{void choose(p,field);}}/>
      <InlineGooglePlaces key={`places-${field}`} field={field} query={query} darkMode={dark} onSelect={p=>{void choose(p,field);}}/>
     </>:<>
      {saved.length>0&&<View style={{gap:6}}>
       <Text style={[muted,styles.small,styles.recentHeading]}>Saved places</Text>
       <ScrollView horizontal keyboardShouldPersistTaps="handled" contentContainerStyle={styles.row}>
        {saved.map(place=><View key={place.id} style={[styles.savedChip,{backgroundColor:color.bg}]}>
         <Pressable accessibilityRole="button" accessibilityLabel={`Use saved place ${place.nickname||place.name}`} accessibilityHint="Long press to rename" accessibilityActions={[{name:'rename',label:'Rename saved place'}]} onAccessibilityAction={event=>{if(event.nativeEvent.actionName==='rename')openPlaceName(place);}} onPress={()=>{void choose(place,field);}} onLongPress={()=>openPlaceName(place)} style={styles.savedChipLabel}>
          <Text numberOfLines={1} style={[text,styles.buttonText,uiMedium]}>{place.nickname||place.name}</Text>
         </Pressable>
         <Pressable accessibilityRole="button" accessibilityLabel={`Unsave ${place.nickname||place.name}`} accessibilityState={{selected:true}} onPress={()=>toggleSaved(place)} style={styles.iconButton}>
          <PlaceIcon icon="bookmark" filled color={dark?'#D1F66E':'#507218'}/>
         </Pressable>
        </View>)}
       </ScrollView>
      </View>}
      {(searchRecents.length>0||editingRecents)&&<>{recentHeading(true,searchRecents.length>0)}<View>{searchRecents.map(p=>placeRow(p))}</View></>}
     </>}
    </>}
    {screen==='summary'&&<>
     <View style={[styles.endpointPair,{borderColor:color.muted}]}>
      {(['from','to'] as const).map(which=><Pressable key={which} accessibilityRole="button" accessibilityLabel={which==='from'?'Edit starting point':'Edit destination'} onPress={()=>openSearch(which)} style={[styles.endpoint,{borderColor:color.border}]}>
       <View style={[styles.endpointDot,{borderColor:which==='from'?color.ink:'#A1C938',backgroundColor:which==='to'?'#C8FF24':glassFill}]}/>
       <Text style={[muted,styles.small]}>{which==='from'?'From':'To'}</Text>
       <Text numberOfLines={2} style={[text,styles.name]}>{(which==='from'?from:to)?.name}</Text>
      </Pressable>)}
     </View>
     <View style={[styles.row,{justifyContent:'space-between'}]}>
      {button('⇅ Swap',()=>{setFrom(to);setTo(from);setFromText(to?.name||'');setToText(from?.name||'');})}
      {button(timeLabel,openTime)}
     </View>
    </>}
    {screen==='time'&&draftPlan&&<>
     <View style={[styles.row,{justifyContent:'space-between'}]}><Text style={[text,styles.subtitle]}>Trip time</Text>{button('Cancel',()=>back())}</View>
     <View style={[styles.segments,{backgroundColor:dark?'#10171280':'#25332119'}]}>
      {PLAN_MODES.map(([value,label])=><Pressable key={value} accessibilityRole="radio" accessibilityLabel={label} accessibilityState={{checked:draftPlan.mode===value}} onPress={()=>{setDraftPlan({...draftPlan,mode:value});setMessage('');}} style={[styles.segment,draftPlan.mode===value&&{backgroundColor:color.card}]}><Text style={[draftPlan.mode===value?text:muted,styles.buttonText]}>{label}</Text></Pressable>)}
     </View>
     {draftPlan.mode!=='now'&&<>
      <View style={styles.row}>
       {button('Today',()=>chooseDay(dayStart(Date.now())))}
       {button('Tomorrow',()=>chooseDay(dayStart(Date.now())+DAY))}
       {button('Pick date',()=>setNativePicker('date'))}
      </View>
      <View style={[styles.row,{justifyContent:'space-between'}]}>
       <Text style={[muted,styles.small,ui]}><Text style={[data]}>{malaysiaClock(draftPlan.at).date}</Text> · Malaysia time</Text>
       <Pressable accessibilityRole="button" accessibilityLabel="Enter exact time" onPress={()=>setNativePicker('time')} hitSlop={6}><Text style={[muted,styles.small]}>Exact time</Text></Pressable>
      </View>
      <View style={[styles.wheelCard,{backgroundColor:dark?'#FFFFFF0D':'#FFFFFF66'}]}>
       <View style={styles.wheelColumns}>
        <TimeWheel values={WHEEL_HOURS} index={hourIndex} onSelect={index=>setWheelPart('hour',index)} dark={dark}/>
        <Text style={[text,styles.wheelColon]}>:</Text>
        <TimeWheel values={WHEEL_MINUTES} index={minuteIndex} onSelect={index=>setWheelPart('minute',index)} dark={dark}/>
        <TimeWheel values={WHEEL_AMPM} index={ampmIndex} onSelect={index=>setWheelPart('ampm',index)} dark={dark}/>
       </View>
       <View style={[styles.row,{justifyContent:'space-between'}]}>
        <Text style={[muted,{fontSize:9,width:56,textAlign:'center'}]}>Hour</Text>
        <Text style={[muted,{fontSize:9,width:56,textAlign:'center'}]}>Minute</Text>
        <Text style={[muted,{fontSize:9,width:56,textAlign:'center'}]}>AM/PM</Text>
       </View>
      </View>
      <Text style={[muted,styles.small,styles.recentHeading]}>Presets</Text>
      <View style={styles.row}>
       {TIME_PRESETS.map(hour=>{const label=`${hour%12||12} ${hour<12?'am':'pm'}`,passed=draftDay===todayStart&&draftDay+hour*3600000<=Date.now(),active=selectedHour===hour&&selectedMinute===0;return <Pressable key={hour} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{disabled:passed,selected:active}} disabled={passed} onPress={()=>applyPreset(hour)} style={[styles.presetChip,{borderColor:active?(dark?'#C8FF24':'#507218'):color.border,backgroundColor:active?(dark?'#C8FF2422':'#50721818'):color.card,opacity:passed?.38:1}]}><Text style={[text,styles.small,active&&{fontWeight:'700',color:dark?'#C8FF24':'#507218'}]}>{label}</Text></Pressable>;})}
      </View>
      {nativePicker&&<DateTimePicker value={new Date(draftPlan.at)} mode={nativePicker} timeZoneName="Asia/Kuala_Lumpur" minimumDate={nativePicker==='date'?new Date(dayStart(Date.now())):undefined} onChange={(event,value)=>{
       setNativePicker(null);
       if(event.type!=='set'||!value)return;
       if(nativePicker==='date')chooseDay(dayStart(value.getTime()));
       else {const at=draftDay+serviceTimestamp(malaysiaClock(value.getTime()).date,malaysiaClock(value.getTime()).time)-dayStart(value.getTime());setDraftPlan({...draftPlan,at});}
      }}/>}
     </>}
    </>}
    {screen==='routes'&&<>
     <View style={styles.routeBar}>
      <View style={styles.routeTabs}>
       {(['fastest','walking','transfers'] as const).map(value=><Pressable key={value} accessibilityRole="button" accessibilityState={{selected:mode===value}} onPress={()=>setMode(value)} hitSlop={4} style={[styles.tab,{borderBottomColor:mode===value?color.ink:'transparent'}]}>
        <Text style={[mode===value?text:muted,styles.small,uiMedium]}>{value==='fastest'?'Fastest':value==='walking'?'Less walking':'Fewer transfers'}</Text>
       </Pressable>)}
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel={timeLabel} onPress={openTime} hitSlop={8} style={[styles.timeChip,{borderColor:color.border}]}>
       <Text numberOfLines={1} style={[text,styles.timeChipText,{color:color.muted},uiMedium]}>{timeLabel}</Text>
      </Pressable>
     </View>
     {busy&&<View style={styles.row}><ActivityIndicator color={color.ink}/><Text style={[muted,styles.small]}>Comparing transit options…</Text></View>}
     {!busy&&sorted.length>0&&<View>{sorted.map((journey,i)=>routeResultRow(journey,i))}</View>}
     {!busy&&button('Refresh routes',()=>{void search();},false,false,true)}
     {!busy&&!results.length&&button('Compare in web planner',webPlanner,false,false,true)}
    </>}
    {screen==='details'&&selected&&<>
     <View style={[styles.detailsSummary,{backgroundColor:dark?'#FFFFFF08':'#F6F8F1'}]}>
      <View style={[styles.row,{justifyContent:'space-between'}]}><Text style={[text,styles.duration]}>{conflict?'Time needs review':<>≈ <Text style={data}>{selected.total_minutes}</Text> min</>}</Text>{!conflict&&<Text style={[muted,styles.small,ui]}>Arrive <Text style={data}>{displayTime(selected.destinationTime)}</Text></Text>}</View>
      {badge(selected)}
      <Text style={[conflict?text:muted,styles.small,conflict&&{color:tone.warning}]}>{conflict?`Checked walking: ${walkingTiming(selected,currentPreview?.data||null).minutes} min — timetable ETA is not valid`:`${selected.walk_minutes} min ${selected.provider==='google'?'':'approximate '}walking · ${selected.transfers} transfers · estimates, not live arrivals`}</Text>
     </View>
     {currentPreview?.loading&&<View style={styles.row}><ActivityIndicator color={color.ink}/><Text style={[muted,styles.small]}>Checking walking paths…</Text></View>}
     <View style={[styles.timelineCard,{backgroundColor:dark?'#FFFFFF08':'#00000005'}]}>
      <Text style={[muted,styles.small,styles.recentHeading]}>Journey steps</Text>
      <View style={styles.timeline}>
       {legs.map((leg,i)=>{const last=i===legs.length-1,filled=leg.kind!=='walk',tint=timelineColor(leg.color),ink=filled?routeInk(tint):tint;return <View key={i} style={styles.timelineRow}>
        <View style={styles.timelineRail}>
         <View style={[styles.timelineDot,{backgroundColor:filled?tint:color.card,borderColor:tint}]}><Text style={{...data,fontSize:9,fontWeight:'700',color:filled?ink:tint}}>{i+1}</Text></View>
         {!last&&<View style={[styles.timelineLine,{backgroundColor:tint}]}/>}
        </View>
        <View style={styles.timelineBody}>
         {leg.kind==='wait'&&leg.route?<View style={[styles.row,{gap:6}]}><Text style={[text,styles.name]}>Board</Text><View style={[styles.badge,{backgroundColor:tint}]}><PlaceIcon icon={leg.mode||'rail'} color={ink} size={12}/><Text style={[text,styles.small,{color:ink},data]}>{leg.route}</Text></View></View>:<Text style={[text,styles.name]}>{leg.kind==='walk'&&leg.targetName?<>Walk to <Text style={{color:tint}}>{leg.targetName}</Text></>:leg.kind==='ride'&&leg.targetName?<>Get off at <Text style={{color:tint}}>{leg.targetName}</Text></>:leg.title}</Text>}
         <Text style={[muted,styles.small]}>{leg.detail}</Text>
        </View>
       </View>;})}
      </View>
     </View>
     {blocked&&<Text accessibilityLiveRegion="polite" style={[text,styles.small]}>{blocked}</Text>}
     {blocked&&button('Refresh routes',()=>{void search();})}
     {blocked&&button('Compare in web planner',webPlanner)}
     {currentPreview?.data?.walks.some(w=>w.status==='routed')&&<Text style={[muted,styles.small]}>Walking: © OpenStreetMap contributors{currentPreview.data.walks.some(w=>w.provider==='openrouteservice')?' · openrouteservice by HeiGIT':''}</Text>}
     {button('Compare other routes',()=>{transition('routes');setPanelExpanded(false);})}
    </>}
    {guiding&&selected&&activeLeg&&<><View style={[styles.row,{justifyContent:'space-between'}]}><Text style={[muted,styles.small]}>Step {legIndex+1} of {legs.length}</Text>{button(expanded?'Hide overview':'Journey overview',()=>setPanelExpanded(v=>!v))}</View><Text style={[text,styles.title]}>{activeLeg.title}</Text><Text style={[muted,styles.small]}>{activeLeg.detail}</Text>{metres!==null&&<Text style={[text,styles.name]}>{metres<1000?`${metres} m`:`${(metres/1000).toFixed(1)} km`} away · straight-line GPS distance</Text>}{metres!==null&&metres<=25&&activeLeg.kind==='walk'&&<Text style={[text,styles.small]}>You are here · confirm, or it advances on the next GPS fix</Text>}{ride&&<Text style={[text,styles.name]}>{ride.stopsToExit<=0?'You are at your stop · get off now':`${ride.stopsToExit} stop${ride.stopsToExit===1?'':'s'} to ${activeLeg.stops?.at(-1)?.name||'your stop'}${ride.next?` · next ${ride.next.name}`:''}`}</Text>}<Text style={[muted,styles.small]}>{fix&&now-fix.timestamp>30000?'GPS is stale · confirm steps manually':guideMessage||'Confirm each step manually'} · remaining time is estimated</Text><View style={[styles.track,{backgroundColor:color.border}]}><View style={{height:5,width:`${legIndex/legs.length*100}%`,backgroundColor:'#739900'}}/></View>{expanded&&legs.map((leg,i)=><Text key={i} style={[i===legIndex?text:muted,styles.small]}>{i<legIndex?'✓':i===legIndex?'›':'·'} {leg.title}</Text>)}</>}
    {screen==='complete'&&<><Text style={[muted,styles.small]}>Journey complete</Text><Text style={[text,styles.title]}>You’ve arrived.</Text><Text style={[text,styles.name]}>{to?.name}</Text></>}{!!message&&<Text accessibilityLiveRegion="polite" style={[text,styles.small]}>{message}</Text>}
   </ScrollView>
   {(screen==='routes'&&selected&&!busy||screen==='details'&&selected||guiding||screen==='complete'||screen==='summary'||screen==='time')&&<View style={[styles.footer,{borderColor:color.border,width:'100%',maxWidth:contentMax,alignSelf:'center'}]}>{screen==='summary'&&button('See routes',()=>{void search();},true)}{screen==='time'&&draftPlan&&button(draftPlan.mode==='now'?'Set leave now':`Set ${draftPlan.mode==='depart_at'?'departure at':'arrival by'} ${displayTime(draftPlan.at)}`,applyTime,true,draftPlan.mode!=='now'&&draftPlan.at<=Date.now())}{screen==='routes'&&button('View selected route',()=>{transition('details');setPanelExpanded(false);},true,false,true)}{screen==='details'&&<View style={{gap:8}}>{blocked&&<Text accessibilityLiveRegion="polite" style={[muted,styles.small]}>{blocked}</Text>}{!blocked&&walkWarning&&<Text accessibilityLiveRegion="polite" style={[muted,styles.small]}>{walkWarning} Start will use the approximate walk.</Text>}<View style={styles.row}><View style={{flex:1}}>{button('Start journey',start,true,!!blocked)}</View>{blocked&&<View>{button('Refresh',()=>{void search();})}</View>}</View></View>}{guiding&&<View style={styles.row}><View>{button('End',()=>transition('end'))}</View><View style={{flex:1}}>{button(activeLeg?.confirm||'Continue',advance,true,screen==='end')}</View></View>}{screen==='complete'&&button('Done',()=>{transition('home');setPanelExpanded(false);setSelected(null);setPreview(null);},true)}</View>}
  </KeyboardAvoidingView>
  {screen==='home'&&nearby&&homeFix&&<Pressable accessibilityRole="button" accessibilityLabel={`${nearby.name}, ${nearby.minutes===null?'next arrival unavailable':`next arrival in ${nearby.minutes} minutes`}. Plan from current location`} onPress={()=>{const origin:Place={id:'current',name:'Current location',lat:homeFix.coords.latitude,lng:homeFix.coords.longitude,kind:'location'};setFrom(origin);setFromText(origin.name);setMessage('');openSearch('to');}} style={[styles.nearbyPill,{bottom:sheetHeight+insets.bottom+10,backgroundColor:dark?'#202620':'#FFFFFF',borderColor:color.border}]}>
   <View style={[styles.nearbyIcon,{backgroundColor:color.bg}]}><PlaceIcon icon={nearby.agency==='rapid-rail-kl'?'rail':'bus'} color={color.ink} size={18}/></View>
   <View style={{flex:1,minWidth:0}}>
    <Text style={[muted,styles.resultMeta]}>Nearby stop</Text>
    <Text numberOfLines={1} style={[text,styles.name]}>{nearby.name}</Text>
   </View>
   <Text style={[text,styles.resultArrival]}>{nearby.minutes===null?'No service':`${nearby.minutes} min`}</Text>
   <Text style={[muted,{fontSize:18}]}>›</Text>
  </Pressable>}
  {namingPlace&&<Modal transparent animationType="fade" onRequestClose={()=>setNamingPlace(null)}>
   <KeyboardAvoidingView behavior={Platform.OS==='ios'?'padding':undefined} style={[styles.dialogBackdrop,{backgroundColor:'#0006'}]}>
    <View accessibilityViewIsModal style={[styles.dialog,{backgroundColor:color.card}]}>
     <Text style={[text,styles.title]}>{saved.some(item=>item.id===namingPlace.id)?'Rename saved place':'Save place'}</Text>
     <Text numberOfLines={2} style={[muted,styles.small]}>{namingPlace.name}</Text>
     <TextInput accessibilityLabel="Saved place name" placeholder="Optional name, e.g. Home" placeholderTextColor={color.muted} value={nickname} onChangeText={setNickname} maxLength={48} autoCorrect={false} returnKeyType="done" onSubmitEditing={saveNamedPlace} style={[text,styles.inputBox,{backgroundColor:color.bg,minHeight:46}]}/>
     <View style={[styles.row,{justifyContent:'flex-end'}]}>{button('Cancel',()=>setNamingPlace(null))}{button('Save place',saveNamedPlace,true)}</View>
    </View>
   </KeyboardAvoidingView>
  </Modal>}
  {screen==='end'&&<View style={[styles.dialogBackdrop,{backgroundColor:'#0006'}]}><View style={[styles.dialog,{backgroundColor:color.card}]}><Text style={[text,styles.title]}>End this journey?</Text><Text style={[muted,styles.small]}>Your selected route and destination will stay ready.</Text>{button('Keep navigating',()=>transition('navigation'))}{button('End journey',()=>{transition('routes');setPanelExpanded(false);},true)}</View></View>}
 </View></SafeAreaView>;
}
const styles=StyleSheet.create({compactContent:{gap:6,paddingBottom:10},recentHeading:{fontWeight:'700',paddingTop:4},placeIcon:{width:32,height:32,borderRadius:9,alignItems:'center',justifyContent:'center'},savedChip:{flexDirection:'row',alignItems:'center',borderRadius:12},savedChipLabel:{minHeight:44,maxWidth:180,justifyContent:'center',paddingLeft:12},homeLogo:{position:'absolute',left:16,top:12,width:48,height:48,borderRadius:24,backgroundColor:'#23462D',alignItems:'center',justifyContent:'center',elevation:3,shadowOpacity:.14,shadowRadius:8},homeLogoBadge:{position:'absolute',right:-2,bottom:-2,width:22,height:22,borderRadius:11,borderWidth:1,alignItems:'center',justifyContent:'center'},endpointPair:{marginLeft:8,borderLeftWidth:1},endpoint:{marginLeft:14,minHeight:52,borderBottomWidth:1,justifyContent:'center'},endpointDot:{position:'absolute',left:-20,top:21,width:10,height:10,borderRadius:5,borderWidth:1},segments:{flexDirection:'row',padding:3,borderRadius:40},segment:{flex:1,minHeight:44,justifyContent:'center',alignItems:'center',borderRadius:40},wheelCard:{borderRadius:18,paddingVertical:10,paddingHorizontal:10,gap:4},wheelColumns:{flexDirection:'row',alignItems:'center',justifyContent:'center',gap:4},wheelColon:{fontSize:18,fontWeight:'700',lineHeight:24},presetChip:{minHeight:40,justifyContent:'center',borderWidth:1,borderRadius:14,paddingHorizontal:12},detailsSummary:{borderRadius:16,padding:12,gap:8},timelineCard:{borderRadius:16,padding:12,gap:8},timeline:{paddingTop:2},timelineRow:{flexDirection:'row',gap:12},timelineRail:{width:22,alignItems:'center'},timelineDot:{width:20,height:20,borderRadius:10,borderWidth:1.5,alignItems:'center',justifyContent:'center'},timelineLine:{width:2,flex:1,minHeight:16,marginVertical:2},timelineBody:{flex:1,minWidth:0,gap:2,paddingBottom:14},top:{position:'absolute',top:12,left:14,right:14},searchBar:{borderRadius:24,padding:12,minHeight:56,flexDirection:'row',alignItems:'center',gap:12,elevation:3,shadowOpacity:.08,shadowRadius:8},sheet:{position:'absolute',bottom:0,left:0,right:0,borderTopLeftRadius:26,borderTopRightRadius:26,overflow:'hidden'},grip:{height:26,alignItems:'center',justifyContent:'center'},gripLine:{width:32,height:4,borderRadius:4},content:{padding:18,paddingTop:4,gap:12,paddingBottom:24},footer:{padding:14,borderTopWidth:1},row:{flexDirection:'row',alignItems:'center',flexWrap:'wrap',gap:8},title:{fontSize:20,fontWeight:'700'},subtitle:{fontSize:16,fontWeight:'600'},name:{fontSize:13,lineHeight:21,fontWeight:'500'},small:{fontSize:11,lineHeight:18},duration:{fontSize:26,fontWeight:'700'},button:{minHeight:46,borderRadius:14,borderWidth:1,paddingVertical:11,paddingHorizontal:14,justifyContent:'center',alignItems:'center'},buttonText:{fontSize:12,fontWeight:'600'},inputBox:{borderRadius:16,paddingHorizontal:12},inputRow:{flexDirection:'row',alignItems:'center',minHeight:46,gap:8},label:{fontSize:11,width:34},input:{fontSize:15,minHeight:46,flex:1,minWidth:0},iconButton:{minWidth:44,minHeight:44,alignItems:'center',justifyContent:'center'},place:{borderBottomWidth:1,flexDirection:'row',alignItems:'center'},placeMain:{flex:1,minHeight:47,flexDirection:'row',alignItems:'center',gap:10},tab:{borderBottomWidth:2,paddingVertical:8,paddingHorizontal:3},menuGuest:{borderRadius:14,borderWidth:1,paddingVertical:10,paddingHorizontal:12,gap:2},menuProfile:{alignItems:'flex-start',gap:2,paddingTop:2,paddingBottom:4},menuAvatar:{width:58,height:58,borderRadius:29,alignItems:'center',justifyContent:'center',marginBottom:8},menuName:{fontSize:17,fontWeight:'700'},menuDivider:{height:1,marginVertical:8},menuGroup:{borderRadius:14,borderWidth:1,overflow:'hidden'},menuRow:{minHeight:50,flexDirection:'row',alignItems:'center',gap:14,paddingHorizontal:10,borderRadius:14},menuLabel:{fontSize:15,fontWeight:'500',flex:1},routeBar:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',flexWrap:'wrap',gap:6},routeTabs:{flexDirection:'row',alignItems:'center',gap:10},timeChip:{marginLeft:'auto',maxWidth:'52%',minHeight:32,justifyContent:'center',borderWidth:1,borderRadius:16,paddingHorizontal:8},timeChipText:{fontSize:10,lineHeight:14,fontWeight:'600'},resultRow:{gap:5,paddingVertical:10,paddingHorizontal:10,borderWidth:1,borderRadius:14,marginBottom:6},resultHead:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8},resultHeadMain:{flex:1,minWidth:0,flexDirection:'row',alignItems:'center',flexWrap:'wrap',columnGap:8,rowGap:2},resultDurationValue:{flexDirection:'row',alignItems:'baseline',columnGap:3},resultUnit:{fontSize:11,lineHeight:15},resultMinutes:{fontSize:19,fontWeight:'700',lineHeight:23},resultArrival:{fontSize:12,fontWeight:'600',lineHeight:16},resultMeta:{fontSize:11,lineHeight:15},walkMeta:{flexDirection:'row',alignItems:'center',gap:4},resultWarning:{fontSize:11,fontWeight:'700',lineHeight:14},resultSelected:{fontSize:10,fontWeight:'700',lineHeight:15,flexShrink:0},resultBadges:{flexDirection:'row',flexWrap:'wrap',gap:5},resultLeg:{maxWidth:'100%',minWidth:0,flexDirection:'row',alignItems:'center',gap:5},resultBadge:{flexShrink:1,flexDirection:'row',alignItems:'center',gap:3,borderRadius:5,paddingHorizontal:5,paddingVertical:2},badge:{flexDirection:'row',alignItems:'center',gap:4,paddingVertical:5,paddingHorizontal:8,borderRadius:7},leg:{borderLeftWidth:2,paddingLeft:16,paddingBottom:8,gap:4},track:{height:5,borderRadius:5,overflow:'hidden',marginVertical:8},dialogBackdrop:{position:'absolute',inset:0,justifyContent:'center',padding:24},nearbyPill:{position:'absolute',left:14,right:74,flexDirection:'row',alignItems:'center',gap:10,paddingVertical:9,paddingHorizontal:12,borderWidth:1,borderRadius:18,elevation:4,shadowOpacity:.14,shadowRadius:10},nearbyIcon:{width:34,height:34,borderRadius:17,alignItems:'center',justifyContent:'center'},dialog:{padding:22,borderRadius:24,gap:16}});
