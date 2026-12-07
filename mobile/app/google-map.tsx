import * as Location from 'expo-location';
import { Link } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import MapView, { Marker, PROVIDER_GOOGLE, Region } from 'react-native-maps';
import { SafeAreaView } from 'react-native-safe-area-context';

const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? 'https://mari-bus.vercel.app').replace(/\/$/, '');
const KUALA_LUMPUR: Region = { latitude: 3.139, longitude: 101.6869, latitudeDelta: 0.08, longitudeDelta: 0.08 };

type LiveBus = {
  position?: { latitude?: number; longitude?: number; bearing?: number };
  vehicle?: { id?: string; label?: string };
  route_info?: { route_short_name?: string; route_long_name?: string; route_color?: string };
};

async function getLiveBuses(): Promise<LiveBus[]> {
  const response = await fetch(`${API_URL}/api/live-buses?agency=rapid-bus-kl`);
  const payload = await response.json();
  if (!response.ok || !payload.success) throw new Error(payload.error ?? 'Unable to load live buses');
  return payload.data ?? [];
}

export default function MapScreen() {
  const [region, setRegion] = useState(KUALA_LUMPUR);
  const [buses, setBuses] = useState<LiveBus[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('Loading live buses…');

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const vehicles = await getLiveBuses();
      setBuses(vehicles.filter((bus) => Number.isFinite(bus.position?.latitude) && Number.isFinite(bus.position?.longitude)));
      setMessage(`${vehicles.length} live buses`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Unable to load live buses');
    } finally {
      setLoading(false);
    }
  }, []);

  const locateMe = useCallback(async () => {
    const permission = await Location.requestForegroundPermissionsAsync();
    if (permission.status !== 'granted') {
      setMessage('Location permission is needed to find nearby stops.');
      return;
    }
    const location = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
    setRegion({ latitude: location.coords.latitude, longitude: location.coords.longitude, latitudeDelta: 0.025, longitudeDelta: 0.025 });
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);
  const subtitle = useMemo(() => loading ? 'Refreshing live data' : message, [loading, message]);

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}><Text style={styles.title}>MariBus</Text><Text style={styles.subtitle}>{subtitle}</Text><Link href="/map-prototype" style={{ paddingVertical: 12 }}>Try OSM map →</Link></View>
      <MapView style={styles.map} provider={PROVIDER_GOOGLE} region={region} onRegionChangeComplete={setRegion} showsUserLocation>
        {buses.map((bus, index) => {
          const latitude = bus.position?.latitude!;
          const longitude = bus.position?.longitude!;
          const route = bus.route_info?.route_short_name ?? 'Bus';
          return <Marker key={bus.vehicle?.id ?? `${latitude}-${longitude}-${index}`} coordinate={{ latitude, longitude }} title={route} description={bus.route_info?.route_long_name ?? bus.vehicle?.label} pinColor={`#${bus.route_info?.route_color ?? 'D81B76'}`} rotation={bus.position?.bearing ?? 0} />;
        })}
      </MapView>
      <View style={styles.actions}>
        <Pressable style={styles.secondaryButton} onPress={() => void locateMe()}><Text style={styles.secondaryText}>My location</Text></Pressable>
        <Pressable style={styles.primaryButton} onPress={() => void refresh()} disabled={loading}>
          {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryText}>Refresh buses</Text>}
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' }, header: { paddingHorizontal: 20, paddingVertical: 14 }, title: { fontSize: 26, fontWeight: '800', color: '#172033' }, subtitle: { marginTop: 2, color: '#64748b' }, map: { flex: 1 }, actions: { flexDirection: 'row', gap: 10, padding: 16 }, primaryButton: { flex: 1, minHeight: 48, justifyContent: 'center', alignItems: 'center', borderRadius: 12, backgroundColor: '#d81b76' }, secondaryButton: { minHeight: 48, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 14, borderRadius: 12, backgroundColor: '#f1f5f9' }, primaryText: { color: '#fff', fontWeight: '700' }, secondaryText: { color: '#1e293b', fontWeight: '700' }
});
