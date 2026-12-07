import { Link } from 'expo-router';
import { Text, View } from 'react-native';

export default function NativeMapNotice() {
  return <View style={{ padding: 24, gap: 16 }}><Text>MapLibre trial requires an Android or iOS development build. It is not available in Expo Go or this web preview.</Text><Link href="/">Back to mobile starter</Link></View>;
}
