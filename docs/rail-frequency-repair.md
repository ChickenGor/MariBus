# Rail frequency repair and landmark search

## Intended contract

`GET /api/stops` keeps its exact stop identity/coordinates. Native search maps the
known IOI Mall Puchong landmark query to IOI Puchong Jaya for the rail request
only; bus search retains the original query. The rider still explicitly selects
the station or bus stop. This is a reviewed alias, not a global replacement of
mall destinations with stations.

`GET /api/journeys` and `/api/journeys/nearby` now interpret imported GTFS
frequencies. Existing query parameters/status codes/fields stay compatible.
Each journey and transfer leg includes `timing_source` (`scheduled` or
`frequency_estimate`) and `headway_seconds` (zero for ordinary schedules).
Mixed transfers are estimates if either leg is estimated. Missing/zero
`exact_times` is estimated; `exact_times=1` remains scheduled. Timestamps on
frequency estimates are planning approximations, not live observations or
promised departure times. Web cards/details and native results label them.

Intervals are anchored at the first stop's departure, retain downstream stop
offsets, exclude the interval end, honour service calendars and extended times,
and are expanded only inside the requested window. SQL clock comparisons are
numeric, fixing unpadded `6:...` values as well. Original trip IDs remain intact
for route shapes and stop sequences. Older snapshots without the optional table
continue to work as before; they cannot supply missing daytime rail service.

Station-arrival boards are not part of this journey-endpoint repair and still
need frequency support separately. No live train positions are introduced.

## Data and rollout

The root cause was `frequencies.txt` being omitted from the importer. The official
Rapid Rail feed downloaded on 8 Dec contains 48 template trips and 106 frequency
intervals. The importer and all future refreshes now retain those intervals.
`refresh_agency_database.py rapid-rail-kl` uses the standard importer, preserves
other agencies in a temporary database, validates against deployment baselines,
then replaces the local snapshot and packages only the refreshed agency.
`--archive` accepts a reviewed offline ZIP. Invalid/incomplete input preserves
the previous database. No hand edits to compressed databases are required.

Deploy `app.py`, `transit_frequency.py`, and the regenerated
`gtfs_agencies/rapid-rail-kl.db.gz` together. Deploy the updated `index.html` for
estimate labels. The updated native APK independently fixes landmark search and
understands timing provenance. It still uses the hosted API: local backend
success does not mean the hosted service has changed. Deployment remains with
the owner. To revert, restore the previous code and rail package together.

## Verification

- Focused API/calendar/frequency/import tests cover noon service, unpadded clocks,
  exclusive ends, midnight offsets, estimate provenance and failed-refresh safety.
- Standard GTFS validator passes against all existing deployment baselines.
- Saved HTTP checks: start Flask locally with `MARIBUS_DB` pointing at a missing
  path to force agency-package extraction, then run
  `powershell.exe -NoProfile -File mobile/scripts/check-rail-frequency.ps1`.
  Default target is `http://127.0.0.1:5057`; `-BaseUrl` can target a deployed build.
  Three Postman assertions require nonempty SPL estimates at noon. Local reports
  stay in `mobile/dist/`; no workspace publishing or event reporting occurs.
- Native interaction tests check rail/bus query separation, real station identity,
  selection, cancellation and timing labels. Isolated web/native layout checks
  are not phone verification. Seven field regression cases remain skipped for
  missing coordinates, not counted as passed.

Specification: [GTFS frequencies](https://gtfs.org/documentation/schedule/reference/#frequenciestxt).
Official feed: [Rapid Rail GTFS](https://api.data.gov.my/gtfs-static/prasarana?category=rapid-rail-kl).

Standalone Android artifact: `mobile/dist/maribus-search-rail-fix-arm64.apk`
(45.9 MB). Release compilation, embedded alias/estimate code and the existing
preview signing certificate were verified. It can replace the current preview;
phone verification remains pending. Local backend checks do not deploy Vercel.
