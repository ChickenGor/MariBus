# MariBus Native

Home shows all seven Rapid Rail LRT, MRT and Monorail lines from the bundled GTFS shapes, plus the two Klang Valley KTM Komuter routes and both KLIA services from OpenStreetMap, on Google Maps. The airport overlay pairs a purple Ekspres track with a teal Transit stripe where they share tracks. The supplemental routes are map overlays and do not add airport journey planning. Regenerate the separately bundled ODbL data with `python mobile/scripts/export-home-commuter-rail.py` from the repository root. Tap the crosshair to request your location and recenter. A recent position can appear automatically when location permission is already granted. The lightly translucent home sheet opens full-screen Google Places search, and the round MariBus badge opens a guest menu with placeholder account actions and a session-only appearance control.

After confirming both locations, review the From/To summary, swap or edit either endpoint, and tap **See routes**. **Trip time** offers Leave now, Depart at and Arrive by, with a 15-minute ruler and a native exact-time picker in Malaysia time. The summary and scheduler use Expo Blur with a tinted fallback on older Android versions. Verify map blur, date/time picker behavior and ruler scrolling on Android and iOS.

## Native journey flow · 11 December 2026

The approved destination-first flow is implemented: a persistent native Google map, a single expandable/drag-enabled bottom sheet, compact Google search, shared route choices and details, and foreground journey guidance. Selecting a destination obtains current location when needed and plans automatically; permission denial keeps the chosen destination while asking for an origin. Editing uses drafts, so Cancel/Back restores the selected journey. Sorting preserves selection. No separate map modal is used.

Guidance uses the selected real itinerary, not prototype/demo data. Walking, scheduled boarding, ride and transfer steps require explicit confirmation. Foreground GPS shows position and straight-line distance when recent/accurate, not live bus tracking or turn-by-turn walking instructions. During navigation the map follows that fix at walking or riding zoom, the route overview control pauses follow, the ride step names the next stop and stops remaining from the route stop list, and a walking step advances after two accurate fixes within 25 m of its target. The estimated remaining time updates every 15 seconds. Watches, requests and clocks stop on background/exit; resume keeps the active step. Background alerts, automatic station advancement and live vehicle arrivals remain outside this implementation.

Start is available with a labelled approximate walk when the pedestrian service cannot verify an access, transfer or exit link. Start stays blocked for walking that exceeds the planner budget, a schematic route shape, or an unreachable departure. This prevents the earlier 49-minute/158-minute contradiction from becoming guidance; it does not repair missing pedestrian network data or replace approximate timetable ranking. Google routing checks retain their existing source-specific validation. Phone field verification is still required.

Install `dist/maribus-approved-flow-arm64.apk`. This change needs no Vercel deployment if the previous Google autocomplete assets are already deployed. No new native dependency, API contract, key or cloud service is required. `npm run test:journeys` now includes full flow interactions, persistent-map cancellation and guidance rules. `node scripts/preview-journeys.cjs` covers seven screens at three widths in both themes plus keyboard layouts through DOM adapters; these are not native phone screenshots.

Search now uses Google Autocomplete Data through the existing hosted Maps JavaScript integration, with MariBus-owned compact rows and no per-result external Maps button. A tap fetches the selected location and fills the full suggestion name. The existing web key must allow Maps JavaScript and Places API (New); a live Sunway query/selection passed with the current deployed configuration. Google attribution remains visible. Session tokens group typing and selection; only location is fetched after selection.

Deploy `static/google-autocomplete.html` and `static/google-autocomplete.js` before installing `dist/maribus-google-autocomplete-arm64.apk`. No server API shape or credentials changed. The APK uses Google Maps for both Google itineraries and MariBus GTFS shapes/walking overlays; the separate MapLibre prototype is retained. Native Maps keys must be present as described below. Google names/addresses stay in memory; recent/favourite persistence retains the user's query label, place ID and coordinates with 30-day expiry. After restart those shortcuts show the user's label.

`node scripts/check-google-autocomplete.cjs` checks the real page against a controlled SDK (six widths/themes, full-name selection, stale responses and safe text). Add `--live` only to opt into actual Google requests/billing. Phone keyboard/tap/map checks and native iOS compilation remain pending.

From/To use Google Places as the single source for typed searches, alongside foreground current location and local recent/favourite shortcuts. Typing does not call local GTFS stop search. Selected coordinates feed the existing MariBus `/api/journeys/nearby` rail/bus timetable searches and Google Transit comparisons. Journey results show source labels, boarding/alighting times, route colours, walking estimates and destination ETA, with earliest-arrival/less-walking sorting.

This migration includes Google selected maps and optional pedestrian previews. Full web navigation, account syncing and live arrival times remain pending. Saved items here are separate from web saved items.
The MapLibre trial remains at `/map-prototype` for development; it is not the
selected-journey map. See [map trial instructions](MAP_PROTOTYPE.md).

**Standalone phone preview:** `npm run android:preview` creates
`dist/maribus-preview-arm64.apk` with embedded JavaScript. It opens journey search
without Metro or the developer launcher. This is an internal release-mode build
using Expo's generated debug signing, not a store-signed release. It may require
uninstalling an older preview with a different signing key. A rebuild is needed
for the newly added local-storage native module. Existing debug APKs are unchanged.

`npm run android:apk` still creates the developer client that requires Metro.
OTA remains disabled until a real Expo project is linked; see the OTA setup in
[MAP_PROTOTYPE.md](MAP_PROTOTYPE.md). No store upload or OTA publication is part
of this change.

## Verification

The 9 December follow-up keeps Google search/maps (owner's choice), uses shared grey map styling with station dots, and ignores delayed native input focus after a place selection. If checked pedestrian walking exceeds the timetable walk budget, the map suppresses the old duration/arrival and asks the rider to compare routes. Approximate timetable ranking still needs measured walking integration; this guard does not prove the walking provider's detour is correct. Native phone checks remain required.

Standalone Android arm64 preview compiled on 8 Dec: **45.9 MB** (43.8 MiB).
APK signature verification passed; the manifest has no debuggable flag, and the
Hermes bundle contains the final native transit screen. This establishes a
standalone package, not a phone launch/GPS test. Windows native compilation uses
short paths plus CMake object hashing for both the app and library projects.

- `npm run typecheck` and `npm run test:journeys` cover request/response handling,
  cancellations, partial failures, storage validation, sorting and midnight ETA.
- `node scripts/preview-journeys.cjs` checks the actual screen's design layout at
  320/390/430px in both themes through DOM adapters; this is not a phone rendering.
- `powershell.exe -NoProfile -File scripts/check-live-transit.ps1` runs saved
  read-only Postman assertions against production, without reporting events.
  Responses are saved under ignored `dist/`. The noon bus case is a positive
  control; an empty rail response passes envelope checks, not route coverage.
- Production initially returned no SP25 to SP24 rail journeys. The local repair
  now imports 106 official frequency intervals and returns noon SPL estimates.
  Native search maps the IOI Mall Puchong landmark to the actual IOI Puchong Jaya
  station for rail lookup, preserving the original bus lookup. Backend deployment
  is required before the hosted API supplies the repaired rail results. See
  [repair contract and rollout](../docs/rail-frequency-repair.md).
- Phone GPS/geocoding, keyboard/screen reader, persistence after restart, weak
  network/offline behaviour and native iOS runtime still require device testing.

## First run

1. Optionally copy `.env.map-prototype.example` to `.env` to customise the API or map style. Google keys are only needed for the original comparison screen.
2. Install dependencies: `npm install`.
3. Start the development server: `npm run android`.

For local backend testing on an Android emulator, set `EXPO_PUBLIC_API_URL` to `http://10.0.2.2:5000`. For a physical device, use an HTTPS development endpoint; the native client rejects insecure public/LAN HTTP URLs.

## Google Maps setup

Journey maps require `GOOGLE_MAPS_ANDROID_API_KEY` even when place searching already works: the web Places key does not configure the native map. The Android build helper loads this value from `mobile/.env` (or the process environment), keeps that file outside the generated workspace, and refuses to build without matching API-key metadata in the generated Android manifest. After adding or changing this native setting, install a rebuilt APK; a Vercel deployment does not update it.

For the optional original Google comparison screen, enable **Maps SDK for Android** and **Maps SDK for iOS** in Google Cloud. Use Android- and iOS-restricted keys: put the Android key in `GOOGLE_MAPS_ANDROID_API_KEY` and configure it for `com.chickenrice.maribus.preview` plus debug/release SHA-1 fingerprints; put the iOS key in `GOOGLE_MAPS_IOS_API_KEY` and restrict it to the same bundle ID. Keys are embedded in native binaries; do not commit `.env`. The OSM screen does not need them.

## iOS builds

The project is configured for iPhone and iPad. Building or publishing iOS requires an Apple Developer account and either a Mac with Xcode or an Expo Application Services (EAS) build account.

The optional Google comparison screen can display Rapid KL buses. Next migration steps are full trip details, navigation, inter-operator routing, account sync and notifications.

## Keyboard search layout

Focusing either endpoint enters a compact typing layout. The active input stays
mounted, the list scrolls to the top, and the heading, inactive input and route
controls collapse. The other endpoint stays visible as a single-line summary.
Done, selection or system keyboard dismissal restores the form. Tapping a
previously focused input reopens compact mode, including after Android Back.
Suggestions accept the first tap and scroll without dismissing the keyboard.
iOS uses keyboard avoidance; Android retains the generated `adjustResize` mode.

Interaction checks and 12 reduced-viewport layouts cover both endpoints at
320/390/430px widths and 360/440px available heights. These are simulated keyboard
viewports, not native keyboard/device verification. Test Android/iOS keyboard
opening, Back/Done, scrolling, first-tap selection and larger text on a phone.

The standalone keyboard-layout APK is `dist/maribus-keyboard-fix-arm64.apk`
(45.9 MB). Its embedded source matches this screen and its signing certificate
matches the previous preview, so it can be installed as an update.

## Selected journey map

Each result now has **View journey map**. The native modal fetches the selected
trip's full shape/ordered stops from the existing `/api/routes/<id>` endpoint,
then clips to the chosen boarding/alighting section. Transfers retain separate
legs and route colours. Board/Get off/Change markers, station names, the service
terminus and an Overview control accompany the route. Closing returns to the
same results and sort order. Requests/timers are cancelled on close; loading
errors have retry and back actions. Transit geometry uses the existing backend;
the optional pedestrian preview requires the new walking endpoint below.

Grey dashed walking links show approximate endpoint connections when pedestrian
routing is unavailable. They are not verified directions. If the transit shape is missing or cannot align
with ordered stops, the line is explicitly labelled schematic and drawn dashed.
No location watch, live train marker, turn guidance or navigation start is
introduced. The OSM trial remains separate and is not used as journey geometry.

Run `npm run test:selected-map` for actual GTFS cropping, direction/loop handling,
transfer connections, HTTP aborts, timeout and unmount checks. The fixture is a
public Puchong route response, with no account data, and is not bundled into the
app. `node scripts/preview-selected-map.cjs` checks 320/390/430px light/dark
layouts and writes a geometry-only design preview (no map tiles/native renderer).
`powershell.exe -NoProfile -File scripts/check-selected-route.ps1` runs four
read-only Postman assertions against the hosted route endpoint, without event
reporting; reports stay in ignored `dist/`. Existing owner/workspace discovery
remains unavailable through this installed CLI; the checked contract is the
repository endpoint plus its live response.

Phone checks: open Pusat Bandar Puchong to IOI Puchong Jaya, tap View journey map,
check the maroon section, both station labels and direction towards Sentul Timur.
Pan/zoom, use Overview, then Back and confirm the previous results remain. Test a
longer/transfer route, a non-station origin, offline/retry, closing during loading,
large text, and Android/iOS map rendering. Preview timings remain timetable
estimates. The standalone Android artifact is `dist/maribus-journey-map-arm64.apk`;
phone and native iOS verification remain pending.

The selected-map Android APK compiled at 45.9 MB. Its embedded screen/geometry
sources match this checkout and its signature verifies against the retained
preview build key. Earlier APK files were no longer present for direct artifact
certificate comparison. Native renderer/gesture/label behaviour still needs a
phone check; the design preview is only a geometry/layout simulation.

## Pedestrian preview

The map shows transit geometry first while checking access/transfer/egress walks
through `/api/walking-route`. Blue dashed paths are OSM pedestrian routes; amber
paths are published community contributions, explicitly not field-verified.
Small grey snaps remain unconfirmed access gaps. Missing/old/unconfigured
backends preserve approximate links and explain that walking is unavailable.
Closing aborts requests; malformed or disconnected walking geometry is rejected.

Walking distance/duration is shown separately. Planner duration, destination ETA,
departure selection and ranking still use the existing walking estimates; this
does not establish that a selected departure can be reached. Navigation and
step-free access remain outside this preview.

Deploy the updated backend and configure a pedestrian-profile `WALKING_OSRM_URL`.
The server includes a small public-geometry snapshot of contributed paths; it
does not yet subscribe to new Firebase edits. Hosting, refresh details and API
contract are in [pedestrian routing](../docs/pedestrian-routing.md).

Checks: `python -m unittest discover -s tests -p test_pedestrian_routing.py -q`
from the repository root; `npm run test:selected-map` in `mobile/`;
`node scripts/preview-selected-map.cjs --walking` for six design layouts;
`powershell.exe -NoProfile -File scripts/check-walking-route.ps1 -BaseUrl <backend>`
for saved Postman assertions. The local Postman run used a real HTTP fixture
provider and passed three assertions; it did not exercise the hosted backend.

The saved Puchong bridge network and Alam Sutera station-pin/footpath connection
pass deterministic graph/HTTP fixture checks. Their full door-to-door field
cases remain unverified. A single read-only public OSRM foot check returned
approximately 490 m / 394 seconds between the Puchong snapshot endpoints,
including small unconfirmed snap gaps; no public demo router is enabled in app
defaults. Android/iOS phone rendering and walking feasibility still need testing.

New standalone artifact: `dist/maribus-pedestrian-preview-arm64.apk` (45.9 MB).
The release-mode arm64 build passed, embedded map sources match this checkout,
and APK signature verification matches the previous journey-map preview. This
does not deploy the backend or enable a router. Until those are configured,
the phone shows the labelled approximate walking fallback.

## Free walking provider and grey map

The native map now uses **MariBus Grey**, with light-grey land/water, white roads
and subdued street labels inspired by the supplied reference. Transit overlays
keep their line colours. The 25 KB style is bundled; tiles remain online. See
[style details](MAP_STYLE.md) and the included attribution/license notices.

The backend now supports the free openrouteservice Standard key, so a separate
OSRM server is optional. Configure `WALKING_PROVIDER=openrouteservice` and
`OPENROUTESERVICE_API_KEY` on the server. The app never receives the key and
credits HeiGIT for its walking routes. Quota/auth failures preserve the labelled
approximate fallback, with no automatic retries or paid fallback. Cache and a
bounded three-call search reduce upstream usage; quota is enforced by the
provider. See [setup steps](../docs/pedestrian-routing.md#enable-the-free-service).

Thirteen pedestrian API tests, 21 existing API tests, native map/journey checks,
TypeScript, three local Postman assertions and walking layout checks pass.
The grey style passes the installed style validator and renders with real OSM
tiles in Puchong/Kuala Lumpur through web MapLibre. These checks do not verify
HeiGIT authentication, native phone rendering or walking accessibility. No free
key is available in this checkout and the backend has not been deployed.

Latest standalone artifact: `dist/maribus-grey-free-walking-arm64.apk` (45.9 MB).
Android release-mode compilation passed. Four embedded map source files match
the checkout, the grey style is embedded, and the APK signing certificate matches
the previous pedestrian preview. Install to test the visual change; free walking
requires the server configuration/deployment described above. Native phone and
iOS rendering remain unverified.

## Google place search

Type at least three characters in From or To and pause briefly. One flat Google Places UI Kit list appears inside the input card, immediately below the field; tap once to select coordinates. It uses the app font/colours with attribution at the bottom. Local station suggestions and their no-match messages are removed. Recent/saved shortcuts are hidden while live suggestions show. Google's attribution stays visible; there is no separate Google button or panel. The typed text supplies the journey label, and coordinates do not imply a usable pedestrian entrance.

The picker page must be deployed and **Places UI Kit** enabled in the Google
Cloud project for the existing public web key. The older APK cannot open the
new native WebView. Setup, SDK constraints, caching and phone checks are in
[Google place search](../docs/google-place-search.md).

`npm run test:google-places` checks the validated selection bridge and native
panel lifecycle. `node scripts/check-google-picker.cjs` exercises the hosted page
with a local SDK stand-in at 320/390/430 px. These tests do not establish that the
owner's Google API is activated or that live business results have loaded.

Earlier full-panel APK: `dist/maribus-google-places-arm64.apk` (46.1 MB).
Android release compilation, embedded source matching, native WebView inclusion
and matching signing passed. The owner reports Google Cloud UI Kit is enabled;
the new hosted picker page still needs pushing/deployment and a live phone test.

Native hybrid routing: see `../docs/native-hybrid-routing.md`. Google Transit options use Google Maps; MariBus timetable options keep MapLibre. Run `npm run test:hybrid` for the provider normalization and SJ02 boarding checks.

Google-only search APK: `dist/maribus-google-search-arm64.apk` (46.1 MB, 9 December 2026). Push/deploy the static JS update to remove the redundant success instruction. Native Google-only lookup works against the currently deployed inline page.

## Compact home search · 9 December 2026

The native home screen starts directly with the journey card: two 52-point input rows, a 44-point swap target, a small current-location action, and Leave now/Search in one footer row. The large brand/public-transit/welcome headings and redundant field labels are removed. No Back row is added; existing system dismissal and map modal close handling remain. Depart-now behavior is unchanged; no inactive scheduling button is presented.

Saved shortcuts sit above compact recent rows; recent coordinates and generic category subtitles are omitted. Category glyphs and accessible save/unsave labels remain. Search, location, swap, recent persistence, integrated Google results and hybrid routing use the existing handlers.

Checks: TypeScript, journey handoff/cancellation/swap, Google bridge and hybrid suites; browser adapters at 320/390/430 in both themes and 12 keyboard-sized viewports. The idle search card is checked to stay within 260 points of height near the top of the viewport. Browser previews are in `dist/journey-*-preview.png`; they are not native phone screenshots. Phone/font-scaling/iOS checks remain pending.

Compact-search standalone build passed in 4m12s: `dist/maribus-compact-search-arm64.apk` (46.1 MB, release/non-debuggable). Embedded screen source matches this checkout; signing matches the previous app. Native-only update, with no new hosted assets. Install over the existing preview and verify location, swap, keyboard/Google selection and recent rows on a phone.

## Single-bar typing mode · 9 December 2026

Focusing From or To collapses the form into one 52-point rounded bar. The redundant From/Done header and other-endpoint hint are removed. Keyboard submit and system keyboard dismissal restore the two-field planner. The current-location target is inside the From row in both idle/typing modes; it dismisses typing before invoking the existing GPS handler. Clear controls invalidate the selected endpoint and its suggestions. There is no extra Back control.

Typing uses the same surface as Google results, with a contrasting pill, and recent rows are reduced to 48 points with no inter-row section gap. The idle form now stays within 210 points in layout checks. Parent tests cover an actual mocked GPS fix via the inline control, clearing, swap, Google selection and late routing responses. Narrow/keyboard fixtures constrain the typing bar to 64 points, its input near the top, and recent rows within the keyboard viewport; an additional three empty-query layouts cover the user's screenshot state. TypeScript, Google bridge and hybrid checks pass. Browser preview: `dist/journey-empty-bar-preview.png`; actual phone GPS/keyboard/font scaling and iOS remain pending.

Single-bar standalone build passed in 4m: `dist/maribus-slim-search-arm64.apk` (46.1 MB, non-debuggable release). Embedded screen matches the tested checkout; signature matches the prior app. This is a native-only update. Phone retest: focus From, select current location via the target in the bar, clear/retype a place, dismiss the keyboard, then select both endpoints and search.
