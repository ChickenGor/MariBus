# MariBus Native

## Native journey search · 8 December 2026

The home screen now searches rail/bus stops and native address matches, accepts
foreground current location, and keeps recent/favourite places on this phone.
It calls the existing Flask `/api/stops` and `/api/journeys/nearby` endpoints for
Rapid Rail and Klang Valley buses. Rail suggestions appear first. Results show
scheduled boarding/alighting, route colours, walking estimates and destination
ETA, with earliest-arrival/less-walking sorting and expandable summaries.

This is the first transit migration slice, not full web-app parity. It does not
yet draw a selected journey, provide navigation, combine rail and bus operators,
use the web app's Google comparisons/curated walking network, sync accounts or
supply live arrival times. Saved items here are separate from web saved items.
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

For the optional original Google comparison screen, enable **Maps SDK for Android** and **Maps SDK for iOS** in Google Cloud. Use Android- and iOS-restricted keys: put the Android key in `GOOGLE_MAPS_ANDROID_API_KEY` and configure it for `com.chickenrice.maribus.preview` plus debug/release SHA-1 fingerprints; put the iOS key in `GOOGLE_MAPS_IOS_API_KEY` and restrict it to the same bundle ID. Keys are embedded in native binaries; do not commit `.env`. The OSM screen does not need them.

## iOS builds

The project is configured for iPhone and iPad. Building or publishing iOS requires an Apple Developer account and either a Mac with Xcode or an Expo Application Services (EAS) build account.

The optional Google comparison screen can display Rapid KL buses. Next migration steps are a selected-journey map, full trip details, navigation, inter-operator routing, account sync and notifications.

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
errors have retry and back actions. No backend changes are required for this UI.

Grey dashed walking links show endpoint connections only. They are not verified
pedestrian paths or directions. If the transit shape is missing or cannot align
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
