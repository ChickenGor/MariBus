"""Refresh one agency with the standard importer/validator, preserving other feeds."""
import argparse
from contextlib import closing
import io
import os
import sqlite3
import tempfile
import zipfile
from pathlib import Path
import requests
from build_static_db import SCHEMAS, STATIC_URLS, import_csv, package_agency_databases
from validate_gtfs_db import validate


def refresh(agency, database='gtfs_static.db', archive_path=None):
    target = Path(database).resolve()
    if not target.is_file():
        raise ValueError('Build the full database first; a single-agency refresh must preserve other feeds.')
    payload = Path(archive_path).read_bytes() if archive_path else None
    if payload is None:
        response = requests.get(STATIC_URLS[agency], timeout=60)
        response.raise_for_status()
        payload = response.content
    fd, name = tempfile.mkstemp(prefix='agency-refresh-', suffix='.db', dir=target.parent)
    os.close(fd)
    try:
        with closing(sqlite3.connect(target)) as source, closing(sqlite3.connect(name)) as destination:
            source.backup(destination)
            destination.execute('''CREATE TABLE IF NOT EXISTS frequencies (
                agency_id TEXT, trip_id TEXT, start_time TEXT, end_time TEXT,
                headway_secs INTEGER, exact_times INTEGER)''')
            destination.execute('CREATE INDEX IF NOT EXISTS idx_frequencies_trip ON frequencies(agency_id,trip_id)')
            with zipfile.ZipFile(io.BytesIO(payload)) as archive:
                counts = {}
                for table in SCHEMAS:
                    destination.execute(f'DELETE FROM {table} WHERE agency_id=?', (agency,))
                    counts[table] = import_csv(destination, archive, agency, table)
            if any(not counts[t] for t in ('routes', 'trips', 'stops', 'stop_times')):
                raise ValueError('Incomplete agency feed; existing database preserved.')
            if agency == 'rapid-rail-kl' and not counts['frequencies']:
                raise ValueError('Rail frequency data missing; existing database preserved.')
            destination.execute('DELETE FROM trip_routes WHERE agency_id=?', (agency,))
            destination.execute('''INSERT INTO trip_routes SELECT t.agency_id,t.trip_id,t.route_id,
                r.route_short_name,r.route_long_name FROM trips t JOIN routes r
                ON t.agency_id=r.agency_id AND t.route_id=r.route_id WHERE t.agency_id=?''', (agency,))
            destination.commit()
        report = validate(name, str(target.parent / 'gtfs_agencies'))
        if not report['valid']:
            raise ValueError('Validation failed; existing database preserved: ' + '; '.join(report['errors']))
        os.replace(name, target)
        package_agency_databases(str(target), [agency])
        return counts
    finally:
        if os.path.exists(name):
            os.remove(name)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('agency', choices=STATIC_URLS)
    parser.add_argument('--database', default='gtfs_static.db')
    parser.add_argument('--archive', help='Optional reviewed GTFS zip; otherwise download the official feed')
    args = parser.parse_args()
    print(refresh(args.agency, args.database, args.archive))
