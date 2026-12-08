import json
import os
import tempfile
import threading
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
        self.env = patch.dict(os.environ, {'WALKING_OSRM_URL': self.url})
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


if __name__ == '__main__':
    unittest.main()
