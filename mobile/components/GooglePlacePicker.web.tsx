import { Linking, Pressable, Text, View } from 'react-native';
import { pickerUrl } from '../lib/google-place-picker';
import type { GooglePlacePickerProps } from './GooglePlacePicker';
export function GooglePlacePicker({request,onClose}:GooglePlacePickerProps){
  return <View style={{padding:24,gap:16}}><Text>Google place selection is available in the Android/iOS app.</Text><Pressable onPress={()=>{void Linking.openURL(pickerUrl(request,process.env.EXPO_PUBLIC_API_URL));}}><Text>Open Google place search</Text></Pressable><Pressable onPress={onClose}><Text>Back</Text></Pressable></View>;
}
