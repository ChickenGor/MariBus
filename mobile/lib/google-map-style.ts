import type { MapStyleElement } from 'react-native-maps';
export function googleMapStyle(dark=false):MapStyleElement[]{return [
 {elementType:'geometry',stylers:[{color:dark?'#262C28':'#E8EBE8'}]},
 {elementType:'labels.text.fill',stylers:[{color:dark?'#C2CAC3':'#68716B'}]},
 {elementType:'labels.text.stroke',stylers:[{color:dark?'#262C28':'#F4F5F2'}]},
 {featureType:'road',elementType:'geometry',stylers:[{color:dark?'#465048':'#FFFFFF'}]},
 {featureType:'road',elementType:'geometry.stroke',stylers:[{color:dark?'#353D36':'#DDE2DC'}]},
 {featureType:'road',elementType:'labels.icon',stylers:[{visibility:'off'}]},
 {featureType:'poi',elementType:'labels',stylers:[{visibility:'off'}]},
 {featureType:'transit',elementType:'labels',stylers:[{visibility:'off'}]},
 {featureType:'water',elementType:'geometry',stylers:[{color:dark?'#243337':'#D9E5E6'}]},
 {featureType:'landscape.natural',elementType:'geometry',stylers:[{color:dark?'#28372D':'#E4EBDF'}]}
];}
