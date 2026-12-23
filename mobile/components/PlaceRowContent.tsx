import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet, Text, View, type TextStyle } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import type { Place } from '../lib/journeys';
import rail from '../assets/home-rail.json';

type Icon = 'rail' | 'bus' | 'mall' | 'pin' | 'bookmark' | 'walk' | 'monorail' | 'train' | 'settings' | 'info' | 'user' | 'home';
const stationNames = new Set(rail.flatMap(line => line.stations.map(([name]) => normalize(String(name)))));

function normalize(name: string) {
  return name.toLowerCase().replace(/\b(lrt|mrt|monorail|station|stesen)\b/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
}

export function placeIcon(place: Place): Icon {
  if (place.kind === 'rail' || stationNames.has(normalize(place.name)) || /\b(?:lrt|mrt|monorail|ktm)\b/i.test(place.name)) return 'rail';
  if (place.kind === 'bus' || /\b(?:bus stop|bus station|hentian bas)\b/i.test(place.name)) return 'bus';
  if (/\b(?:mall|shopping (?:centre|center)|sunway pyramid|pavilion bukit jalil)\b/i.test(place.name)) return 'mall';
  return 'pin';
}

export function PlaceIcon({ icon, color, filled = false, size = 21 }: { icon: Icon; color: string; filled?: boolean; size?: number }) {
  return <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
    {icon === 'walk' && <><Circle cx={12} cy={4} r={2} strokeWidth={2.2}/><Path d="m10 22 1-7-3-3 2-5 4 3 3 1M14 22l-2-7M8 12l-3 4" strokeWidth={2.2}/></>}
    {icon === 'monorail' && <><Path d="M4 17h16M8 20v-3M16 20v-3"/><Rect x={5} y={3} width={14} height={11} rx={4}/><Path d="M8 7h8M9 11h.01M15 11h.01"/></>}
    {icon === 'train' && <><Rect x={5} y={3} width={14} height={15} rx={3}/><Path d="M8 7h8M8 12h.01M16 12h.01M8 21l2-3M16 21l-2-3"/></>}
    {icon === 'settings' && <><Path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><Circle cx={16} cy={7} r={2}/><Circle cx={8} cy={17} r={2}/></>}
    {icon === 'info' && <><Circle cx={12} cy={12} r={9}/><Path d="M12 11v6M12 7.5h.01"/></>}
    {icon === 'user' && <><Circle cx={12} cy={8} r={4}/><Path d="M4 21c0-4 4-6 8-6s8 2 8 6"/></>}
    {icon === 'home' && <><Path d="M4 11l8-7 8 7"/><Path d="M6 10v10h12V10"/><Path d="M10 20v-6h4v6"/></>}
    {icon === 'rail' && <><Rect x={4} y={3} width={16} height={15} rx={5}/><Path d="M8 7h8M8 12h.01M16 12h.01M6 21h12M8 18l-2 3M16 18l2 3"/></>}
    {icon === 'bus' && <><Rect x={5} y={3} width={14} height={16} rx={3}/><Path d="M5 12h14M8 16h.01M16 16h.01M7 19v2M17 19v2"/></>}
    {icon === 'mall' && <Path d="M5 8h14l1 13H4L5 8ZM9 10V6a3 3 0 0 1 6 0v4"/>}
    {icon === 'pin' && <><Path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0Z"/><Circle cx={12} cy={10} r={2}/></>}
    {icon === 'bookmark' && <Path d="M6 4h12v17l-6-4-6 4z" fill={filled ? color : 'none'}/>}
  </Svg>;
}

export function PlaceName({ name, style, active }: { name: string; style: TextStyle; active: boolean }) {
  const [width, setWidth] = useState(0);
  const [textWidth, setTextWidth] = useState(0);
  const [reduceMotion, setReduceMotion] = useState(true);
  const offset = useRef(new Animated.Value(0)).current;
  const overflow = Math.max(0, textWidth - width);
  const scroll = active && !reduceMotion && width > 0 && overflow > 2;
  const label = name.replace(/\s+/g, ' ').trim();
  useEffect(() => {
    let mounted = true;
    void AccessibilityInfo.isReduceMotionEnabled().then(value => { if (mounted) setReduceMotion(value); }).catch(() => {});
    const listener = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => { mounted = false; listener.remove(); };
  }, []);
  useEffect(() => {
    offset.setValue(0);
    if (!scroll) return;
    const timing = (toValue: number) => Animated.timing(offset, {
      toValue, duration: Math.max(1000, overflow * 65), easing: Easing.linear, useNativeDriver: true, isInteraction: false,
    });
    const loop = Animated.loop(Animated.sequence([Animated.delay(1300), timing(-overflow), Animated.delay(1300), timing(0)]));
    loop.start();
    return () => loop.stop();
  }, [label, offset, overflow, scroll]);
  return <View style={styles.clip} onLayout={event => setWidth(event.nativeEvent.layout.width)}>
    <Text importantForAccessibility="no" style={[styles.measure, style]} numberOfLines={1} onTextLayout={event => setTextWidth(event.nativeEvent.lines[0]?.width ?? 0)}>{label}</Text>
    {scroll
      ? <Animated.View style={{width: Math.ceil(textWidth + 2), transform: [{translateX: offset}]}}><Text style={style} numberOfLines={1}>{label}</Text></Animated.View>
      : <Text style={style} numberOfLines={1}>{label}</Text>}
  </View>;
}

const styles = StyleSheet.create({
  clip: { flex: 1, minWidth: 0, overflow: 'hidden' },
  measure: { position: 'absolute', width: 8192, opacity: 0 },
});
