import os
import tempfile
import sqlite3
import unittest
from unittest.mock import patch, MagicMock
from datetime import datetime, date

import app as maribus


class MariBusApiTests(unittest.TestCase):
    def test_arrival_deadline_transfer_can_leave_previous_evening(self):
        connection = MagicMock()
        transfer = {'stop_id': 'X', 'stop_name': 'Interchange', 'stop_lat': 3.0, 'stop_lon': 101.0}
        connection.execute.return_value.fetchall.return_value = [transfer]
        common = {'trip_headsign': 'Destination', 'direction_id': 0, 'route_short_name': 'A', 'route_long_name': 'A', 'route_color': '2563eb'}
        first = {**common, 'origin_stop_id': 'O', 'transfer_stop_id': 'X', 'departure_time': '-00:10:00', 'arrival_time': '00:00:00', 'trip_id': 'first', 'route_id': 'A'}
        second = {**common, 'transfer_stop_id': 'X', 'transfer_stop_name': 'Interchange', 'destination_stop_id': 'D', 'departure_time': '00:05:00', 'arrival_time': '00:20:00', 'trip_id': 'second', 'route_id': 'B'}
        origin = {'O': {'stop_id': 'O', 'distance_m': 0}}
        destination = {'D': {'stop_id': 'D', 'distance_m': 0}}
        with patch.object(maribus, 'service_day_journey_rows', side_effect=[[first], [second]]):
            trips = maribus.one_transfer_journeys(connection, 'test', origin, destination, {'daily'}, 1800, date(2026, 12, 2), 'arrive_by')
        self.assertEqual(len(trips), 1)
        self.assertEqual(trips[0]['departure_time'], '-00:10')
        self.assertEqual(trips[0]['total_minutes'], 30)
        self.assertEqual(trips[0]['wait_minutes'], 0)
        frequency_first = {**first, 'timing_source': 'frequency_estimate', 'headway_seconds': 300}
        with patch.object(maribus, 'service_day_journey_rows', side_effect=[[frequency_first], [second]]):
            mixed = maribus.one_transfer_journeys(connection, 'test', origin, destination, {'daily'}, 1800, date(2026, 12, 2), 'arrive_by')
        self.assertEqual(mixed[0]['timing_source'], 'frequency_estimate')
        self.assertEqual(mixed[0]['legs'][0]['timing_source'], 'frequency_estimate')
        self.assertEqual(mixed[0]['legs'][1]['timing_source'], 'scheduled')

        with patch.object(maribus, 'service_day_journey_rows', side_effect=[[first], [second]]):
            late = maribus.one_transfer_journeys(connection, 'test', origin, destination, {'daily'}, 600, date(2026, 12, 2), 'arrive_by')
        self.assertEqual(late, [])

    def test_journey_rows_cross_service_dates_without_reusing_calendar(self):
        connection = sqlite3.connect(':memory:')
        connection.row_factory = sqlite3.Row
        self.addCleanup(connection.close)
        connection.execute('CREATE TABLE trips (trip_id TEXT, service_id TEXT, departure_time TEXT, arrival_time TEXT)')
        connection.executemany('INSERT INTO trips VALUES (?, ?, ?, ?)', [
            ('late', 'today', '23:55:00', '24:15:00'),
            ('early', 'tomorrow', '00:20:00', '00:40:00'),
            ('wrong-calendar', 'today', '00:25:00', '00:45:00'),
            ('extended', 'yesterday', '24:20:00', '24:40:00'),
        ])
        day = date(2026, 12, 1)
        calendars = {day: {'today'}, day + maribus.timedelta(days=1): {'tomorrow'}, day - maribus.timedelta(days=1): {'yesterday'}}
        sql = 'SELECT * FROM trips t WHERE t.service_id IN (?,?,?) AND t.departure_time BETWEEN ? AND ?'
        services = ['today', 'tomorrow', 'yesterday']
        with patch.object(maribus, 'active_service_ids', side_effect=lambda connection, agency, day: calendars[day]):
            rows = maribus.service_day_journey_rows(connection, sql, [*services, '23:50:00', '28:50:00'], 'test', day, services)
            early = maribus.service_day_journey_rows(connection, sql, [*services, '00:10:00', '05:10:00'], 'test', day, services)
        self.assertEqual({row['trip_id'] for row in rows}, {'late', 'early'})
        self.assertEqual(next(row for row in rows if row['trip_id'] == 'early')['departure_time'], '24:20:00')
        self.assertIn('extended', {row['trip_id'] for row in early})
        with patch.object(maribus, 'active_service_ids', side_effect=lambda connection, agency, day: calendars[day]):
            # A deadline shortly after midnight must inspect yesterday's calendar.
            calendars[day - maribus.timedelta(days=1)] = {'today'}
            overnight = maribus.service_day_journey_rows(connection, sql, [*services, '-04:30:00', '00:30:00'], 'test', day, services)
        previous = next(row for row in overnight if row['trip_id'] == 'late')
        self.assertEqual(previous['departure_time'], '-00:05:00')
        self.assertEqual(maribus.gtfs_seconds(previous['departure_time']), -300)
        self.assertEqual(maribus.gtfs_seconds(previous['arrival_time']), 900)

    def test_arrivals_use_each_service_calendar_and_previous_day_extended_time(self):
        now = datetime(2026, 12, 1, 0, 10, tzinfo=maribus.MALAYSIA_TIME)
        rows = [
            {"service_id": "yesterday", "arrival_time": "24:20:00", "departure_time": "24:20:00"},
            {"service_id": "today", "arrival_time": "00:30:00", "departure_time": "00:30:00"},
            {"service_id": "tomorrow", "arrival_time": "00:05:00", "departure_time": "00:05:00"},
        ]
        connection = MagicMock()
        connection.execute.return_value.fetchall.return_value = rows
        database = MagicMock()
        database.__enter__.return_value = connection
        calendars = {date(2026, 11, 30): {"yesterday"}, date(2026, 12, 1): {"today"}, date(2026, 12, 2): {"tomorrow"}}
        with patch.object(maribus, "malaysia_now", return_value=now), patch.object(maribus, "db_connection", return_value=database), patch.object(maribus, "table_exists", return_value=True), patch.object(maribus, "active_service_ids", side_effect=lambda connection, agency, day: calendars[day]):
            response = self.client.get('/api/stops/test/arrivals')
        self.assertEqual(response.status_code, 200)
        arrivals = response.get_json()["data"]
        self.assertEqual([item["minutes"] for item in arrivals], [10, 20, 1435])
        self.assertEqual(arrivals[0]["service_date"], "2026-11-30")
        self.assertTrue(arrivals[0]["arrival_at"].endswith("+08:00"))

    @classmethod
    def setUpClass(cls):
        cls.original_database_path = maribus.DATABASE_PATH
        # Exercise the same lazy per-operator package path used by Vercel,
        # even when a developer has the large unified database locally.
        cls.missing_database = os.path.join(tempfile.gettempdir(), "maribus-test-no-unified.db")
        if os.path.exists(cls.missing_database):
            os.remove(cls.missing_database)
        maribus.DATABASE_PATH = cls.missing_database
        maribus._agency_database_paths.clear()
        maribus._rate_limit_buckets.clear()
        maribus.app.config.update(TESTING=True)
        cls.client = maribus.app.test_client()

    @classmethod
    def tearDownClass(cls):
        maribus.DATABASE_PATH = cls.original_database_path
        if os.path.exists(cls.missing_database):
            os.remove(cls.missing_database)

    def setUp(self):
        maribus._rate_limit_buckets.clear()

    def test_health_reports_packaged_operator_databases(self):
        response = self.client.get("/api/health")
        payload = response.get_json()
        self.assertEqual(response.status_code, 200)
        self.assertTrue(payload["success"])
        self.assertTrue(payload["database"])
        self.assertIn("mybas-ipoh", payload["packaged_agencies"])
        self.assertIn("rapid-bus-penang", payload["packaged_agencies"])

    def test_readiness_reports_missing_variables_without_secret_values(self):
        environment = {
            "GOOGLE_MAPS_API_KEY": "maps-secret",
            "GOOGLE_ROADS_API_KEY": "",
            "FIREBASE_API_KEY": "firebase-secret",
            "FIREBASE_AUTH_DOMAIN": "",
            "FIREBASE_PROJECT_ID": "",
            "FIREBASE_STORAGE_BUCKET": "",
            "FIREBASE_MESSAGING_SENDER_ID": "",
            "FIREBASE_APP_ID": "",
            "FIREBASE_VAPID_KEY": "",
            "OTP_GRAPHQL_URL": "",
            "RESEND_API_KEY": "resend-secret",
            "FEEDBACK_TO_EMAIL": "",
        }
        with patch.dict(os.environ, environment):
            response = self.client.get("/api/readiness")
        payload = response.get_json()
        response_text = response.get_data(as_text=True)
        self.assertEqual(response.status_code, 200)
        self.assertFalse(payload["ready"])
        self.assertFalse(payload["operational"])
        self.assertTrue(payload["services"]["google_maps"]["configured"])
        self.assertTrue(payload["services"]["road_geometry"]["configured"])
        self.assertFalse(payload["services"]["multimodal_routing"]["required"])
        self.assertIn("FIREBASE_AUTH_DOMAIN", payload["services"]["firebase"]["missing"])
        self.assertNotIn("maps-secret", response_text)
        self.assertNotIn("firebase-secret", response_text)
        self.assertNotIn("resend-secret", response_text)

    def test_readiness_is_ready_when_all_services_are_configured(self):
        environment = {
            "GOOGLE_MAPS_API_KEY": "configured",
            "FIREBASE_API_KEY": "configured",
            "FIREBASE_AUTH_DOMAIN": "configured",
            "FIREBASE_PROJECT_ID": "configured",
            "FIREBASE_STORAGE_BUCKET": "configured",
            "FIREBASE_MESSAGING_SENDER_ID": "configured",
            "FIREBASE_APP_ID": "configured",
            "FIREBASE_VAPID_KEY": "configured",
            "OTP_GRAPHQL_URL": "https://otp.example/graphql",
            "RESEND_API_KEY": "configured",
            "FEEDBACK_TO_EMAIL": "feedback@example.com",
        }
        with patch.dict(os.environ, environment):
            response = self.client.get("/api/readiness")
        self.assertTrue(response.get_json()["ready"])

    def test_readiness_is_operational_without_optional_otp(self):
        environment = {
            "GOOGLE_MAPS_API_KEY": "configured",
            "FIREBASE_API_KEY": "configured",
            "FIREBASE_AUTH_DOMAIN": "configured",
            "FIREBASE_PROJECT_ID": "configured",
            "FIREBASE_STORAGE_BUCKET": "configured",
            "FIREBASE_MESSAGING_SENDER_ID": "configured",
            "FIREBASE_APP_ID": "configured",
            "FIREBASE_VAPID_KEY": "configured",
            "OTP_GRAPHQL_URL": "",
            "RESEND_API_KEY": "configured",
            "FEEDBACK_TO_EMAIL": "feedback@example.com",
        }
        with patch.dict(os.environ, environment):
            response = self.client.get("/api/readiness")
        payload = response.get_json()
        self.assertTrue(payload["ready"])
        self.assertTrue(payload["operational"])
        self.assertFalse(payload["optional_features"]["multimodal_routing"]["configured"])

    def test_default_operator_uses_packaged_database(self):
        response = self.client.get("/api/routes/search", query_string={"q": "T100"})
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.get_json()["success"])
        self.assertFalse(os.path.exists(self.missing_database))

    def test_invalid_operator_is_rejected_without_creating_database(self):
        response = self.client.get("/api/routes/search", query_string={"agency": "not-an-operator", "q": "A34"})
        self.assertEqual(response.status_code, 400)
        self.assertFalse(response.get_json()["success"])
        self.assertFalse(os.path.exists(self.missing_database))

    def test_ipoh_a34_route_contains_ordered_stops_and_shape(self):
        search = self.client.get("/api/routes/search", query_string={"agency": "mybas-ipoh", "q": "A34"})
        choices = search.get_json()["data"]
        self.assertGreaterEqual(len(choices), 2)
        choice = choices[0]
        response = self.client.get(
            f"/api/routes/{choice['route_id']}",
            query_string={"agency": "mybas-ipoh", "trip_id": choice["trip_id"], "direction_id": choice["direction_id"]},
        )
        data = response.get_json()["data"]
        self.assertEqual(response.status_code, 200)
        self.assertGreaterEqual(len(data["stops"]), 40)
        self.assertGreaterEqual(len(data["shape"]), 2)
        self.assertNotEqual(data["stops"][0]["stop_id"], data["stops"][-1]["stop_id"])

    def test_rapid_penang_route_is_available(self):
        response = self.client.get("/api/routes/search", query_string={"agency": "rapid-bus-penang", "q": "101"})
        choices = response.get_json()["data"]
        self.assertEqual(response.status_code, 200)
        self.assertGreaterEqual(len(choices), 2)
        self.assertEqual(choices[0]["route_short_name"], "101")

    def test_estimated_fares_are_monotonic(self):
        short = maribus.estimated_fare_for_distance("rapid-bus-penang", 5)
        long = maribus.estimated_fare_for_distance("rapid-bus-penang", 30)
        mybas = maribus.estimated_fare_for_distance("mybas-ipoh", 12)
        self.assertLess(short["adult_rm"], long["adult_rm"])
        self.assertGreater(mybas["adult_rm"], 0)
        self.assertTrue(mybas["estimated"])

    def test_feedback_validation_does_not_contact_email_provider(self):
        with patch.dict(os.environ, {"RESEND_API_KEY": "", "FEEDBACK_TO_EMAIL": ""}):
            response = self.client.post("/api/feedback", data={"message": "short"})
        self.assertEqual(response.status_code, 503)

    def test_unknown_page_returns_404(self):
        response = self.client.get("/not-a-maribus-page")
        self.assertEqual(response.status_code, 404)

    def test_favicon_is_available_and_cacheable(self):
        response = self.client.get("/favicon.ico")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.mimetype, "image/svg+xml")
        self.assertIn("max-age=2592000", response.headers["Cache-Control"])
        self.assertIn(b"<svg", response.data)
        response.close()

    def test_privacy_terms_and_account_pages_are_available(self):
        for path in ("/privacy-policy", "/terms", "/account"):
            with self.subTest(path=path):
                response = self.client.get(path)
                self.assertEqual(response.status_code, 200)
                response.close()

    def test_messaging_service_worker_is_root_scoped_and_not_cached(self):
        response = self.client.get("/firebase-messaging-sw.js")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.headers["Service-Worker-Allowed"], "/")
        self.assertEqual(response.headers["Cache-Control"], "no-cache")
        self.assertIn(b"firebase.messaging", response.data)

    def test_api_responses_include_security_headers(self):
        response = self.client.get("/api/health")
        self.assertEqual(response.headers["X-Content-Type-Options"], "nosniff")
        self.assertEqual(response.headers["X-Frame-Options"], "SAMEORIGIN")
        self.assertIn("geolocation=(self)", response.headers["Permissions-Policy"])

    def test_live_feed_metadata_reports_provenance_and_staleness(self):
        with patch.object(maribus, "LIVE_STALE_SECONDS", 90):
            fresh = maribus.live_feed_metadata(970, 1000)
            stale = maribus.live_feed_metadata(900, 1000)
        self.assertEqual(fresh["source"], "gtfs-realtime-vehicle-positions")
        self.assertEqual(fresh["age_seconds"], 30)
        self.assertFalse(fresh["is_stale"])
        self.assertTrue(stale["is_stale"])

    def test_feedback_rate_limit_returns_retry_after(self):
        maribus._rate_limit_buckets.clear()
        with patch.dict(os.environ, {"RESEND_API_KEY": "", "FEEDBACK_TO_EMAIL": ""}):
            responses = [
                self.client.post("/api/feedback", data={"message": "A valid feedback message"})
                for _ in range(6)
            ]
        self.assertEqual(responses[-1].status_code, 429)
        self.assertGreaterEqual(int(responses[-1].headers["Retry-After"]), 1)

    def test_oversized_feedback_is_rejected(self):
        response = self.client.post(
            "/api/feedback",
            data=b"x" * (maribus.app.config["MAX_CONTENT_LENGTH"] + 1),
            content_type="application/octet-stream",
        )
        self.assertEqual(response.status_code, 413)


if __name__ == "__main__":
    unittest.main()
