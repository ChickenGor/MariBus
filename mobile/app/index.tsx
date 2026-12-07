import { useFonts } from 'expo-font';
import { Link } from 'expo-router';
import { StyleSheet, Text, useColorScheme, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function MobilePreview() {
  const dark = useColorScheme() === 'dark';
  const [loaded] = useFonts({ JetBrainsMono: require('../assets/JetBrainsMono.ttf') });
  const text = { color: dark ? '#f5f5f3' : '#141414', fontFamily: loaded ? 'JetBrainsMono' : undefined };
  return <SafeAreaView style={[styles.screen, { backgroundColor: dark ? '#151515' : '#ffffff' }]}>
    <View style={styles.content}>
      <Text style={[text, styles.title]}>MariBus</Text>
      <Text style={[text, styles.copy]}>Native map preview</Text>
      <Text style={[text, styles.copy]}>Explore Puchong station labels, a saved walking bridge and your phone’s location.</Text>
      <Link href="/map-prototype" style={[styles.link, text]}>Open OSM map →</Link>
      <Link href="https://mari-bus.vercel.app" style={[styles.link, text]}>Compare with current web app</Link>
      <Text style={[text, styles.note]}>The OSM preview uses no Google Maps key. The original native Google screen is kept separately for configured development builds.</Text>
    </View>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1 }, content: { padding: 24, gap: 16 }, title: { fontSize: 30, fontWeight: '700' },
  copy: { fontSize: 14, lineHeight: 23 }, link: { minHeight: 52, paddingVertical: 16, fontSize: 14, textDecorationLine: 'underline' }, note: { fontSize: 11, lineHeight: 18, opacity: .7 },
});
