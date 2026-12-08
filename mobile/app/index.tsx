import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFonts } from 'expo-font';
import * as Location from 'expo-location';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, AppState, Keyboard, KeyboardAvoidingView, Platform, Linking, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, useColorScheme, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AGENCIES, journeyTimingLabel, stopSearchQuery, apiRequest, displayTime, malaysiaClock, normalizeJourneys, rankJourneys, remember, restorePlaces, routeColor, routeInk, serviceTimestamp, stopPlaces, type Journey, type Place } from '../lib/journeys';
import { googleJourneys } from '../lib/google-transit';
import { GoogleJourneyMap } from '../components/GoogleJourneyMap';
import { JourneyMap } from '../components/JourneyMap';
import { GooglePlacePicker } from '../components/GooglePlacePicker';
import type { GooglePickerRequest } from '../lib/google-place-picker';
import { usableFix } from '../lib/map-trial';

const RECENT = 'maribus.native.recent.v1', SAVED = 'maribus.native.saved.v1';
const base = process.env.EXPO_PUBLIC_API_URL;
const category = { rail: 'Rail station', bus: 'Bus stop', place: 'Place', location: 'Location' };
const glyph = { rail: '▤', bus: '▣', place: '⌖', location: '◎' };

export default function JourneySearch() {
  const dark = useColorScheme() === 'dark';
  const [loaded] = useFonts({ JetBrainsMono: require('../assets/JetBrainsMono.ttf') });
  const color = { bg: dark ? '#101310' : '#F7F8F4', card: dark ? '#202520' : '#FFFFFF', ink: dark ? '#F5F7F1' : '#172017', muted: dark ? '#AFBAAE' : '#566255', line: dark ? '#404A40' : '#D6DED2' };
  const [from, setFrom] = useState<Place | null>(null), [to, setTo] = useState<Place | null>(null);
  const [field, setField] = useState<'from' | 'to'>('to');
  const [fromText, setFromText] = useState(''), [toText, setToText] = useState('');
  const [suggestions, setSuggestions] = useState<Place[]>([]), [recent, setRecent] = useState<Place[]>([]), [saved, setSaved] = useState<Place[]>([]);
  const [hydrated, setHydrated] = useState(false), [suggesting, setSuggesting] = useState(false), [busy, setBusy] = useState(false), [locating, setLocating] = useState(false);
  const [message, setMessage] = useState(''), [lookupMessage, setLookupMessage] = useState(''), [storageMessage, setStorageMessage] = useState('');
  const [results, setResults] = useState<Journey[] | null>(null), [searchDate, setSearchDate] = useState('');
  const [mode, setMode] = useState<'fastest' | 'walking'>('fastest');
  const [selected, setSelected] = useState<number | null>(null);
  const [editing, setEditing] = useState(false);
  const [mapJourney, setMapJourney] = useState<{journey:Journey;from:Place;to:Place}|null>(null);
  const [googlePicker,setGooglePicker]=useState<GooglePickerRequest|null>(null);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null), fromInput = useRef<ComponentRef<typeof TextInput>>(null), toInput = useRef<ComponentRef<typeof TextInput>>(null);
  const query = field === 'from' ? fromText : toText, chosen = field === 'from' ? from : to;
  const alive = useRef(true), generation = useRef(0), lookup = useRef(0), geo = useRef(0);
  const requests = useRef(new Set<AbortController>());
  const writeQueue = useRef(Promise.resolve());
  const cancel = useCallback(() => {
    generation.current++; lookup.current++; geo.current++;
    for (const c of requests.current) c.abort(); requests.current.clear();
    setBusy(false); setSuggesting(false); setLocating(false);
  }, []);
  useFocusEffect(useCallback(() => () => cancel(), [cancel]));
  useEffect(() => {
    alive.current = true;
    let valid = true;
    void Promise.all([AsyncStorage.getItem(RECENT), AsyncStorage.getItem(SAVED)]).then(([r,s]) => {
      if (valid) {
        const restoredRecent=restorePlaces(r),restoredSaved=restorePlaces(s);
        setRecent(restoredRecent);setSaved(restoredSaved);
        // Remove expired Google coordinates from disk, not just the visible list.
        if((r||'[]')!==JSON.stringify(restoredRecent))persist(RECENT,restoredRecent);
        if((s||'[]')!==JSON.stringify(restoredSaved))persist(SAVED,restoredSaved);
      }
    }).catch(() => { if (valid) setStorageMessage('Saved places could not be loaded. You can still search.'); }).finally(() => { if (valid) setHydrated(true); });
    const subscription = AppState.addEventListener('change', state => { if (state === 'background') cancel(); });
    return () => { valid = false; alive.current = false; subscription.remove(); for (const c of requests.current) c.abort(); generation.current++; lookup.current++; geo.current++; };
  }, [cancel]);
  useEffect(() => {
    const hidden = Keyboard.addListener('keyboardDidHide', () => {
      setEditing(false);
    });
    return () => hidden.remove();
  }, []);
  useEffect(() => {
    if (editing) scroll.current?.scrollTo({ y: 0, animated: false });
  }, [editing, field]);
  function beginTyping(which: 'from' | 'to') { setField(which); setEditing(true); }
  function finishTyping() {
    setEditing(false); fromInput.current?.blur(); toInput.current?.blur(); Keyboard.dismiss();
  }
  function persist(key: string, places: Place[]) {
    writeQueue.current = writeQueue.current.then(() => AsyncStorage.setItem(key, JSON.stringify(places))).catch(() => { if (alive.current) setStorageMessage('Could not save changes on this phone.'); });
  }
  function invalidate() { cancel(); setResults(null); setSelected(null); setMessage(''); }
  function edit(which: 'from' | 'to', value: string) {
    invalidate(); beginTyping(which); setSuggestions([]); setLookupMessage('');
    if (which === 'from') { setFrom(null); setFromText(value); } else { setTo(null); setToText(value); }
  }
  function choose(place: Place) {
    finishTyping(); invalidate(); setSuggestions([]); setLookupMessage('');
    if (field === 'from') { setFrom(place); setFromText(place.name); setField('to'); }
    else { setTo(place); setToText(place.name); }
    if (hydrated && place.kind !== 'location') { const next = remember(recent, place); setRecent(next); persist(RECENT, next); }
  }
  function toggleSaved(place: Place) {
    if (!hydrated || place.kind === 'location') return;
    const next = saved.some(p => p.id === place.id) ? saved.filter(p => p.id !== place.id) : remember(saved, place);
    setSaved(next); persist(SAVED, next);
  }
  useEffect(() => {
    if (chosen || query.trim().length < 2 || results !== null) { setSuggestions([]); setSuggesting(false); return; }
    const ticket = ++lookup.current, controller = new AbortController(); requests.current.add(controller);
    let timeout: ReturnType<typeof setTimeout>;
    const debounce = setTimeout(() => {
      setSuggesting(true); setLookupMessage('');
      timeout = setTimeout(() => controller.abort(), 12000);
      void Promise.allSettled(AGENCIES.map(agency => apiRequest('/api/stops', { agency, q: stopSearchQuery(query, agency), limit: '8' }, controller.signal, base).then(r => stopPlaces(r.data, agency)))).then(rows => {
        if (!alive.current || ticket !== lookup.current) return;
        const places = rows.flatMap(r => r.status === 'fulfilled' ? r.value : []);
        setSuggestions(places); // Rail query is deliberately first, regardless of response order.
        setLookupMessage(rows.some(r => r.status === 'rejected') ? 'Some stop results are unavailable. Try again or search an address.' : places.length ? '' : 'No matching stops. Try an address or place below.');
      }).finally(() => { clearTimeout(timeout); requests.current.delete(controller); if (alive.current && ticket === lookup.current) setSuggesting(false); });
    }, 350);
    return () => { clearTimeout(debounce); clearTimeout(timeout); controller.abort(); requests.current.delete(controller); };
  }, [query, chosen, results, field]);
  async function locate() {
    invalidate(); const ticket = ++geo.current; setLocating(true);
    let timeout: ReturnType<typeof setTimeout> | undefined;
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (ticket !== geo.current) return;
      if (permission.status !== 'granted') throw new Error('Allow location access in phone settings, or enter a starting point.');
      const position = await Promise.race([Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }), new Promise<never>((_,reject) => { timeout = setTimeout(() => reject(new Error('Location took too long. Go outdoors or enter a starting point.')), 15000); })]);
      if (!alive.current || ticket !== geo.current) return;
      if (!usableFix({ ...position.coords, timestamp: position.timestamp }, Date.now())) throw new Error('Could not get a recent location. Try again outdoors.');
      setFrom({ id: 'current', name: 'Current location', lat: position.coords.latitude, lng: position.coords.longitude, kind: 'location' }); setFromText('Current location'); setField('to');
      if ((position.coords.accuracy ?? Infinity) > 100) setMessage('Location accuracy is low. Check your starting point before searching.');
    } catch (e) { if (alive.current && ticket === geo.current) setMessage(e instanceof Error ? e.message : 'Location unavailable. Enter a starting point.'); }
    finally { clearTimeout(timeout); if (alive.current && ticket === geo.current) setLocating(false); }
  }
  async function addressSearch() {
    const text = query.trim(); if (text.length < 3) return;
    const ticket = ++lookup.current; setSuggesting(true); setLookupMessage('');
    let timeout: ReturnType<typeof setTimeout> | undefined;
    try {
      // Android's native geocoder requires foreground location permission.
      const permission = await Location.requestForegroundPermissionsAsync();
      if (ticket !== lookup.current) return;
      if (permission.status !== 'granted') throw new Error('Address lookup needs location permission. You can still select a transit stop.');
      const locations = await Promise.race([Location.geocodeAsync(`${text}, Malaysia`), new Promise<never>((_,reject) => { timeout = setTimeout(() => reject(new Error('Address lookup timed out. Try a more specific address.')), 12000); })]);
      if (!alive.current || ticket !== lookup.current) return;
      setSuggestions(locations.slice(0,5).map((p,i) => ({ id: `place:${p.latitude}:${p.longitude}`, name: `${text}${locations.length > 1 ? ` (${i+1})` : ''}`, lat: p.latitude, lng: p.longitude, kind: 'place' })));
      setLookupMessage(locations.length ? 'Address matches — select your destination carefully.' : 'No address found. Try a street, area and city.');
    } catch (e) { if (alive.current && ticket === lookup.current) setLookupMessage(e instanceof Error ? e.message : 'Address lookup unavailable. Try a transit stop.'); }
    finally { clearTimeout(timeout); if (alive.current && ticket === lookup.current) setSuggesting(false); }
  }
  async function search() {
    if (!from || !to || busy) return;
    finishTyping();
    if (Math.abs(from.lat-to.lat) + Math.abs(from.lng-to.lng) < .0001) { setMessage('Choose different starting and destination points.'); return; }
    cancel(); const ticket = ++generation.current, controller = new AbortController(); requests.current.add(controller);
    const searchAt = Date.now(); const timing = malaysiaClock(searchAt); setSearchDate(timing.date); setBusy(true); setResults(null); setMessage(''); setSelected(null);
    const timeout = setTimeout(() => controller.abort(), 25000);
    try {
      const rows = await Promise.allSettled([...AGENCIES.map(agency => apiRequest('/api/journeys/nearby', { agency, from_lat: String(from.lat), from_lng: String(from.lng), to_lat: String(to.lat), to_lng: String(to.lng), date: timing.date, departure_time: timing.time, time_mode: 'depart_at', limit: '8' }, controller.signal, base).then(r => ({ journeys: normalizeJourneys(r.data, agency, timing.date), notice: r.notice }))), googleJourneys(from,to,timing.date,searchAt,controller.signal,base)]);
      if (!alive.current || ticket !== generation.current) return;
      const options = rows.flatMap(r => r.status === 'fulfilled' ? r.value.journeys : []);
      const failures = rows.filter(r => r.status === 'rejected').length;
      if (failures === rows.length) throw new Error(controller.signal.aborted ? 'The search timed out. Please retry.' : 'Could not reach the transit service. Check your internet and retry.');
      setResults(options);
      const railEmpty = rows[0].status === 'fulfilled' && !rows[0].value.journeys.length && rows[2].status === 'rejected';
      setMessage(failures ? 'Some services could not be checked. Results may be incomplete.' : options.length ? (railEmpty ? 'No rail timetable options were returned. The full planner may offer more routes.' : '') : 'No timetable options returned. Coverage may be incomplete. Try nearby stations or the full web planner.');
    } catch (e) { if (alive.current && ticket === generation.current) setMessage(e instanceof Error ? e.message : 'Search failed. Please retry.'); }
    finally { clearTimeout(timeout); requests.current.delete(controller); if (alive.current && ticket === generation.current) setBusy(false); }
  }
  const text = { color: color.ink, fontFamily: loaded ? 'JetBrainsMono' : undefined };
  const muted = { ...text, color: color.muted };
  function button(label: string, onPress: () => void, primary = false, disabled = false) {
    return <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} style={[styles.button, { backgroundColor: primary ? '#C8FF24' : color.card, borderColor: color.line, opacity: disabled ? .5 : 1 }]}><Text style={[text, primary && { color: '#101310' }, styles.buttonText]}>{label}</Text></Pressable>;
  }
  function placeRow(place: Place) {
    const isSaved = saved.some(p => p.id === place.id);
    return <View key={place.id} style={[styles.place, { borderColor: color.line }]}>
      <Pressable accessibilityRole="button" accessibilityLabel={`Use ${place.name} as ${field === 'from' ? 'starting point' : 'destination'}`} onPress={() => choose(place)} style={styles.placeMain}>
        <Text style={[text, styles.icon]}>{glyph[place.kind]}</Text><View style={{ flex: 1 }}><Text numberOfLines={2} style={[text, styles.name]}>{place.name}</Text><Text style={[muted, styles.small]}>{category[place.kind]}{place.kind === 'place' ? ` · ${place.lat.toFixed(4)}, ${place.lng.toFixed(4)}` : ''}</Text></View>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={`${isSaved ? 'Unsave' : 'Save'} ${place.name}`} accessibilityState={{ selected: isSaved, disabled: !hydrated }} disabled={!hydrated} onPress={() => toggleSaved(place)} style={styles.save}><Text style={[text, { fontSize: 23 }]}>{isSaved ? '★' : '☆'}</Text></Pressable>
    </View>;
  }
  const sorted = rankJourneys(results || [], mode);
  return <SafeAreaView style={[styles.screen, { backgroundColor: color.bg }]}>
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" keyboardDismissMode="none" contentContainerStyle={[styles.content, editing && styles.typingContent]}>
      {!editing && <View style={styles.header}><Text style={[text, styles.brand]}>MariBus</Text><Text style={[muted, styles.small]}>Public transit</Text></View>}
      {!editing && <Text style={[text, styles.title]}>{results !== null ? 'Your journey' : 'Where are we going?'}</Text>}
      {results !== null ? <View style={[styles.form, { backgroundColor: color.card, borderColor: color.line }]}>
        <Text style={[muted, styles.small]}>From {from?.name}</Text>
        <Text style={[text, styles.name]}>To {to?.name}</Text>
        {button('Edit journey', invalidate)}
      </View> : <View style={[styles.form, editing && styles.typingForm, { backgroundColor: color.card, borderColor: color.line }]}>
        {editing && <View style={styles.header}><Text style={[text, styles.name]}>{field === 'from' ? 'From' : 'To'}</Text>{!chosen&&query.trim().length>=3&&button('Google places',()=>{const request={query:query.trim(),field,requestId:`${Date.now()}-${Math.random().toString(36).slice(2)}`};finishTyping();setGooglePicker(request);})}{button('Done', finishTyping)}</View>}
        <View style={editing && field !== 'from' ? styles.hidden : undefined}>
        {!editing && <Text style={[muted, styles.small]}>From</Text>}
        <TextInput ref={fromInput} accessibilityLabel="Starting point" placeholder="Station or address" placeholderTextColor={color.muted} value={fromText} onFocus={() => beginTyping('from')} onPressIn={() => beginTyping('from')} onChangeText={v => edit('from',v)} style={[text, styles.input, { borderColor: field === 'from' ? '#739900' : color.line }]} autoCorrect={false} />
        </View>
        <View style={editing && field !== 'to' ? styles.hidden : undefined}>
        {!editing && <Text style={[muted, styles.small]}>To</Text>}
        <TextInput ref={toInput} accessibilityLabel="Destination" placeholder="Where to?" placeholderTextColor={color.muted} value={toText} onFocus={() => beginTyping('to')} onPressIn={() => beginTyping('to')} onChangeText={v => edit('to',v)} style={[text, styles.input, { borderColor: field === 'to' ? '#739900' : color.line }]} autoCorrect={false} returnKeyType="search" onSubmitEditing={() => { if (from && to) void search(); }} />
        </View>
        {editing && <Text numberOfLines={1} style={[muted, styles.small]}>{field === 'from' ? `To: ${toText || 'Choose a destination'}` : `From: ${fromText || 'Choose a starting point'}`}</Text>}
        <View style={editing ? styles.hidden : undefined}>
        <View style={styles.actions}>{button(locating ? 'Locating…' : '◎ My location', () => { void locate(); }, false, locating)}{button('⇄ Swap', () => { invalidate(); setFrom(to); setTo(from); setFromText(toText); setToText(fromText); })}</View>
        <Text style={[muted, styles.small]}>Leave now · Malaysia time</Text>
        {button(busy ? 'Finding journeys…' : 'Find transit routes →', () => { void search(); }, true, !from || !to || busy || locating)}
        {busy && <View style={styles.actions}><ActivityIndicator color={color.ink} />{button('Cancel search', invalidate)}</View>}
        </View>
      </View>}
      {!!message && <Text accessibilityLiveRegion="polite" style={[text, styles.message]}>{message}</Text>}
      {results !== null && <View style={styles.section}>
        <Text style={[text, styles.subtitle]}>Transit options</Text>
        <Text style={[muted, styles.small]}>Transit estimates · not live arrivals</Text>
        <View style={styles.actions}>{button(`${mode === 'fastest' ? '✓ ' : ''}Earliest arrival`, () => { setMode('fastest'); setSelected(null); })}{button(`${mode === 'walking' ? '✓ ' : ''}Less walking`, () => { setMode('walking'); setSelected(null); })}</View>
        {sorted.map((journey,index) => <View key={`${journey.agency}:${journey.from_stop.stop_id}:${journey.departure_time}:${index}`} style={[styles.route, { backgroundColor: color.card, borderColor: color.line }]}>
          <View style={styles.routeHeader}><Text style={[text, styles.duration]}>{Math.ceil(journey.total_minutes)} min</Text><Text style={[text, styles.eta]}>Arrive ≈ {displayTime(journey.destinationTime)}{malaysiaClock(journey.destinationTime).date !== searchDate ? ' (+1 day)' : ''}</Text></View>
          <View style={styles.badges}>{(journey.legs || [journey]).map((leg,i) => <View key={i} style={[styles.badge, { backgroundColor: routeColor(leg.route_color || journey.route_color) }]}><Text style={[text, styles.small, { color: routeInk(leg.route_color || journey.route_color) }]}>{leg.route_short_name}</Text></View>)}</View>
          <Text style={[muted, styles.small]}>{journey.walk_minutes} min walk · {journey.transfers} {journey.transfers === 1 ? 'transfer' : 'transfers'}</Text>
          <Text style={[muted, styles.small]}>{journey.provider === 'google' ? 'Google Maps · transit estimates' : 'MariBus · timetable estimates'}</Text>
          <Text style={[text, styles.small]}>Board {journey.from_stop.stop_name}</Text>
          <Text style={[muted, styles.small]}>{journey.provider === 'google' ? 'Google estimate' : journeyTimingLabel(journey)} · {displayTime(serviceTimestamp(searchDate, journey.departure_time))}</Text>
          {button('View journey map', () => { if(from && to) { finishTyping(); setMapJourney({journey,from,to}); } })}
          {journey.provider !== 'google' && button(selected === index ? 'Hide summary' : 'Journey summary', () => setSelected(selected === index ? null : index))}
          {selected === index && journey.provider !== 'google' && <View style={styles.section}>
            <Text style={[text, styles.small]}>Walk to {journey.from_stop.stop_name} · approximately {Math.ceil(journey.from_stop.distance_m / 78)} min</Text>
            {!!journey.transfer_stop && <Text style={[text, styles.small]}>Change at {journey.transfer_stop.stop_name}</Text>}
            <Text style={[text, styles.small]}>Get off at {journey.to_stop.stop_name} · {journeyTimingLabel(journey).toLowerCase()} {displayTime(serviceTimestamp(searchDate, journey.arrival_time))}</Text>
            <Text style={[text, styles.small]}>Walk to {to?.name} · approximately {Math.ceil(journey.to_stop.distance_m / 78)} min</Text>
            <Text style={[muted, styles.small]}>Walking uses approximate stop distances, not a checked pedestrian route. Fare unavailable. Map guidance is the next migration step.</Text>
          </View>}
        </View>)}
        <Text style={[muted, styles.small]}>Google Transit and MariBus timetables are checked separately. Coverage and estimates can differ.</Text>
        {button('Compare in full web planner', () => { void Linking.openURL('https://mari-bus.vercel.app').catch(() => setMessage('Could not open your browser. Visit mari-bus.vercel.app.')); })}
      </View>}
      {results === null && !busy && <View style={styles.section}>
        {suggesting && <ActivityIndicator color={color.ink} />}
        {!!lookupMessage && <Text accessibilityLiveRegion="polite" style={[muted, styles.small]}>{lookupMessage}</Text>}
        {!editing&&!chosen && query.trim().length>=3 && button('Search Google places',()=>{const request={query:query.trim(),field,requestId:`${Date.now()}-${Math.random().toString(36).slice(2)}`};finishTyping();setGooglePicker(request);})}
        {suggestions.map(placeRow)}
        {!chosen && query.trim().length >= 3 && button('Search address or place', () => { void addressSearch(); }, false, suggesting)}
        {!!saved.length && <><Text style={[text, styles.subtitle]}>Saved places</Text><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.actions}>{saved.map(p => <View key={p.id}>{button(`★ ${p.name}`, () => choose(p))}</View>)}</ScrollView></>}
        {!!recent.length && <View style={styles.actions}><Text style={[text, styles.subtitle]}>Recent searches</Text>{button('Clear', () => { setRecent([]); persist(RECENT, []); })}</View>}
        {recent.map(placeRow)}
        {!!storageMessage && <Text style={[muted, styles.small]}>{storageMessage}</Text>}
      </View>}
    </ScrollView>
    </KeyboardAvoidingView>
    {mapJourney && <Modal visible animationType="slide" onRequestClose={() => setMapJourney(null)}>{mapJourney.journey.provider === 'google' ? <GoogleJourneyMap {...mapJourney} onClose={() => setMapJourney(null)} /> : <JourneyMap {...mapJourney} onClose={() => setMapJourney(null)} />}</Modal>}
    {googlePicker&&<Modal visible animationType="slide" onRequestClose={()=>setGooglePicker(null)}><GooglePlacePicker request={googlePicker} onClose={()=>setGooglePicker(null)} onSelect={place=>{if(field===googlePicker.field)choose(place);setGooglePicker(null);}}/></Modal>}
  </SafeAreaView>;
}
const styles = StyleSheet.create({
  hidden: { display: 'none' }, typingContent: { padding: 12, gap: 10 }, typingForm: { padding: 12, gap: 6, borderRadius: 16 },
  screen: { flex: 1 }, content: { padding: 20, gap: 18, paddingBottom: 40 }, header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, brand: { fontSize: 25, fontWeight: '800' }, mapLink: { padding: 14, textDecorationLine: 'underline' }, title: { fontSize: 24, fontWeight: '700' },
  form: { borderWidth: 1, borderRadius: 22, padding: 18, gap: 12 }, input: { fontSize: 16, minHeight: 52, borderBottomWidth: 1, paddingVertical: 12 }, actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10 }, button: { minHeight: 48, borderWidth: 1, borderRadius: 14, padding: 13, justifyContent: 'center', alignItems: 'center' }, buttonText: { fontSize: 13, fontWeight: '700' }, small: { fontSize: 12, lineHeight: 20 }, message: { fontSize: 13, lineHeight: 22 }, section: { gap: 14 }, subtitle: { fontSize: 17, fontWeight: '700' }, place: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1 }, placeMain: { flex: 1, flexDirection: 'row', gap: 14, paddingVertical: 14, alignItems: 'center' }, icon: { fontSize: 23 }, name: { fontSize: 14, lineHeight: 21 }, save: { padding: 14, minHeight: 48, minWidth: 48 }, route: { borderWidth: 1, borderRadius: 20, padding: 18, gap: 12 }, routeHeader: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 }, duration: { fontSize: 23, fontWeight: '700' }, eta: { fontSize: 12 }, badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 }, badge: { borderRadius: 9, paddingHorizontal: 12, paddingVertical: 8 },
});
