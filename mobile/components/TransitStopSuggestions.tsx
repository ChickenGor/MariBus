import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { apiRequest, stopSearchQuery, stopSuggestions, type Place } from '../lib/journeys';
import { PlaceIcon } from './PlaceRowContent';

const agencies=['rapid-rail-kl','ktmb','rapid-bus-kl'] as const;
type Suggestion = ReturnType<typeof stopSuggestions>[number];

export function TransitStopSuggestions({query,dark,onSelect}:{query:string;dark:boolean;onSelect:(place:Place)=>void}){
 const [result,setResult]=useState<{query:string;rows:Suggestion[]}|null>(null);
 const term=query.trim().replace(/[%_]/g,' ').replace(/\s+/g,' ').trim().slice(0,100);
 useEffect(()=>{
  setResult(null);
  if(term.length<3)return;
  const controller=new AbortController();
  const start=setTimeout(()=>{
   void Promise.allSettled(agencies.map(async agency=>{
    const q=stopSearchQuery(term,agency);
    if(q.length<2)return [];
    const response=await apiRequest('/api/stops',{agency,q,limit:'5'},controller.signal,process.env.EXPO_PUBLIC_API_URL);
    return stopSuggestions(response.data,agency);
   })).then(responses=>{
    if(controller.signal.aborted)return;
    const rows=responses.flatMap(response=>response.status==='fulfilled'?response.value:[]);
    const unique=new Map<string,Suggestion>();
    for(const row of rows){
     const key=`${row.place.kind}:${row.place.name.toLowerCase()}:${row.place.lat.toFixed(3)}:${row.place.lng.toFixed(3)}`;
     if(!unique.has(key))unique.set(key,row);
    }
    setResult({query:term,rows:[...unique.values()].slice(0,3)});
   });
  },300);
  const timeout=setTimeout(()=>controller.abort(),5000);
  return()=>{clearTimeout(start);clearTimeout(timeout);controller.abort();};
 },[term]);
 if(result?.query!==term||!result.rows.length)return null;
 const ink=dark?'#F5F7F1':'#172017',muted=dark?'#BFC9BF':'#4B574D';
 return <View>
  <Text accessibilityRole="header" style={[styles.heading,{color:muted}]}>Stations &amp; stops</Text>
  {result.rows.map(({place,detail})=><Pressable key={place.id} accessibilityRole="button" accessibilityLabel={`${place.name}, ${detail}`} onPress={()=>onSelect(place)} style={[styles.row,{borderColor:dark?'#404A40':'#D6DED2'}]}>
   <View style={[styles.icon,{backgroundColor:dark?'#303930':'#F0F2EF'}]}><PlaceIcon icon={place.kind==='rail'?'rail':'bus'} color={muted}/></View>
   <View style={{flex:1,minWidth:0}}>
    <Text numberOfLines={2} style={[styles.title,{color:ink}]}>{place.name}</Text>
    <Text numberOfLines={1} style={[styles.detail,{color:muted}]}>{detail}</Text>
   </View>
  </Pressable>)}
 </View>;
}

const styles=StyleSheet.create({
 heading:{fontFamily:'JetBrainsMono',fontSize:11,fontWeight:'700',paddingVertical:4},
 row:{minHeight:52,paddingVertical:6,paddingHorizontal:8,borderBottomWidth:1,flexDirection:'row',gap:10,alignItems:'center'},
 icon:{width:32,height:32,borderRadius:9,alignItems:'center',justifyContent:'center'},
 title:{fontFamily:'JetBrainsMono',fontSize:14,fontWeight:'600'},
 detail:{fontFamily:'JetBrainsMono',fontSize:12},
});
