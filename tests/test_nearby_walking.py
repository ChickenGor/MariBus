"""Keep 5 km stop discovery from producing implausible door-to-door walks."""
import sqlite3
import unittest
from contextlib import contextmanager
from datetime import date
from unittest.mock import patch

import app as maribus


class NearbyWalkBudgetTests(unittest.TestCase):
    def setUp(self):
        self.connection = sqlite3.connect(':memory:')
        self.connection.row_factory = sqlite3.Row
        self.addCleanup(self.connection.close)
        self.connection.executescript('''
            CREATE TABLE stops (agency_id TEXT, stop_id TEXT, stop_name TEXT, stop_code TEXT, stop_lat REAL, stop_lon REAL);
            CREATE TABLE routes (agency_id TEXT, route_id TEXT, route_short_name TEXT,
                route_long_name TEXT, route_color TEXT);
            CREATE TABLE trips (agency_id TEXT, trip_id TEXT, service_id TEXT,
                trip_headsign TEXT, direction_id INTEGER, route_id TEXT);
            CREATE TABLE stop_times (agency_id TEXT, trip_id TEXT, stop_id TEXT,
                arrival_time TEXT, departure_time TEXT, stop_sequence INTEGER);
            INSERT INTO stops VALUES
                ('test','O','Origin','O',3.0,101.6),
                ('test','N','Near destination','N',3.0095,101.6),
                ('test','M','Two kilometres out','M',3.028,101.6),
                ('test','F','Far destination','F',3.037,101.6);
            INSERT INTO routes VALUES ('test','R1','R1','Near route','2563EB'),
                ('test','R2','R2','Far route','76232f');
        ''')
        self.client = maribus.app.test_client()

        @contextmanager
        def database():
            yield self.connection

        patcher = patch.object(maribus, 'db_connection', database)
        patcher.start()
        self.addCleanup(patcher.stop)
        calendars = {date(2026, 12, 1): {'weekday'}}
        patcher = patch.object(maribus, 'active_service_ids', side_effect=lambda connection, agency, day: calendars.get(day, set()))
        patcher.start()
        self.addCleanup(patcher.stop)

    def add_trip(self, trip_id, route_id, destination, departure, arrival):
        self.connection.execute('INSERT INTO trips VALUES (?,?,?,?,?,?)', ('test', trip_id, 'weekday', destination, 0, route_id))
        self.connection.executemany('INSERT INTO stop_times VALUES (?,?,?,?,?,?)', [
            ('test', trip_id, 'O', departure, departure, 1),
            ('test', trip_id, destination, arrival, arrival, 2),
        ])

    def search(self):
        response = self.client.get('/api/journeys/nearby', query_string={
            'agency': 'test', 'from_lat': '3.0', 'from_lng': '101.6',
            'to_lat': '3.01', 'to_lng': '101.6',
            'date': '2026-12-01', 'departure_time': '08:00', 'limit': '8',
        })
        self.assertEqual(response.status_code, 200)
        body = response.json
        self.assertTrue(body['success'])
        return body

    def test_three_kilometre_endpoint_walk_is_not_a_candidate(self):
        self.add_trip('near', 'R1', 'N', '08:10:00', '08:30:00')
        self.add_trip('far', 'R2', 'F', '08:12:00', '08:32:00')
        body = self.search()
        self.assertEqual([journey['trip_id'] for journey in body['data']], ['near'])
        self.assertNotIn('longer walks', body['notice'])

    def test_distant_stop_is_dropped_when_no_walkable_route_exists(self):
        self.add_trip('far', 'R2', 'F', '08:12:00', '08:32:00')
        body = self.search()
        self.assertEqual(body['data'], [])
        self.assertIn('no stops within a walkable distance', body['notice'])

    def test_moderately_long_stop_remains_as_a_last_resort(self):
        self.add_trip('moderate', 'R1', 'M', '08:10:00', '08:30:00')
        body = self.search()
        self.assertEqual([journey['trip_id'] for journey in body['data']], ['moderate'])
        self.assertIn('20-32 minutes', body['notice'])


if __name__ == '__main__':
    unittest.main()
