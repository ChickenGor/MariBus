# MariBus project context

MariBus is a web-first Malaysian public transport planner. Current rider testing focuses on Klang Valley. The stack is vanilla HTML/CSS/JavaScript, Python Flask, SQLite GTFS data, Google Maps, Firebase, and a Capacitor Android wrapper. The Flask web app is configured for Vercel.

## Architecture

| Location | Responsibility |
| --- | --- |
| `index.html` | Main web UI, journey planning, results, and guidance |
| `static/` | Client scripts and static assets, including the Google Maps adapter |
| `pages/`, `firestore.rules` | Account, saved items, notifications, feedback, and route curation pages, plus Firestore access rules |
| `app.py` | Flask app, runtime configuration, and transit API routes |
| `gtfs_agencies/`, `gtfs_static.db` | Transit feed inputs and the static timetable database |
| `otp/` | OpenTripPlanner integration resources |
| `android/`, `www/`, `capacitor.config.json` | Capacitor Android wrapper and web assets |
| `mobile/` | Expo native migration: journey search, local saved/recent places and scheduled bus/rail results and a selected-journey map; separate experimental MapLibre OSM/GPS screen. See `mobile/README.md` for coverage gaps. See `mobile/MAP_PROTOTYPE.md`; not a production cutover. |
| `tests/` | Transit, journey regression, and browser smoke checks |
| `.github/workflows/` | Python API CI, production smoke checks, and scheduled GTFS refresh |

## Runtime and data flow

- Flask serves the web app and public integration configuration. `/api/health` and `/api/readiness` report service health and configuration. Maps, Firebase, feedback, and OTP use environment settings listed in `.env.example`.
- The timetable planner queries nearby GTFS stops and considers direct trips and one transfer. Live bus positions come from GTFS Realtime where available. Google route data supplies additional choices and walking directions. The optional multimodal endpoint calls a separate OTP service through `OTP_GRAPHQL_URL`; see [OTP setup](otp/README.md).
- `build_static_db.py` and `validate_gtfs_db.py` build and check timetable snapshots. `route_overrides/` holds curated geometry. Firebase Auth and Firestore support accounts, saved items, and contributed paths. Firebase Cloud Messaging supports notifications when configured.
- The Android wrapper loads the hosted web app through `capacitor.config.json`; `www/` supplies local assets including the offline page. Browser location and compass permissions affect guidance on both web and Android.

## Design decisions

- The map uses Google Maps. OpenStreetMap work has focused on auditing station access and pedestrian links. See the [station audit](docs/osm-station-audit.md).
- The planner compares MariBus timetable results with Google Transit in one list. The source still determines which details and guidance are available.
- Keep route cards compact. Surface timing, walking, route badges, transfers, and fare where available. Put step-by-step information in Trip details.
- Use route colors for selected map lines and route badges. Use a distinct location marker for the rider.
- Distinguish live vehicle observations from schedule and GPS estimates.

## Known limitations

- MariBus timetable walking times can be approximate. Individual pedestrian legs and fully guided journeys depend on the route data available.
- Rail stop progress can use device GPS when live vehicle data is unavailable. GPS accuracy, ordered stops, and feed coverage affect when station progress updates.
- Service startup and readiness depend on deployment configuration. The version currently installed on a phone and production OTP readiness have not been verified in this review.

See the [routing regression catalogue](docs/routing-regression-catalogue.md) for test journeys and the [implementation roadmap](docs/maribus-implementation-plan.md) for proposed changes.

## Routing and guidance updates · 2 Dec 2026

- Schedule defaults use Malaysia time. Journey queries inspect adjacent service calendars, preserving extended GTFS times and signed previous-day times internally. Results label previous/next-day departures. Arrival-deadline searches support one transfer.
- Near saved paths, the browser measures walks to up to 24 stops at each end before the server selects 12 candidates. Transfer walks are verified for returned candidates with a two-minute boarding buffer. Early candidate limits and the 300 m transfer-pair radius still constrain discovery.
- Guidance checks bus trip stop order before using live candidates and locks a nearby vehicle on confirmed boarding. Vehicle observations expire after 90 seconds; phone GPS can resume stop progress. Station changes require confirmation, including corrections backwards.
- Walking reroutes recalculate the active walk and recheck onward departures with a one-minute buffer. Automatic walking arrival requires accurate readings near the end of the path. GPS cannot reliably distinguish bridge levels.
- Already on board uses a confirmed service, direction, and last stop. It estimates progress from route geometry and timetable durations, then checks every downstream stop with up to three concurrent workers. Large routes increase provider requests and search latency. Exact-trip live matching depends on feed identifiers.
- Contribution mode supports GPS recording, endpoint trimming, device-local draft save/restore, and explicit publication to Firestore. Recording stops when the page is hidden. Published paths enter routing; review and connection checks remain necessary.
- The regression command executes three deterministic timetable endpoint tests and validates seven field cases. All seven field cases still lack confirmed coordinates. Deployed smoke checks cover UI basics, while complete trip flows and real GPS behavior remain pending.

## Rail timetable repair - 8 Dec 2026

`build_static_db.py` retains frequencies. `transit_frequency.py` expands bounded
planning windows with explicit estimated/scheduled provenance. The shared journey
row helper handles service-day shifts and numeric GTFS clock comparisons. A
validated single-agency refresh helper preserves other feeds. Deploy the new
runtime and rail package together; see `docs/rail-frequency-repair.md`. Station
arrival boards are separate and have not been migrated to frequency expansion.

## Native flow · 11 Dec 2026

`mobile/app/index.tsx` now owns a destination-first journey flow with a persistent `JourneyCanvas` and one expandable bottom sheet. `mobile/lib/journey-flow.ts` builds real itinerary guidance steps, guards walking/boarding feasibility and defines Back/countdown behavior. Guidance is foreground GPS plus manual confirmations; no background alerts, automatic stop advancement or live vehicle feed is claimed. Legacy map components remain for their existing tests/development entry points. See `mobile/README.md` for limits and installation.
