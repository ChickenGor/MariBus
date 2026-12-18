"""Export display geometry from the checked-in Rapid Rail GTFS snapshot."""

import gzip
import json
import math
from pathlib import Path
import sqlite3

MOBILE = Path(__file__).resolve().parents[1]
SOURCE = MOBILE.parent / "gtfs_agencies" / "rapid-rail-kl.db.gz"
# Published rider-facing line colours that differ from the GTFS snapshot.
DISPLAY_COLORS = {"SAL": "#0aa4dd"}


def rounded_path(points):
    """Match the web map's bounded corner rounding for display only."""
    result = [points[0]]
    for a, b, c in zip(points, points[1:], points[2:]):
        scale = math.cos(math.radians(b[0]))
        incoming = ((b[0] - a[0]) * 111195, (b[1] - a[1]) * 111195 * scale)
        outgoing = ((c[0] - b[0]) * 111195, (c[1] - b[1]) * 111195 * scale)
        before, after = math.hypot(*incoming), math.hypot(*outgoing)
        if min(before, after) < 1:
            result.append(b)
            continue
        dot = sum(x * y for x, y in zip(incoming, outgoing)) / (before * after)
        if dot > .995 or dot < -.95:
            result.append(b)
            continue
        radius = min(8, before * .15, after * .15)
        start = [v + (u - v) * radius / before for u, v in zip(a, b)]
        end = [v + (w - v) * radius / after for v, w in zip(b, c)]
        for t in (0, .25, .5, .75, 1):
            result.append([(1-t)**2 * u + 2*(1-t)*t*v + t*t*w for u, v, w in zip(start, b, end)])
    result.append(points[-1])
    return [[round(lat, 6), round(lon, 6)] for lat, lon in result]


def export():
    with sqlite3.connect(":memory:") as db:
        db.deserialize(gzip.decompress(SOURCE.read_bytes()))
        routes = []
        for route_id, name, color in db.execute(
            "SELECT route_id, route_short_name, route_color FROM routes "
            "WHERE agency_id='rapid-rail-kl' AND route_type=1 ORDER BY route_id"
        ):
            candidate = db.execute(
                """SELECT t.shape_id, t.trip_id FROM trips t
                   WHERE t.agency_id='rapid-rail-kl' AND t.route_id=?
                   AND EXISTS (SELECT 1 FROM shapes s WHERE s.agency_id=t.agency_id AND s.shape_id=t.shape_id)
                   ORDER BY (SELECT count(*) FROM stop_times st
                     WHERE st.agency_id=t.agency_id AND st.trip_id=t.trip_id) DESC,
                     t.direction_id, t.trip_id LIMIT 1""", (route_id,)
            ).fetchone()
            if candidate is None:
                raise ValueError(f"Missing shape for {route_id}")
            shape_id, trip_id = candidate
            points = db.execute(
                "SELECT shape_pt_lat, shape_pt_lon FROM shapes WHERE agency_id='rapid-rail-kl' "
                "AND shape_id=? ORDER BY shape_pt_sequence", (shape_id,)
            ).fetchall()
            stations = db.execute(
                """SELECT s.stop_name, s.stop_lat, s.stop_lon FROM stop_times t
                   JOIN stops s USING (agency_id, stop_id)
                   WHERE t.agency_id='rapid-rail-kl' AND t.trip_id=?
                   ORDER BY t.stop_sequence""", (trip_id,)
            ).fetchall()
            routes.append(dict(id=route_id, name=name, color=DISPLAY_COLORS.get(name, "#" + color),
                               points=rounded_path(points), stations=stations))
        if {route["id"] for route in routes} != {"AG", "KGL", "KJ", "MR", "PH", "PYL", "SA"}:
            raise ValueError("Rapid Rail route set changed; review the export")
    output = MOBILE / "assets" / "home-rail.json"
    output.write_text("[\n" + ",\n".join(json.dumps(route, separators=(",", ":")) for route in routes) + "\n]\n",
                      encoding="utf-8")
    print(", ".join(f'{r["id"]}: {len(r["stations"])} stations' for r in routes))


if __name__ == "__main__":
    export()
