import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { useCallback, useState } from 'react';
import { useColorScheme, View } from 'react-native';
import { AnimatedSplash } from '../components/AnimatedSplash';

void SplashScreen.preventAutoHideAsync().catch(() => {});

export default function RootLayout() {
  const dark = useColorScheme() === 'dark';
  const [starting, setStarting] = useState(true);
  const finish = useCallback(() => setStarting(false), []);
  const ready = useCallback(() => { void SplashScreen.hideAsync().catch(() => {}); }, []);
  return <View style={{ flex: 1, backgroundColor: '#080A08' }}>
    <StatusBar style={starting || dark ? 'light' : 'dark'} />
    <View style={{ flex: 1 }} pointerEvents={starting ? 'none' : 'auto'} accessibilityElementsHidden={starting} importantForAccessibility={starting ? 'no-hide-descendants' : 'auto'}>
      <Stack screenOptions={{ headerShown: false }} />
    </View>
    {starting && <AnimatedSplash onReady={ready} onFinish={finish} />}
  </View>;
}
