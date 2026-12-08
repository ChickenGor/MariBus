import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import { pickerSelection, pickerUrl, type GooglePickerRequest } from '../lib/google-place-picker';
import type { Place } from '../lib/journeys';

export type GooglePlacePickerProps={request:GooglePickerRequest;onSelect:(place:Place)=>void;onClose:()=>void};
export function GooglePlacePicker({request,onSelect,onClose}:GooglePlacePickerProps){
  const [error,setError]=useState(''),[loading,setLoading]=useState(true),[attempt,setAttempt]=useState(0);
  const requestId=`${request.requestId}-${attempt}`,url=pickerUrl({...request,requestId},process.env.EXPO_PUBLIC_API_URL),current=useRef(true),accepting=useRef(true),latestUrl=useRef(url),timer=useRef<ReturnType<typeof setTimeout>|null>(null);
  latestUrl.current=url;
  useEffect(()=>{current.current=true;return()=>{current.current=false;};},[]);
  useEffect(()=>{timer.current=setTimeout(()=>{if(current.current){accepting.current=false;setLoading(false);setError('Google places timed out. Check your connection and retry.');}},25000);return()=>{if(timer.current)clearTimeout(timer.current);};},[attempt,url]);
  function stopLoading(){if(timer.current)clearTimeout(timer.current);if(current.current)setLoading(false);}
  function close(){current.current=false;onClose();}
  return <SafeAreaView style={styles.screen}>
    <View style={styles.header}><Pressable accessibilityRole="button" style={styles.button} onPress={close}><Text>‹ Back</Text></Pressable><Text style={styles.title}>Google places</Text></View>
    {loading&&<ActivityIndicator style={{padding:8}} color="#315900"/>}
    {!!error&&<View style={{padding:16,gap:10}}><Text accessibilityLiveRegion="polite">{error}</Text><Pressable accessibilityRole="button" style={styles.button} onPress={()=>{accepting.current=true;setError('');setLoading(true);setAttempt(n=>n+1);}}><Text>Retry</Text></Pressable></View>}
    {!error&&<WebView key={attempt} source={{uri:url}} style={{flex:1}} originWhitelist={['https://*','http://localhost:*','http://127.0.0.1:*','http://10.0.2.2:*']}
      incognito cacheEnabled={false} sharedCookiesEnabled={false} thirdPartyCookiesEnabled={false} javaScriptCanOpenWindowsAutomatically={false} setSupportMultipleWindows
      onLoadEnd={stopLoading}
      onError={()=>{if(current.current){accepting.current=false;stopLoading();setError('Google places could not load. Check your connection and retry.');}}}
      onHttpError={event=>{if(current.current&&event.nativeEvent.url===url){accepting.current=false;stopLoading();setError('The Google place picker is unavailable. The latest backend page may need deployment.');}}}
      onShouldStartLoadWithRequest={navigation=>{
        if(navigation.isTopFrame===false)return true;
        return navigation.url===url||navigation.url==='about:blank';
      }}
      onOpenWindow={event=>{const target=event.nativeEvent.targetUrl;try{if(new URL(target).protocol==='https:')void Linking.openURL(target).catch(()=>{});}catch{}}}
      onMessage={event=>{if(!current.current||!accepting.current||latestUrl.current!==url)return;const place=pickerSelection(event.nativeEvent.data,event.nativeEvent.url,url,requestId);if(place){current.current=false;onSelect(place);}}}
    />}
  </SafeAreaView>;
}
const styles=StyleSheet.create({screen:{flex:1,backgroundColor:'#F7F8F4'},header:{padding:12,flexDirection:'row',alignItems:'center',gap:16},title:{fontSize:18,fontWeight:'700'},button:{minHeight:48,padding:12,borderWidth:1,borderColor:'#CBD3C7',borderRadius:12,justifyContent:'center'}});
