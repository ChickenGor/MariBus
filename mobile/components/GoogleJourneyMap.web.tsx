import { Pressable, Text, View } from 'react-native';
import type { JourneyMapProps } from '../lib/selected-map';
export function GoogleJourneyMap({onClose}:JourneyMapProps){return <View style={{padding:24,gap:16}}><Text>The selected journey map is available in the native Android/iOS app.</Text><Pressable accessibilityRole="button" onPress={onClose}><Text>Back to routes</Text></Pressable></View>;}
