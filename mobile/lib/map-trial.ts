import type { Feature, Polygon } from 'geojson';
import type { StyleSpecification } from '@maplibre/maplibre-gl-style-spec';
import greyStyle from '../assets/map-grey.json';

export type TrialFix = { latitude: number; longitude: number; accuracy: number | null; timestamp: number };

export function usableFix(fix: TrialFix, now: number, previousTimestamp = 0): boolean {
  return Number.isFinite(fix.latitude) && Math.abs(fix.latitude) <= 90
    && Number.isFinite(fix.longitude) && Math.abs(fix.longitude) <= 180
    && Number.isFinite(fix.timestamp) && fix.timestamp > previousTimestamp
    && now - fix.timestamp <= 30_000 && fix.timestamp <= now + 5_000
    && (fix.accuracy === null || (Number.isFinite(fix.accuracy) && fix.accuracy >= 0));
}

export function accuracyArea(fix: TrialFix): Feature<Polygon> | null {
  if (fix.accuracy === null || fix.accuracy <= 0 || fix.accuracy > 10_000 || Math.abs(fix.latitude) >= 85) return null;
  const angular = fix.accuracy / 6371000;
  const lat = fix.latitude * Math.PI / 180, lon = fix.longitude * Math.PI / 180;
  const ring = Array.from({ length: 49 }, (_, index) => {
    const bearing = index / 48 * Math.PI * 2;
    const latitude = Math.asin(Math.sin(lat) * Math.cos(angular) + Math.cos(lat) * Math.sin(angular) * Math.cos(bearing));
    const longitude = lon + Math.atan2(Math.sin(bearing) * Math.sin(angular) * Math.cos(lat), Math.cos(angular) - Math.sin(lat) * Math.sin(latitude));
    return [longitude * 180 / Math.PI, latitude * 180 / Math.PI];
  });
  ring[48] = [...ring[0]];
  return { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring] } };
}

export function mapStyle(configured?: string): string | StyleSpecification {
  return configured?.startsWith('https://') ? configured : greyStyle as StyleSpecification;
}
