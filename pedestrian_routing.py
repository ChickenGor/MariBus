"""Bounded pedestrian previews; contributed geometry never implies field verification."""
import heapq
import hashlib
from collections import deque
import json
import math
import os
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from threading import Lock
from urllib.parse import urlsplit

import requests

_cache = {}
_lock = Lock()


def point(lon, lat):
    if isinstance(lon, bool) or isinstance(lat, bool) or lon is None or lat is None:
        raise ValueError('Invalid walking coordinates.')
    p = (float(lon), float(lat))
    if not all(math.isfinite(v) for v in p) or abs(p[0]) > 180 or abs(p[1]) > 85:
        raise ValueError('Invalid walking coordinates.')
    return p


def distance(a, b):
    x = (a[0] - b[0]) * 111320 * math.cos((a[1] + b[1]) * math.pi / 360)
    return math.hypot(x, (a[1] - b[1]) * 111320)


def segment(kind, coords, metres=None, seconds=None, path_id=None):
    metres = sum(distance(a, b) for a, b in zip(coords, coords[1:])) if metres is None else metres
    result = dict(kind=kind, coordinates=coords, distance_m=round(metres, 2),
                  duration_seconds=round(metres / 1.25 if seconds is None else seconds, 2))
    if path_id:
        result['path_id'] = path_id
    return result


def load_paths():
    filename = os.getenv('WALKING_PATHS_FILE') or str(Path(__file__).parent / 'walking_paths/published.json')
    try:
        data = json.loads(Path(filename).read_text(encoding='utf-8-sig'))
        paths = []
        for raw in data['paths'][:100]:
            if raw.get('status') not in ('published', 'verified') or raw.get('pathType') in ('entrance', 'escalator'):
                continue
            values = raw.get('points', [])
            if not 2 <= len(values) <= 1000 or not isinstance(raw.get('id'), str):
                continue
            pts = [point(p.get('lng'), p.get('lat')) for p in values]
            # Invalid long edges cannot become cross-city community shortcuts.
            if any(distance(a, b) > 500 for a, b in zip(pts, pts[1:])):
                continue
            paths.append(dict(id=raw['id'][:120], points=pts, raw=values))
        return paths, str(data.get('snapshot_date', 'unknown'))[:20]
    except (OSError, ValueError, KeyError, TypeError):
        return [], 'unavailable'


def project(p, a, b):
    scale = math.cos(p[1] * math.pi / 180)
    dx, dy = (b[0] - a[0]) * scale, b[1] - a[1]
    denominator = dx * dx + dy * dy
    t = max(0, min(1, (((p[0] - a[0]) * scale * dx + (p[1] - a[1]) * dy) / denominator) if denominator else 0))
    q = (a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]))
    return distance(p, q), t, q


def candidates(paths, origin, destination):
    """Split explicit saved junctions; no proximity joins across road levels."""
    nodes, edges, vertices, splits = [], [], {}, {}

    def node(p):
        nodes.append(p)
        edges.append([])
        return len(nodes) - 1

    def link(a, b, path_id):
        cost = distance(nodes[a], nodes[b])
        edges[a].append((b, cost, path_id))
        edges[b].append((a, cost, path_id))

    by_id = {p['id']: p for p in paths}
    for path in paths:
        vertices[path['id']] = [node(p) for p in path['points']]
    for path in paths:
        for index, raw in enumerate(path['raw']):
            target = by_id.get(raw.get('junctionPathId'))
            if not target or target is path:
                continue
            p = path['points'][index]
            matches = [(project(p, a, b), i) for i, (a, b) in enumerate(zip(target['points'], target['points'][1:]))]
            (gap, fraction, q), section = min(matches, key=lambda x: x[0][0])
            if gap > .3:
                continue
            junction = node(q)
            splits.setdefault((target['id'], section), []).append((fraction, junction))
            link(vertices[path['id']][index], junction, path['id'])
    for path in paths:
        ids = vertices[path['id']]
        for i in range(len(ids) - 1):
            chain = [ids[i], *[n for _, n in sorted(splits.get((path['id'], i), []))], ids[i + 1]]
            for a, b in zip(chain, chain[1:]):
                link(a, b, path['id'])

    # Only original path endpoints provide external access. Interior crossings
    # and a station's nearest vertex do not silently become entrances.
    endpoints = [n for path in paths for n in (vertices[path['id']][0], vertices[path['id']][-1])]
    starts = sorted((distance(origin, nodes[n]), n) for n in endpoints if distance(origin, nodes[n]) <= 800)[:8]
    ends = [(distance(destination, nodes[n]), n) for n in endpoints if distance(destination, nodes[n]) <= 800]
    result = []
    for access, start in starts:
        costs, previous, queue = {start: 0}, {}, [(0, start)]
        while queue:
            cost, current = heapq.heappop(queue)
            if cost != costs[current]:
                continue
            for target, length, path_id in edges[current]:
                value = cost + length
                if value < costs.get(target, math.inf):
                    costs[target], previous[target] = value, (current, path_id)
                    heapq.heappush(queue, (value, target))
        for egress, end in ends:
            if end == start or end not in costs or costs[end] < 2:
                continue
            route, current = [], end
            while current != start:
                prior, path_id = previous[current]
                route.append(segment('community', [nodes[prior], nodes[current]], path_id=path_id))
                current = prior
            route.reverse()
            result.append((access + costs[end] + egress, nodes[start], nodes[end], route))
    # Different candidate endpoints only; do not spend requests on identical geometry.
    unique = {}
    # First test the closest external access pair, so a complete saved bridge
    # isn't crowded out by shorter fragments with unknown road connectors.
    ordered = sorted(result, key=lambda x: (distance(origin, x[1]) + distance(x[2], destination), x[0]))
    if ordered:
        ordered = [ordered[0], *sorted(result, key=lambda x: x[0])]
    for item in ordered:
        unique.setdefault((item[1], item[2]), item)
    return list(unique.values())[:2]


def router_url():
    base = os.getenv('WALKING_OSRM_URL', '').strip().rstrip('/')
    parsed = urlsplit(base)
    if not base:
        raise RuntimeError('Pedestrian routing is not configured on the server.')
    if parsed.username or parsed.password or parsed.query or parsed.fragment or not parsed.hostname:
        raise RuntimeError('Pedestrian router configuration is invalid.')
    if parsed.scheme != 'https' and not (parsed.scheme == 'http' and parsed.hostname in ('localhost', '127.0.0.1', '::1')):
        raise RuntimeError('Pedestrian router requires HTTPS.')
    return base


def road_segments(geometry, metres, seconds, origin, destination):
    raw = geometry['coordinates']
    if geometry['type'] != 'LineString' or not 2 <= len(raw) <= 20000:
        return None
    points = [point(*p) for p in raw]
    metres, seconds = float(metres), float(seconds)
    if not all(math.isfinite(n) and n >= 0 for n in (metres, seconds)) or metres > 50000 or seconds > 86400:
        return None
    measured = sum(distance(a, b) for a, b in zip(points, points[1:]))
    if metres + 5 < measured * .8 or seconds + 1 < metres / 3:
        return None
    gaps = (distance(origin, points[0]), distance(points[-1], destination))
    if max(gaps) > 15:
        return None
    segments = []
    if gaps[0] > .3:
        segments.append(segment('gap', [origin, points[0]]))
    segments.append(segment('osm', points, metres, seconds))
    if gaps[1] > .3:
        segments.append(segment('gap', [points[-1], destination]))
    return segments


_ors_windows = {}
_ors_cooldown = {}


def free_provider():
    provider = os.getenv('WALKING_PROVIDER', '').strip().lower()
    if not provider:
        provider = 'openrouteservice' if os.getenv('OPENROUTESERVICE_API_KEY', '').strip() else 'osrm'
    if provider == 'osrm':
        return provider, router_url(), ''
    if provider != 'openrouteservice':
        raise RuntimeError('Unknown pedestrian routing provider.')
    key = os.getenv('OPENROUTESERVICE_API_KEY', '').strip()
    if not key:
        raise RuntimeError('The free walking service needs its server API key.')
    base = (os.getenv('OPENROUTESERVICE_BASE_URL', '').strip() or 'https://api.heigit.org/openrouteservice').rstrip('/')
    parsed = urlsplit(base)
    if parsed.username or parsed.password or parsed.query or parsed.fragment or not parsed.hostname:
        raise RuntimeError('Walking service URL is invalid.')
    if parsed.scheme != 'https' and not (parsed.scheme == 'http' and parsed.hostname in ('localhost', '127.0.0.1', '::1')):
        raise RuntimeError('Walking service requires HTTPS.')
    return provider, base, key


def ors_route(base, key, origin, destination):
    if distance(origin, destination) <= .3:
        return []
    identity = (base, hashlib.sha256(key.encode()).hexdigest())
    cache_key = ('openrouteservice', identity, origin, destination)
    now = time.monotonic()
    with _lock:
        cached = _cache.get(cache_key)
        if cached and cached[0] > now:
            return cached[1]
        if _ors_cooldown.get(identity, 0) > now:
            return None
        if identity not in _ors_windows and len(_ors_windows) >= 16:
            oldest = next(iter(_ors_windows))
            _ors_windows.pop(oldest, None)
            _ors_cooldown.pop(oldest, None)
        window = _ors_windows.setdefault(identity, deque())
        while window and window[0] <= now - 60:
            window.popleft()
        if len(window) >= 40:
            return None
        window.append(now)
    try:
        response = requests.post(f'{base}/v2/directions/foot-walking/geojson',
            json=dict(coordinates=[origin, destination], radiuses=[15, 15],
                      instructions=False, preference='recommended'),
            headers={'Authorization': key, 'Accept': 'application/geo+json',
                     'User-Agent': 'MariBus/0.1 (+https://mari-bus.vercel.app)'},
            timeout=(2, 4), allow_redirects=False)
        if response.status_code in (401, 403, 429):
            with _lock:
                _ors_cooldown[identity] = time.monotonic() + 60
            return None
        response.raise_for_status()
        data = response.json()
        if data.get('type') != 'FeatureCollection':
            return None
        feature = data['features'][0]
        summary = feature['properties']['summary']
        segments = road_segments(feature['geometry'], summary['distance'], summary['duration'], origin, destination)
        if segments is not None:
            with _lock:
                if len(_cache) >= 512:
                    _cache.pop(next(iter(_cache)))
                _cache[cache_key] = (time.monotonic() + 900, segments)
        return segments
    except (requests.RequestException, ValueError, KeyError, IndexError, TypeError):
        return None


def osm_route(base, origin, destination):
    if distance(origin, destination) <= .3:
        return []
    key = (base, origin, destination)
    with _lock:
        cached = _cache.get(key)
        if cached and cached[0] > time.monotonic():
            return cached[1]
    try:
        coords = ';'.join(f'{p[0]:.7f},{p[1]:.7f}' for p in (origin, destination))
        response = requests.get(f'{base}/route/v1/foot/{coords}',
                                params=dict(overview='full', geometries='geojson', steps='false',
                                            radiuses='15;15', generate_hints='false'),
                                headers={'User-Agent': 'MariBus/0.1 pedestrian-preview'},
                                timeout=(2, 4), allow_redirects=False)
        response.raise_for_status()
        data = response.json()
        if data.get('code') != 'Ok':
            return None
        route = data['routes'][0]
        segments = road_segments(route['geometry'], route['distance'], route['duration'], origin, destination)
        if segments is None:
            return None
        with _lock:
            if len(_cache) >= 512:
                _cache.pop(next(iter(_cache)))
            _cache[key] = (time.monotonic() + 900, segments)
        return segments
    except (requests.RequestException, ValueError, KeyError, IndexError, TypeError):
        return None


def walking_route(origin, destination):
    if distance(origin, destination) > 10000:
        raise ValueError('Walking endpoints must be within 10 km.')
    provider, base, key = free_provider()
    paths, snapshot_date = load_paths()
    options = candidates(paths, origin, destination)[:1 if provider == 'openrouteservice' else 2]
    pairs = [(origin, destination)]
    for _, start, end, _ in options:
        pairs.extend(((origin, start), (end, destination)))
    # At most five bounded calls. No search over every saved path's road connectors.
    with ThreadPoolExecutor(max_workers=5) as executor:
        results = list(executor.map(lambda pair: ors_route(base, key, *pair) if provider == 'openrouteservice' else osm_route(base, *pair), pairs))
    routes = [results[0]] if results[0] is not None else []
    for i, (_, _, _, saved) in enumerate(options):
        access, egress = results[1 + i * 2:3 + i * 2]
        if access is not None and egress is not None:
            routes.append([*access, *saved, *egress])
    if not routes:
        raise ConnectionError('No connected pedestrian route was returned. Walking remains approximate.')
    best = min(routes, key=lambda r: sum(s['duration_seconds'] for s in r))
    ids = sorted({s['path_id'] for s in best if 'path_id' in s})
    return dict(segments=best, distance_m=round(sum(s['distance_m'] for s in best)),
                duration_seconds=math.ceil(sum(s['duration_seconds'] for s in best)),
                source='osm+community' if ids else 'osm', community_path_ids=ids,
                snapshot_date=snapshot_date, provider=provider)
