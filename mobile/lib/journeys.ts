export type Place = { id: string; name: string; lat: number; lng: number; kind: 'rail' | 'bus' | 'place' | 'location'; source?:'google-ui-kit'|'google-autocomplete'; userLabel?:string; nickname?:string; expiresAt?:number };
export type Stop = { stop_id: string; stop_name: string; distance_m: number };
export type Leg = { route_id?: string; trip_id?: string; direction_id?: number; timing_source?: string; headway_seconds?: number; route_short_name: string; route_color: string; departure_time: string; arrival_time: string };
export type Journey = Leg & { provider?: 'google'; googleRoute?: import('./google-transit').GoogleRoute; agency: string; total_minutes: number; walk_minutes: number; transfers: number; from_stop: Stop; to_stop: Stop; legs?: Leg[]; transfer_stop?: { stop_name: string; stop_id?: string; board_stop_id?: string; from_stop?: Stop; to_stop?: Stop }; destinationTime: number };
export function journeyKey(journey: Journey) { return [journey.provider || 'maribus', journey.agency, journey.trip_id || '', journey.route_id || '', journey.departure_time, journey.arrival_time, journey.from_stop.stop_id, journey.to_stop.stop_id].join('|'); }
export function unrejectedJourneys(items: Journey[], rejected: ReadonlySet<string>) { return items.filter(journey => !rejected.has(journeyKey(journey))); }
export const AGENCIES = ['rapid-rail-kl', 'rapid-bus-kl'];
// A landmark is a search alias, never a replacement for the station's identity.
export function stopSearchQuery(query: string, agency: string): string {
  const normalized = query.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  if (agency === 'rapid-rail-kl') {
    if (['ioi mall puchong', 'ioi puchong mall', 'ioi mall'].includes(normalized)) return 'IOI PUCHONG JAYA';
    return query.trim().replace(/^(lrt|mrt|monorail)\s+/i, '');
  }
  return query.trim();
}

export function validPlace(value: unknown): value is Place {
  const p = value as Place;
  return !!p && typeof p.id === 'string' && typeof p.name === 'string' && p.name.length > 0 && p.name.length <= 500
    && Number.isFinite(p.lat) && Math.abs(p.lat) <= 90 && Number.isFinite(p.lng) && Math.abs(p.lng) <= 180
    && ['rail', 'bus', 'place', 'location'].includes(p.kind)
    && (p.nickname===undefined || typeof p.nickname==='string' && p.nickname.length<=48);
}
export function restorePlaces(text: string | null): Place[] {
  try { const data: unknown = JSON.parse(text || '[]'); return Array.isArray(data) ? data.filter(validPlace).filter(p=>!['google-ui-kit','google-autocomplete'].includes(p.source||'')||(typeof p.expiresAt==='number'&&Number.isFinite(p.expiresAt)&&p.expiresAt>Date.now()&&p.expiresAt<=Date.now()+30*86400000)).slice(0, 12) : []; } catch { return []; }
}
export function remember(items: Place[], place: Place): Place[] { return [place, ...items.filter(p => p.id !== place.id)].filter(p => p.kind !== 'location').slice(0, 12); }
export function malaysiaClock(now = Date.now()) {
  const local = new Date(now + 8 * 3600_000).toISOString();
  return { date: local.slice(0, 10), time: local.slice(11, 16) };
}
export function serviceTimestamp(date: string, clock: string): number {
  if (typeof clock !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^-?\d+:\d{2}(:\d{2})?$/.test(clock)) return NaN;
  const sign = clock.startsWith('-') ? -1 : 1;
  const [h, m, s = 0] = clock.replace('-', '').split(':').map(Number);
  if (m > 59 || s > 59) return NaN;
  return Date.parse(`${date}T00:00:00+08:00`) + sign * (h * 3600 + m * 60 + s) * 1000;
}
export function displayTime(timestamp: number): string {
  if (!Number.isFinite(timestamp)) return 'Time unavailable';
  const d = new Date(timestamp + 8 * 3600_000), h = d.getUTCHours();
  return `${h % 12 || 12}:${String(d.getUTCMinutes()).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
}
export function routeColor(color: string) { return typeof color === 'string' && /^#?[0-9a-f]{6}$/i.test(color) ? `#${color.replace('#', '')}` : '#525B65'; }
export type GoogleRoutePart = { mode:'walk'; seconds:number; metres:number } | { mode:'transit'; name:string; color:string; headsign?:string; fromName?:string; toName?:string; departure?:number; arrival?:number };
// Google describes a walk as turn-by-turn steps. Merge consecutive walk steps
// into one part so route rows and map sheets show a single walking leg per
// gap instead of a chain of "1 min walk" fragments.
export function googleRouteParts(steps: readonly { mode:string; seconds:number; metres:number; name?:string; color?:string; headsign?:string; fromName?:string; toName?:string; departure?:number; arrival?:number }[]): GoogleRoutePart[] {
  const parts: GoogleRoutePart[] = [];
  for (const step of steps) {
    if (step.mode === 'WALK') {
      const last = parts.at(-1);
      if (last?.mode === 'walk') { last.seconds += step.seconds; last.metres += step.metres; }
      else parts.push({ mode:'walk', seconds:step.seconds, metres:step.metres });
    } else if (step.mode === 'TRANSIT') {
      parts.push({ mode:'transit', name:step.name || 'Transit', color:step.color || '', headsign:step.headsign, fromName:step.fromName, toName:step.toName, departure:step.departure, arrival:step.arrival });
    }
  }
  return parts;
}
// Rider-facing line colours follow the operator's published identity even when
// the GTFS feed or a provider supplies a different value.
const LINE_DISPLAY_COLORS: Record<string,string> = { SAL: '#0aa4dd' };
export function lineDisplayKey(value?: string) {
  const text = String(value || '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
  if (!text) return '';
  if (/\bSAL\b/.test(text) || text.includes('SHAH ALAM') || /\bLRT ?3\b/.test(text)) return 'SAL';
  return '';
}
export function displayLineColor(name: string | undefined, color: string) {
  const key = lineDisplayKey(name);
  return key ? LINE_DISPLAY_COLORS[key] : color;
}
export type VehicleMode = 'bus' | 'rail' | 'monorail' | 'train';
export function vehicleMode(name?: string, agency = ''): VehicleMode {
  const label = String(name || '').trim();
  const code = label.toUpperCase().replace(/[^A-Z0-9]+/g, ' ');
  const ag = String(agency || '').toLowerCase();
  if (ag === 'ktmb') return 'train';
  if (/\bMRL\b/.test(code) || /MONORAIL/i.test(label)) return 'monorail';
  if (/\bBRT\b/.test(code) || /SUNWAY LINE/i.test(label)) return 'bus';
  if (ag === 'rapid-rail-kl') return 'rail';
  if (ag.includes('bus') || ag.includes('mybas')) return 'bus';
  if (/\b(KJL|AGL|SPL|PYL|KGL|SAL)\b/.test(code) || /\b(LRT|MRT)\b|KAJANG|KELANA JAYA|PUTRAJAYA LINE|AMPANG LINE|SRI PETALING|SHAH ALAM LINE/i.test(label)) return 'rail';
  if (/\bKTM\b|KOMUTER|\bETS\b|INTERCITY|HEAVY RAIL|COMMUTER/i.test(label)) return 'train';
  return 'bus';
}
export function routeInk(color: string) {
  const hex = routeColor(color).slice(1), [r,g,b] = [0,2,4].map(i => parseInt(hex.slice(i,i+2),16) / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
  return .2126*r + .7152*g + .0722*b > .179 ? '#111111' : '#ffffff';
}
export function normalizeJourneys(data: unknown, agency: string, date: string): Journey[] {
  if (!Array.isArray(data)) return [];
  return data.flatMap(j => {
    if (!j || !Number.isFinite(j.total_minutes) || j.total_minutes < 0 || !Number.isFinite(j.walk_minutes) || j.walk_minutes < 0
      || !Number.isFinite(j.transfers) || j.transfers < 0 || typeof j.route_short_name !== 'string') return [];
    for (const stop of [j.from_stop, j.to_stop]) if (!stop || typeof stop.stop_name !== 'string' || typeof stop.stop_id !== 'string' || !Number.isFinite(stop.distance_m) || stop.distance_m < 0) return [];
    const arrival = serviceTimestamp(date, j.arrival_time || ''), departure = serviceTimestamp(date, j.departure_time || '');
    if (!Number.isFinite(arrival) || !Number.isFinite(departure) || arrival < departure) return [];
    if (j.transfers > 0 && (!Array.isArray(j.legs) || j.legs.length < 2 || j.legs.some((l: Leg) => !l || typeof l.route_short_name !== 'string'))) return [];
    const legs = Array.isArray(j.legs) ? j.legs.map((leg: Leg) => ({ ...leg, route_color: displayLineColor(leg.route_short_name, routeColor(leg.route_color || '')) })) : j.legs;
    return [{ ...j, agency, transfer_stop: j.transfer_stop && typeof j.transfer_stop.stop_name === 'string' ? j.transfer_stop : undefined, route_color: displayLineColor(j.route_short_name, routeColor(j.route_color || '')), legs, destinationTime: arrival + Math.ceil(j.to_stop.distance_m / 78) * 60000 }];
  });
}
export function rankJourneys(items: Journey[], mode: 'fastest' | 'walking' = 'fastest') {
  return [...items].sort((a,b) => mode === 'walking' ? a.walk_minutes - b.walk_minutes || a.destinationTime - b.destinationTime : a.destinationTime - b.destinationTime || a.walk_minutes - b.walk_minutes);
}
export function apiBase(value?: string) {
  const url = new URL(value || 'https://mari-bus.vercel.app');
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost', '127.0.0.1', '10.0.2.2'].includes(url.hostname))) throw new Error('Use an HTTPS MariBus API URL.');
  return url.origin;
}
export async function apiRequest(path: string, params: Record<string,string>, signal: AbortSignal, base?: string): Promise<{data: unknown; notice?: string}> {
  const response = await fetch(`${apiBase(base)}${path}?${new URLSearchParams(params)}`, { signal });
  if (!response.ok) throw new Error(response.status === 429 ? 'Too many searches. Please wait a moment.' : `Transit service unavailable (${response.status}). Try again.`);
  const body = await response.json();
  if (body?.success !== true || !Array.isArray(body.data)) throw new Error('The transit service could not complete this search. Try again.');
  return { data: body.data, notice: typeof body.notice === 'string' ? body.notice : undefined };
}
export function stopPlaces(data: unknown, agency: string): Place[] {
  if (!Array.isArray(data)) return [];
  return data.filter(s => s && typeof s.stop_id === 'string' && s.stop_lat !== null && s.stop_lon !== null).map(s => ({ id: `${agency}:${s.stop_id}`, name: s.stop_name, lat: Number(s.stop_lat), lng: Number(s.stop_lon), kind: agency === 'ktmb' || (agency === 'rapid-rail-kl' && !/^BRT/i.test(s.stop_code||s.stop_id)) ? 'rail' : 'bus' })).filter(validPlace);
}

export function stopSuggestions(data: unknown, agency: string) {
  if (!Array.isArray(data)) return [];
  return data.flatMap(row => stopPlaces([row],agency).map(place => {
    const code = typeof row.stop_code==='string' && /^[A-Za-z0-9-]{1,16}$/.test(row.stop_code) ? row.stop_code : '';
    const kind = agency==='ktmb' ? 'KTM station' : place.kind==='rail' ? 'Rail station' : 'Bus stop';
    return {place,detail:code ? `${kind} · ${code}` : kind};
  }));
}

export function journeyTimingLabel(journey: Leg & { transfers?: number }): string {
  if (journey.timing_source !== 'frequency_estimate') return 'Scheduled';
  if ((journey.transfers || 0) > 0) return 'Estimated';
  const headway = journey.headway_seconds;
  return typeof headway === 'number' && Number.isFinite(headway) && headway > 0
    ? `Estimated · every ${Math.ceil(headway / 60)} min` : 'Estimated';
}

// Retain user-entered labels and permitted coordinates, never persist Google suggestion text.
export function storablePlaces(places:Place[]):Place[]{return places.map(p=>p.source==='google-autocomplete'?{...p,name:p.userLabel||'Saved place'}:p);}
