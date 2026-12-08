import json
import os
import tempfile
import threading
import time
from collections import deque
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from unittest.mock import patch
from urllib.parse import parse_qs, urlsplit

import app as maribus
import pedestrian_routing as walking


class FootFixture(BaseHTTPRequestHandler):
    mode = 'ok'
    calls = []
    posts = []

    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        type(self).posts.append((self.path, self.headers.get('Authorization'), body))
        if self.mode in ('unauthorized', 'quota', 'down'):
            self.send_response({'unauthorized': 403, 'quota': 429, 'down': 503}[self.mode])
            self.end_headers()
            self.wfile.write(b'{"error":"provider details must not escape"}')
            return
        start, end = body['coordinates']
        middle = [(start[0] + end[0]) / 2, (start[1] + end[1]) / 2 + .0001]
        points = [start, middle, end]
        length = sum(walking.distance(a, b) for a, b in zip(points, points[1:]))
        if self.mode == 'disconnected':
            points[0][0] += .01
        result = dict(type='FeatureCollection', features=[dict(type='Feature',
            geometry=dict(type='LineString', coordinates=points),
            properties=dict(summary=dict(distance=length, duration=length / 1.25)))])
        if self.mode == 'malformed':
            result['features'][0]['properties']['summary']['duration'] = None
        self.send_response(200)
        self.send_header('Content-Type', 'application/geo+json')
        self.end_headers()
        self.wfile.write(json.dumps(result).encode())

    def do_GET(self):
        type(self).calls.append(self.path)
        if self.mode == 'down':
            self.send_response(503)
            self.end_headers()
            return
        coordinates = urlsplit(self.path).path.rsplit('/', 1)[-1]
        start, end = [list(map(float, value.split(','))) for value in coordinates.split(';')]
        middle = [(start[0] + end[0]) / 2, (start[1] + end[1]) / 2 + .0001]
        points = [start, middle, end]
        if self.mode == 'disconnected':
            points[0][0] += .01
        length = 5000 if self.mode == 'detour' else sum(walking.distance(a, b) for a, b in zip(points, points[1:]))
        body = dict(code='Ok', routes=[dict(distance=length, duration=length / 1.25,
                                           geometry=dict(type='LineString', coordinates=points))])
        if self.mode == 'malformed':
            body['routes'][0]['geometry']['coordinates'][1][0] = None
        self.send_response(200)
        self.send_header('Content-Type', 'application/json')
        self.end_headers()
        self.wfile.write(json.dumps(body).encode())

    def log_message(self, *args):
        pass


class PedestrianRoutingTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = ThreadingHTTPServer(('127.0.0.1', 0), FootFixture)
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()
        cls.url = f'http://127.0.0.1:{cls.server.server_port}'

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        cls.thread.join()

    def setUp(self):
        walking._cache.clear()
        FootFixture.mode, FootFixture.calls = 'ok', []
        self.env = patch.dict(os.environ, {'WALKING_PROVIDER': 'osrm', 'WALKING_OSRM_URL': self.url})
        self.env.start()
        self.addCleanup(self.env.stop)
        self.client = maribus.app.test_client()

    def query(self, start=(101.9, 3.2), end=(101.901, 3.201)):
        return self.client.get('/api/walking-route', query_string=dict(
            from_lon=start[0], from_lat=start[1], to_lon=end[0], to_lat=end[1]))

    def test_http_contract_geometry_cache_and_foot_profile(self):
        response = self.query()
        self.assertEqual(response.status_code, 200)
        route = response.json['data']
        self.assertEqual(route['source'], 'osm')
        self.assertEqual(len(route['segments'][0]['coordinates']), 3)
        self.assertGreater(route['duration_seconds'], 0)
        self.assertIn('/route/v1/foot/', FootFixture.calls[0])
        self.assertEqual(parse_qs(urlsplit(FootFixture.calls[0]).query)['radiuses'], ['15;15'])
        self.query()
        self.assertEqual(len(FootFixture.calls), 1)

    def test_input_and_unconfigured_service(self):
        for start in ((None, 3), ('nan', 3), (181, 3), (101, 86), (101.9, '')):
            self.assertEqual(self.query(start=start).status_code, 400)
        self.assertEqual(self.query(end=(102.9, 3.2)).status_code, 400)
        with patch.dict(os.environ, {'WALKING_OSRM_URL': ''}):
            self.assertEqual(self.query().status_code, 503)
        self.assertEqual(FootFixture.calls, [])

    def test_provider_failures_do_not_invent_walks(self):
        for mode in ('down', 'malformed', 'disconnected'):
            FootFixture.mode = mode
            response = self.query()
            self.assertEqual(response.status_code, 502, mode)
            self.assertFalse(response.json['success'])

    def test_published_alam_sutera_alignment_connects_to_saved_footpath(self):
        FootFixture.mode = 'detour'
        response = self.query((101.65648, 3.05458), (101.656072, 3.054216))
        self.assertEqual(response.status_code, 200)
        route = response.json['data']
        self.assertEqual(route['source'], 'osm+community')
        self.assertIn('walking-path-mx5lhgc5', route['community_path_ids'])
        self.assertIn('alam-sutera-transit-pin-access', route['community_path_ids'])
        self.assertLess(route['distance_m'], 500)
        self.assertLessEqual(len(FootFixture.calls), 5)

    def test_puchong_explicit_stairs_and_bridge_network(self):
        FootFixture.mode = 'detour'
        response = self.query((101.616789, 3.032461), (101.61559, 3.034209))
        self.assertEqual(response.status_code, 200)
        route = response.json['data']
        self.assertEqual(route['source'], 'osm+community')
        self.assertIn('walking-path-mwxh8n4d', route['community_path_ids'])
        self.assertLess(route['distance_m'], 600)
        self.assertNotIn('walking-path-mwxh6uk9', route['community_path_ids'], 'unknown escalator direction is excluded')

    def test_crossing_paths_are_not_connected_by_proximity(self):
        def path(id, coords):
            return dict(id=id, points=coords, raw=[{} for _ in coords])
        a, b = (101.9, 3.2), (101.902, 3.2)
        c, d = (101.901, 3.199), (101.901, 3.201)
        routes = walking.candidates([path('bridge', [a, b]), path('road', [c, d])], a, d)
        self.assertTrue(routes)
        for _, _, _, segments in routes:
            self.assertEqual(len({s['path_id'] for s in segments}), 1)

    def test_snapshot_excludes_drafts_points_and_escalators(self):
        with tempfile.TemporaryDirectory() as directory:
            filename = Path(directory) / 'paths.json'
            filename.write_bytes(json.dumps({'paths':[
                dict(id='draft', status='draft', points=[dict(lat=3, lng=101)] * 2),
                dict(id='entrance', status='published', pathType='entrance', points=[dict(lat=3, lng=101)]),
                dict(id='escalator', status='published', pathType='escalator', points=[dict(lat=3, lng=101)] * 2),
            ]}).encode())
            with patch.dict(os.environ, {'WALKING_PATHS_FILE': str(filename)}):
                self.assertEqual(walking.load_paths()[0], [])


class FreeWalkingProviderTests(unittest.TestCase):
    setUpClass = classmethod(PedestrianRoutingTests.setUpClass.__func__)
    tearDownClass = classmethod(PedestrianRoutingTests.tearDownClass.__func__)
    query = PedestrianRoutingTests.query

    def setUp(self):
        walking._cache.clear()
        walking._ors_windows.clear()
        walking._ors_cooldown.clear()
        FootFixture.mode, FootFixture.posts = 'ok', []
        self.env = patch.dict(os.environ, {'WALKING_PROVIDER': 'openrouteservice',
            'OPENROUTESERVICE_API_KEY': 'fixture-key-not-a-real-secret',
            'OPENROUTESERVICE_BASE_URL': self.url})
        self.env.start()
        self.addCleanup(self.env.stop)
        self.client = maribus.app.test_client()

    def test_real_http_geojson_auth_body_cache_and_provenance(self):
        response = self.query()
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json['data']['provider'], 'openrouteservice')
        path, auth, body = FootFixture.posts[0]
        self.assertEqual(path, '/v2/directions/foot-walking/geojson')
        self.assertEqual(auth, 'fixture-key-not-a-real-secret')
        self.assertEqual(body['coordinates'], [[101.9, 3.2], [101.901, 3.201]])
        self.assertEqual(body['radiuses'], [15, 15])
        self.assertFalse(body['instructions'])
        self.assertNotIn(auth, response.get_data(as_text=True))
        self.query()
        self.assertEqual(len(FootFixture.posts), 1)

    def test_missing_key_and_default_current_host(self):
        with patch.dict(os.environ, {'OPENROUTESERVICE_API_KEY': ''}):
            self.assertEqual(self.query().status_code, 503)
        self.assertEqual(FootFixture.posts, [])
        with patch.dict(os.environ, {'OPENROUTESERVICE_BASE_URL': ''}):
            self.assertEqual(walking.free_provider()[1], 'https://api.heigit.org/openrouteservice')

    def test_quota_and_auth_failure_have_cooldown_no_fallback(self):
        for mode in ('quota', 'unauthorized'):
            walking._ors_cooldown.clear()
            FootFixture.posts, FootFixture.mode = [], mode
            for _ in range(2):
                response = self.query()
                self.assertEqual(response.status_code, 502)
                self.assertNotIn('provider details', response.get_data(as_text=True))
            self.assertEqual(len(FootFixture.posts), 1, 'no immediate retry, paid fallback or repeated invalid-key calls')

    def test_malformed_down_and_disconnected_response(self):
        for mode in ('malformed', 'down', 'disconnected'):
            FootFixture.mode = mode
            self.assertEqual(self.query().status_code, 502, mode)

    def test_free_provider_shortcut_search_is_bounded(self):
        response = self.query((101.65648, 3.05458), (101.656072, 3.054216))
        self.assertEqual(response.status_code, 200)
        self.assertLessEqual(len(FootFixture.posts), 3)

    def test_in_process_quota_guard_blocks_new_call(self):
        provider, base, key = walking.free_provider()
        identity = (base, walking.hashlib.sha256(key.encode()).hexdigest())
        walking._ors_windows[identity] = deque([time.monotonic()] * 40)
        self.assertEqual(self.query().status_code, 502)
        self.assertEqual(FootFixture.posts, [])


if __name__ == '__main__':
    unittest.main()
