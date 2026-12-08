import io
import sqlite3
import tempfile
import unittest
from unittest.mock import patch
import zipfile
from pathlib import Path
from build_static_db import create_tables, import_csv
from refresh_agency_database import refresh
from validate_gtfs_db import validate


class FrequencyImportTests(unittest.TestCase):
    def test_optional_exact_times_is_imported_without_becoming_exact(self):
        connection = sqlite3.connect(':memory:')
        self.addCleanup(connection.close)
        create_tables(connection)
        payload = io.BytesIO()
        with zipfile.ZipFile(payload, 'w') as archive:
            archive.writestr('frequencies.txt', 'trip_id,start_time,end_time,headway_secs\nSPL,6:00:00,24:00:00,300\n')
        with zipfile.ZipFile(payload) as archive:
            self.assertEqual(import_csv(connection, archive, 'rail', 'frequencies'), 1)
        self.assertEqual(connection.execute('SELECT headway_secs,exact_times FROM frequencies').fetchone(), (300,''))

    def test_incomplete_refresh_leaves_original_database_untouched(self):
        with tempfile.TemporaryDirectory() as directory:
            target, archive = Path(directory)/'data.db', Path(directory)/'incomplete.zip'
            connection = sqlite3.connect(target)
            create_tables(connection)
            connection.commit()
            connection.close()
            original = target.read_bytes()
            with zipfile.ZipFile(archive, 'w') as zipped:
                zipped.writestr('frequencies.txt', 'trip_id,start_time,end_time,headway_secs\n')
            with self.assertRaisesRegex(ValueError, 'Incomplete'):
                refresh('rapid-rail-kl', target, archive)
            self.assertEqual(target.read_bytes(), original)
            self.assertEqual(list(Path(directory).glob('agency-refresh-*.db')), [])

    def test_validator_rejects_invalid_frequency_data(self):
        with tempfile.TemporaryDirectory() as directory:
            target = Path(directory)/'data.db'
            connection = sqlite3.connect(target)
            create_tables(connection)
            connection.execute("INSERT INTO frequencies VALUES ('rail','missing','06:00:00','07:00:00',0,0)")
            connection.commit()
            connection.close()
            self.assertTrue(any('invalid frequency interval' in e for e in validate(target)['errors']))

    def test_refresh_validation_detects_frequency_drop_from_baseline(self):
        with tempfile.TemporaryDirectory() as directory:
            target = Path(directory)/'data.db'
            connection = sqlite3.connect(target)
            create_tables(connection)
            connection.commit()
            connection.close()
            with patch('validate_gtfs_db.compressed_database_metrics', return_value={'frequencies':106}):
                errors = validate(target, directory)['errors']
            self.assertTrue(any('frequencies dropped' in e for e in errors))


if __name__ == '__main__':
    unittest.main()
