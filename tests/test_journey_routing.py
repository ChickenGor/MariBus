"""Execute routing endpoints against a small, deterministic timetable."""
import sqlite3
import unittest
from contextlib import contextmanager
from datetime import date
from unittest.mock import patch

import app as maribus


class JourneyRoutingTests(unittest.TestCase):
    def setUp(self):
        self.connection = sqlite3.connect(':memory:')
        self.connection.row_factory = sqlite3.Row
        self.addCleanup(self.connection.close)
        self.connection.executescript('''
            CREATE TABLE stops (agency_id TEXT, stop_id TEXT, stop_name TEXT);
            CREATE TABLE routes (agency_id TEXT, route_id TEXT, route_short_name TEXT,
                route_long_name TEXT, route_color TEXT);
            CREATE TABLE trips (agency_id TEXT, trip_id TEXT, service_id TEXT,
                trip_headsign TEXT, direction_id INTEGER, route_id TEXT);
            CREATE TABLE stop_times (agency_id TEXT, trip_id TEXT, stop_id TEXT,
                arrival_time TEXT, departure_time TEXT, stop_sequence INTEGER);
            INSERT INTO stops VALUES ('test','O','Origin'), ('test','D','Destination');
            INSERT INTO routes VALUES ('test','R','R','Route R','76232f');
        ''')
        self.client = maribus.app.test_client()

        @contextmanager
        def database():
            yield self.connection

        patcher = patch.object(maribus, 'db_connection', database)
        patcher.start()
        self.addCleanup(patcher.stop)
        calendars = {date(2026, 12, 1): {'weekday'}, date(2026, 12, 2): {'special'}}
        patcher = patch.object(maribus, 'active_service_ids', side_effect=lambda connection, agency, day: calendars.get(day, set()))
        patcher.start()
        self.addCleanup(patcher.stop)

    def add_trip(self, trip_id, service, departure, arrival):
        self.connection.execute('INSERT INTO trips VALUES (?,?,?,?,?,?)', ('test', trip_id, service, 'Destination', 0, 'R'))
        self.connection.executemany('INSERT INTO stop_times VALUES (?,?,?,?,?,?)', [
            ('test', trip_id, 'O', departure, departure, 1),
            ('test', trip_id, 'D', arrival, arrival, 2),
        ])

    def search(self, day, clock):
        response = self.client.get('/api/journeys', query_string={
            'agency': 'test', 'from_stop': 'O', 'to_stop': 'D',
            'date': day, 'departure_time': clock,
        })
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.json['success'])
        return response.json['data']

    def test_late_search_includes_next_calendar_and_excludes_wrong_calendar(self):
        self.add_trip('tonight', 'weekday', '23:55:00', '24:15:00')
        self.add_trip('tomorrow', 'special', '00:20:00', '00:40:00')
        self.add_trip('wrong-day', 'weekday', '00:25:00', '00:45:00')
        trips = self.search('2026-12-01', '23:50')
        self.assertEqual([trip['trip_id'] for trip in trips], ['tonight', 'tomorrow'])
        self.assertEqual(trips[1]['departure_time'], '24:20')
        self.assertEqual(trips[1]['wait_minutes'], 30)

    def test_previous_service_day_extended_trip_remains_boardable(self):
        self.add_trip('overnight', 'weekday', '24:20:00', '24:40:00')
        trips = self.search('2026-12-02', '00:10')
        self.assertEqual(len(trips), 1)
        self.assertEqual(trips[0]['service_date'], '2026-12-01')
        self.assertEqual(trips[0]['duration_minutes'], 20)

    def test_passed_departure_is_not_rolled_forward(self):
        self.add_trip('missed', 'weekday', '08:00:00', '08:20:00')
        self.assertEqual(self.search('2026-12-01', '08:10'), [])

    def test_frequency_trains_exist_at_noon_and_are_estimates(self):
        self.add_trip('template', 'weekday', '6:00:00', '6:02:00')
        self.connection.execute('CREATE TABLE frequencies (agency_id TEXT, trip_id TEXT, start_time TEXT, end_time TEXT, headway_secs INTEGER, exact_times INTEGER)')
        self.connection.execute("INSERT INTO frequencies VALUES ('test','template','6:00:00','24:00:00',300,NULL)")
        trips = self.search('2026-12-01', '12:00')
        self.assertEqual(len(trips), 6)
        self.assertEqual(trips[0]['departure_time'], '12:00')
        self.assertEqual(trips[0]['arrival_time'], '12:02')
        self.assertEqual(trips[0]['timing_source'], 'frequency_estimate')
        self.assertEqual(trips[0]['headway_seconds'], 300)
        self.assertEqual(self.search('2026-12-01', '23:59'), [])

    def test_unpadded_exact_times_are_compared_numerically(self):
        self.add_trip('morning', 'weekday', '6:05:00', '6:20:00')
        trips = self.search('2026-12-01', '06:00')
        self.assertEqual(trips[0]['departure_time'], '06:05')
        self.assertEqual(trips[0]['timing_source'], 'scheduled')

    def test_frequency_offsets_follow_first_stop_and_cross_midnight(self):
        from transit_frequency import instances
        row = {'departure_time':'6:10:00', 'arrival_time':'6:20:00'}
        periods = [{'start_time':'23:55:00','end_time':'24:05:00','headway_secs':300,'exact_times':1}]
        rows = list(instances(row, periods, 21600, 86400, 90000, maribus.gtfs_seconds))
        self.assertEqual([r['departure_time'] for r in rows], [86700, 87000])
        self.assertTrue(all(r['timing_source']=='scheduled' for r in rows))
        self.assertEqual(rows[0]['arrival_time']-rows[0]['departure_time'], 600)
        self.assertEqual(list(instances(row,[{**periods[0],'headway_secs':0}],21600,0,90000,maribus.gtfs_seconds)), [])


if __name__ == '__main__':
    unittest.main()
