import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, Text, View, useColorScheme } from 'react-native';
import { WebView } from 'react-native-webview';
import { pickerSelection, pickerSource, pickerUrl } from '../lib/google-place-picker';
import type { Place } from '../lib/journeys';
export type InlineGooglePlacesProps={query:string;field:'from'|'to';onSelect:(place:Place)=>void;darkMode?:boolean};
// Keep one SDK document while typing; each query has a separate acceptance token.
export function InlineGooglePlaces({query,field,onSelect,darkMode}:InlineGooglePlacesProps){
 const system=useColorScheme(),dark=darkMode??system==='dark';
 const web=useRef<WebView<{}>>(null),[attempt,setAttempt]=useState(0),[error,setError]=useState(''),[loading,setLoading]=useState(true),[height,setHeight]=useState(220),[ready,setReady]=useState(false);
 const session=useRef(`${Date.now()}-${Math.random().toString(36).slice(2)}`),sequence=useRef(0),current=useRef(true),loaded=useRef(false),accepted=useRef(false),active=useRef('');
 const latest=useRef({query,field});latest.current={query,field};
 const url=pickerUrl({query:'',autocomplete:true,requestId:`inline-${session.current}-${attempt}`,field},process.env.EXPO_PUBLIC_API_URL)+'&inline=1&theme='+(dark?'dark':'light');
 const expectedUrl=useRef(url);expectedUrl.current=url;
 const timer=useRef<ReturnType<typeof setTimeout>|null>(null),pending=useRef<{query:string;requestId:string}|null>(null);
 function clearTimer(){if(timer.current)clearTimeout(timer.current);}
 function inject(){if(loaded.current&&pending.current)web.current?.injectJavaScript(`window.mariBusSetQuery?.(${JSON.stringify(pending.current)});true;`);}
 useEffect(()=>{current.current=true;return()=>{current.current=false;clearTimer();};},[]);
 useEffect(()=>{
   const token=`${session.current}-${++sequence.current}`;active.current=token;accepted.current=false;pending.current=null;setError('');setLoading(true);
   clearTimer();
   const debounce=setTimeout(()=>{if(!current.current)return;pending.current={query:query.trim(),requestId:token};inject();},650);
   timer.current=setTimeout(()=>{if(current.current&&active.current===token){active.current='';setLoading(false);setError('Place search is unavailable. Please retry.');}},25000);
   return()=>{clearTimeout(debounce);clearTimer();active.current='';};
 },[query,field,attempt,dark]);
 function retry(){loaded.current=false;setReady(false);setAttempt(n=>n+1);}
 return <View style={{gap:4}}>
  {loading&&<ActivityIndicator accessibilityLabel="Searching places" color="#739900"/>}
  {!!error&&<View style={{gap:8}}><Text style={{fontFamily:'JetBrainsMono',color:dark?'#F5F7F1':'#172017'}} accessibilityLiveRegion="polite">{error}</Text><Pressable accessibilityRole="button" onPress={retry} style={{minHeight:44,padding:10}}><Text style={{fontFamily:'JetBrainsMono',color:dark?'#F5F7F1':'#172017'}}>Retry places</Text></Pressable></View>}
  {!error&&<WebView<{}> ref={web} key={attempt} source={{uri:url}} containerStyle={{height,flex:0,opacity:ready?1:0}} style={{height,backgroundColor:'transparent'}} scrollEnabled={false} nestedScrollEnabled originWhitelist={['https://*','http://localhost:*','http://127.0.0.1:*','http://10.0.2.2:*']} incognito cacheEnabled={false} sharedCookiesEnabled={false} thirdPartyCookiesEnabled={false} javaScriptCanOpenWindowsAutomatically={false} setSupportMultipleWindows
    onLoadEnd={()=>{loaded.current=true;inject();}}
    onError={()=>{if(current.current){active.current='';clearTimer();setLoading(false);setError('Place search could not load. Please retry.');}}}
    onHttpError={event=>{if(current.current&&event.nativeEvent.url===url){active.current='';clearTimer();setLoading(false);setError('Place search needs the latest website deployment.');}}}
    onShouldStartLoadWithRequest={n=>n.isTopFrame===false||n.url===url||n.url==='about:blank'}
    onOpenWindow={e=>{try{if(new URL(e.nativeEvent.targetUrl).protocol==='https:')void Linking.openURL(e.nativeEvent.targetUrl).catch(()=>{});}catch{}}}
    onMessage={event=>{
      if(!current.current||expectedUrl.current!==url||!pickerSource(event.nativeEvent.url,url)||event.nativeEvent.data.length>4096)return;
      let value;try{value=JSON.parse(event.nativeEvent.data);}catch{return;}
      if(value.requestId!==active.current||!active.current)return;
      if(value.type==='google-inline-ready'){setReady(true);return;}
      if(value.type==='google-height'){if(Number.isFinite(value.height)&&value.height>=40&&value.height<=1600)setHeight(Math.ceil(value.height));return;}
      if(value.type==='google-status'&&['loaded','error'].includes(value.status)){clearTimer();setLoading(false);if(value.status==='error'){active.current='';setError('Google places could not load. Please retry.');}return;}
      const place=pickerSelection(event.nativeEvent.data,event.nativeEvent.url,url,active.current);
      if(place&&!accepted.current&&latest.current.query===query&&latest.current.field===field){accepted.current=true;active.current='';clearTimer();onSelect(place);}
    }}
  />}
 </View>;
}
