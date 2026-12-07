import { Camera, GeoJSONSource, Layer, Map, type CameraRef } from '@maplibre/maplibre-react-native';
import { useFonts } from 'expo-font';
import * as Location from 'expo-location';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Linking, Pressable, ScrollView, StyleSheet, Text, useColorScheme, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { FeatureCollection } from 'geojson';
import trialData from '../assets/puchong-map-trial.json';
import { accuracyArea, mapStyleUrl, usableFix, type TrialFix } from '../lib/map-trial';

const trial = trialData as FeatureCollection;
const styleUrl = mapStyleUrl(process.env.EXPO_PUBLIC_MAP_STYLE_URL);

export default function MapPrototype() {
  const dark = useColorScheme() === 'dark';
  const [fontsLoaded] = useFonts({ JetBrainsMono: require('../assets/JetBrainsMono.ttf') });
  const camera = useRef<CameraRef>(null);
  const ready = useRef(false);
  const active = useRef(false), revision = useRef(0), centerNextFix = useRef(false);
  const watcher = useRef<Location.LocationSubscription | null>(null);
  const fixTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef<TrialFix | null>(null);
  const [fix, setFix] = useState<TrialFix | null>(null);
  const [clock, setClock] = useState(Date.now());
  const [locating, setLocating] = useState(false), [tracking, setTracking] = useState(false);
  const [settingsNeeded, setSettingsNeeded] = useState(false);
  const [gpsMessage, setGpsMessage] = useState('Tap My location to start foreground GPS.');
  const [mapReady, setMapReady] = useState(false), [mapFailed, setMapFailed] = useState(false), [mapKey, setMapKey] = useState(0);
  const [showWalking, setShowWalking] = useState(true);
  const text = [styles.text, { color: dark ? '#f5f5f3' : '#141414', fontFamily: fontsLoaded ? 'JetBrainsMono' : undefined }];
  const surface = { backgroundColor: dark ? '#151515' : '#ffffff' };

  const stopGps = useCallback(() => {
    revision.current++;
    watcher.current?.remove(); watcher.current = null;
    if (fixTimeout.current) clearTimeout(fixTimeout.current);
    fixTimeout.current = null;
  }, []);

  useFocusEffect(useCallback(() => {
    active.current = true;
    return () => { active.current = false; stopGps(); };
  }, [stopGps]));

  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'background') {
        stopGps(); setLocating(false); setTracking(false);
        setGpsMessage('GPS paused. Tap My location when you return.');
      }
    });
    return () => subscription.remove();
  }, [stopGps]);

  useEffect(() => {
    if (mapReady || mapFailed) return;
    const timeout = setTimeout(() => setMapFailed(true), 20_000);
    return () => clearTimeout(timeout);
  }, [mapReady, mapFailed, mapKey]);

  useEffect(() => {
    const timer = setInterval(() => setClock(Date.now()), 10_000);
    return () => clearInterval(timer);
  }, []);

  const locate = async () => {
    if (locating) return;
    if (tracking && latest.current && Date.now() - latest.current.timestamp <= 30_000) {
      camera.current?.easeTo({ center: [latest.current.longitude, latest.current.latitude], zoom: 17, duration: 600 });
      return;
    }
    stopGps();
    const request = revision.current;
    setLocating(true); setSettingsNeeded(false); setGpsMessage('Finding your location…');
    const current = () => active.current && revision.current === request;
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!current()) return;
      if (!permission.granted) {
        setSettingsNeeded(!permission.canAskAgain);
        setGpsMessage('Location permission was not granted. You can still explore the map.');
        return;
      }
      if (!await Location.hasServicesEnabledAsync()) {
        if (current()) setGpsMessage('Turn on your phone’s location services, then try again.');
        return;
      }
      if (!current()) return;
      centerNextFix.current = true;
      fixTimeout.current = setTimeout(() => {
        if (current()) setGpsMessage('Still waiting for GPS. Try moving near a window or outdoors.');
      }, 20_000);
      const subscription = await Location.watchPositionAsync({ accuracy: Location.Accuracy.High, timeInterval: 2000, distanceInterval: 2 }, location => {
        if (!current()) return;
        const next = { latitude: location.coords.latitude, longitude: location.coords.longitude, accuracy: location.coords.accuracy, timestamp: location.timestamp };
        if (!usableFix(next, Date.now(), latest.current?.timestamp)) return;
        if (fixTimeout.current) clearTimeout(fixTimeout.current);
        latest.current = next; setFix(next); setClock(Date.now());
        setGpsMessage(next.accuracy === null || next.accuracy === 0 ? 'Location received · accuracy unavailable' : `${next.accuracy > 50 ? 'Weak signal' : 'GPS estimate'} · ±${Math.round(next.accuracy)} m`);
        if (centerNextFix.current && ready.current) {
          camera.current?.easeTo({ center: [next.longitude, next.latitude], zoom: 17, duration: 600 });
          centerNextFix.current = false;
        }
      }, () => {
        if (current()) {
          stopGps(); setTracking(false); setLocating(false);
          setGpsMessage('Location updates stopped. Tap My location to retry.');
        }
      });
      if (!current()) { subscription.remove(); return; }
      watcher.current = subscription; setTracking(true);
    } catch {
      if (current()) { stopGps(); setTracking(false); setLocating(false); setGpsMessage('Could not start GPS. Check location settings and try again.'); }
    } finally { if (current()) setLocating(false); }
  };

  const accuracy = fix ? accuracyArea(fix) : null;
  const stale = !tracking || (fix !== null && clock - fix.timestamp > 30_000);
  return <SafeAreaView style={[styles.screen, surface]} edges={['top', 'bottom']}>
    <View style={styles.header}>
      <Pressable accessibilityRole="button" accessibilityLabel="Back to mobile preview" onPress={() => router.canGoBack() ? router.back() : router.replace('/')} style={styles.back}><Text style={text}>‹ Back</Text></Pressable>
      <View style={styles.heading}><Text style={[text, styles.title]}>MariBus · OSM trial</Text><Text style={[text, styles.muted]}>Puchong · MapLibre native</Text></View>
    </View>
    <View style={styles.mapArea}>
      <Map key={mapKey} mapStyle={styleUrl} attribution compass
        onDidFinishLoadingStyle={() => {
          ready.current = true; setMapReady(true); setMapFailed(false);
          if (centerNextFix.current && latest.current) {
            camera.current?.easeTo({ center: [latest.current.longitude, latest.current.latitude], zoom: 17, duration: 600 });
            centerNextFix.current = false;
          }
        }}
        onDidFailLoadingMap={() => { ready.current = false; setMapFailed(true); setMapReady(false); }}>
        <Camera ref={camera} initialViewState={{ center: [101.6165, 3.034], zoom: 14 }} />
        <GeoJSONSource id="trial" data={trial}>
          <Layer id="rail" type="line" filter={['==', ['get', 'kind'], 'rail']} layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': '#76232f', 'line-width': 7 }} />
          {showWalking && <Layer id="walking" type="line" filter={['==', ['get', 'kind'], 'walking']} layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': '#526681', 'line-width': 5, 'line-dasharray': [1.5, 1.5] }} />}
          <Layer id="stations" type="circle" filter={['==', ['geometry-type'], 'Point']} paint={{ 'circle-radius': 5, 'circle-color': '#ffffff', 'circle-stroke-color': '#76232f', 'circle-stroke-width': 3 }} />
          <Layer id="station-names" type="symbol" filter={['==', ['geometry-type'], 'Point']} layout={{ 'text-field': ['concat', ['get', 'code'], ' ', ['get', 'name']], 'text-font': ['Noto Sans Regular'], 'text-size': 12, 'text-anchor': 'left', 'text-offset': [0.9, 0], 'text-max-width': 15 }} paint={{ 'text-color': '#172033', 'text-halo-color': '#ffffff', 'text-halo-width': 2 }} />
        </GeoJSONSource>
        {accuracy && <GeoJSONSource id="accuracy" data={accuracy}><Layer id="accuracy-fill" type="fill" paint={{ 'fill-color': '#2563eb', 'fill-opacity': 0.12 }} /></GeoJSONSource>}
        {fix && <GeoJSONSource id="location" data={{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [fix.longitude, fix.latitude] } }}><Layer id="location-dot" type="circle" paint={{ 'circle-radius': 7, 'circle-color': stale ? '#737373' : '#2563eb', 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 3 }} /></GeoJSONSource>}
      </Map>
      {(!mapReady || mapFailed) && <View style={[styles.mapNotice, surface]}><Text style={text}>{mapFailed ? 'Map could not load. Check your connection or map style URL.' : 'Loading OSM map…'}</Text>{mapFailed && <Pressable style={styles.button} onPress={() => { ready.current = false; setMapFailed(false); setMapReady(false); setMapKey(value => value + 1); }}><Text style={text}>Retry map</Text></Pressable>}</View>}
    </View>
    <ScrollView style={styles.card} contentContainerStyle={styles.cardContent}>
      <Text style={[text, styles.title]}>Sri Petaling Line</Text>
      <Text style={[text, styles.muted]}>Rail sample + your saved pedestrian bridge. Display trial only; bridge needs field verification.</Text>
      <Text accessibilityLiveRegion="polite" style={[text, styles.status]}>{fix && stale ? 'Last known position · location is not current' : gpsMessage}</Text>
      <View style={styles.actions}>
        <Pressable accessibilityRole="button" style={[styles.button, styles.primary]} onPress={() => void locate()} disabled={locating}><Text style={[text, styles.primaryText]}>{locating ? 'Locating…' : 'My location'}</Text></Pressable>
        <Pressable accessibilityRole="button" style={styles.button} onPress={() => camera.current?.easeTo({ center: [101.61665, 3.03365], zoom: 17.5, duration: 600 })}><Text style={text}>View bridge</Text></Pressable>
      </View>
      <View style={styles.actions}>
        <Pressable accessibilityRole="switch" accessibilityState={{ checked: showWalking }} style={styles.button} onPress={() => setShowWalking(value => !value)}><Text style={text}>{showWalking ? 'Hide' : 'Show'} bridge</Text></Pressable>
        {tracking && <Pressable style={styles.button} onPress={() => { stopGps(); setTracking(false); setGpsMessage('GPS stopped'); }}><Text style={text}>Stop GPS</Text></Pressable>}
        {settingsNeeded && <Pressable style={styles.button} onPress={() => void Linking.openSettings()}><Text style={text}>Open settings</Text></Pressable>}
      </View>
      <View style={styles.actions}>
        <Pressable accessibilityRole="link" onPress={() => void Linking.openURL('https://openfreemap.org/')}><Text style={[text, styles.credit]}>Map: OpenFreeMap</Text></Pressable>
        <Pressable accessibilityRole="link" onPress={() => void Linking.openURL('https://www.openstreetmap.org/copyright')}><Text style={[text, styles.credit]}>© OpenStreetMap contributors</Text></Pressable>
      </View>
    </ScrollView>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1 }, header: { padding: 12, flexDirection: 'row', alignItems: 'center', gap: 8 },
  heading: { flex: 1 }, back: { minHeight: 48, justifyContent: 'center', paddingRight: 8 },
  text: { fontSize: 12, lineHeight: 19 }, title: { fontSize: 16, lineHeight: 23, fontWeight: '700' }, muted: { opacity: 0.7 },
  mapArea: { flex: 1, minHeight: 160 }, mapNotice: { position: 'absolute', top: 12, left: 12, right: 12, padding: 12, borderRadius: 12 },
  card: { flexGrow: 0, maxHeight: '40%' }, cardContent: { padding: 16, gap: 8 }, status: { marginVertical: 3 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 }, button: { minHeight: 48, paddingHorizontal: 12, paddingVertical: 10, justifyContent: 'center', borderWidth: 1, borderColor: '#929292', borderRadius: 10 },
  primary: { backgroundColor: '#141414', borderColor: '#141414' }, primaryText: { color: '#ffffff' }, credit: { fontSize: 10, lineHeight: 16, textDecorationLine: 'underline' },
});
