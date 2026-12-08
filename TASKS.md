# MariBus tasks

## Implemented locally

- Native hybrid routing (8 Dec 2026): Google Transit and MariBus timetables share ranked native results with provider labels and separate Google/MapLibre renderers. Bounded SJ735 walking-arrival probe and obsolete outbound Lotus filter ported; Google trip deduplication and cancellation retained. Live SJ735 API response and native normalization pass. Standalone Android APK built (46.1 MB); embedded sources/signature verified. Focused hybrid/journey/map/Places/type/layout/transit checks pass; iOS and actual office-to-Sunway field checks remain pending. Checklist remains 5/10.
- Google native place picker (8 Dec 2026): rail-first stop suggestions retained, with Google's Places UI Kit in an in-app WebView panel for businesses/landmarks/addresses. Selection carries documented ID/coordinates and a user-owned journey label into the existing planner; origin/session validation, stale-result guards, timeout cleanup, 30-day saved-coordinate expiry and Google attribution retained. Bridge/lifecycle/endpoint-handoff tests, SDK stand-in page checks, three local Postman assertions, static asset serving, TypeScript and keyboard layouts pass locally. Standalone arm64 APK compiled at 46.1 MB; embedded sources/native WebView inclusion and matching signing verified. Owner reports UI Kit enabled; page deployment, live Google results and phone/native iOS checks remain pending. GPS walking failure from the user's screenshot still needs the exact starting location; checklist count stays 5/10.

- Deployed walking checks (8 Dec 2026): owner pushed/deployed `8aa6300`. The live Puchong pedestrian request returns openrouteservice geometry, 491 m / 354 seconds, and passes three saved Postman assertions. Alam Sutera station pin → saved footpath endpoint returns 313 m / 251 seconds using the explicit station link and contributed path. Full door-to-door field walks, endpoint gap accessibility and phone/native iOS checks remain pending; checklist count stays 5/10. The saved HTTP check now uses the confirmed Puchong endpoints instead of simulator-only coordinates.

- Free walking provider and grey native map (8 Dec 2026): added openrouteservice foot-walking/GeoJSON support using the current HeiGIT host, server-only key, cache, bounded candidate calls and quota/auth cooldown. Native map retains provider attribution and uses bundled MariBus Grey styling on OpenFreeMap tiles. Thirteen pedestrian tests, 21 existing API tests, native/TypeScript checks, local Postman assertions, style validation and actual web map renders pass. Standalone arm64 APK compiled at 45.9 MB; embedded sources/style verified and signature matches the previous preview. Free account/key setup, deployment, live-provider walking results and phone/native iOS checks remain pending. No paid server provisioned; ten-task count stays 5/10.

- Native pedestrian preview (8 Dec 2026): added a bounded OSM foot-router API and a public-geometry saved-path snapshot with explicit junctions. The selected map appears before walking checks finish; OSM, community paths and unconfirmed gaps have separate styles/source labels. Planner timing/ranking remains approximate. Seven pedestrian tests, 21 existing API tests, native checks, transit utilities, three local HTTP Postman assertions and 12 design viewports passed. Standalone arm64 APK compiled at 45.9 MB; embedded sources match and signature matches the previous preview. Deterministic Puchong bridge and Alam Sutera station-link checks are not complete field journeys. Backend deployment, a pedestrian router URL, snapshot refresh, and phone/native iOS checks remain pending; ten-task count stays 5/10.

- Native selected-journey map (8 Dec 2026): result cards open a MapLibre modal using the actual selected trip, trimmed GTFS shape and ordered stops, route colours, station/boarding/alighting/transfer labels, direction terminus, approximate endpoint links and Overview. Shape fallback is labelled schematic; no navigation/live tracking is implied. Geometry, transfer, cancellation/timeout, source API and small-screen layouts passed locally. Standalone Android APK compiled (45.9 MB), embedded map sources verified and signature checked against the retained preview key. Phone/native iOS verification remains pending; the ten-task count remains unchanged.

- Native keyboard search (8 Dec 2026): compact focus mode moves the active endpoint to the top, collapses other controls, keeps input instances mounted and scrolls suggestions above the keyboard. Done, selection and keyboard dismissal restore the form. Focus/selection checks, TypeScript and 12 simulated keyboard viewports passed. Standalone Android APK compiled (45.9 MB), with embedded source and matching signing verified. Native keyboard/device verification remains pending; ten-task count unchanged.

- Rail journey/search repair (8 Dec 2026): native IOI Mall Puchong alias now queries IOI Puchong Jaya for rail while preserving the bus query and selected stop identity. The importer retains GTFS frequencies; direct/nearby/transfer planners expand bounded headway estimates and compare unpadded times numerically. Web/native results distinguish estimates. Refreshed and validated the official rail package (106 intervals); packaged-data local HTTP checks return SPL at noon. Updated standalone APK compiled (45.9 MB), with alias/estimate code and matching signing verified. Backend/rail-package deployment and phone verification remain pending. Station-arrival boards still need frequency handling separately; ten-task count unchanged. See `docs/rail-frequency-repair.md`.

- Native transit slice (8 Dec 2026): home screen now supports rail-first stop search, native address lookup, foreground current location, on-phone saved/recent places, backend scheduled journey results, destination ETA, sorting and summaries. Focused interaction/HTTP fixture checks and small-screen light/dark layouts passed. Live stop lookup and a noon bus journey returned data; the Puchong rail positive case returned no journeys and requires backend timetable investigation. No journey map, inter-operator routing or navigation parity yet. Standalone Android arm64 release-mode preview compiled (45.9 MB); embedded transit code and APK signature verified. Phone verification remains pending; ten-task count unchanged.

- OTA preparation (8 Dec 2026): Expo Updates dependency, non-blocking native startup checks, fingerprint compatibility and isolated development/preview/production channels. No forced app reload. Unlinked local builds disable OTA; EAS preview/production require a real project ID. Expo account linkage, a new standalone native build, update delivery/offline/rollback and phone verification remain pending. This does not change the ten-task checklist count.

- Animated native splash (8 Dec 2026): black/grey/lime drifting glows with centred Maribus lettering, automatic fade into the app, no action button, reduced-motion mode and a bounded startup fallback. Native splash uses a matching dark surface and wordmark. TypeScript, startup lifecycle checks, 320/390/430px design layouts and the Android debug APK passed. Phone and release-build appearance remain to verify.
- Native app icon (8 Dec 2026): user-supplied lime bus artwork configured for Android launcher/adaptive icons and iOS, with an opaque 1024px iOS asset prepared through Expo's image pipeline. Launcher appearance on a phone and native iOS build remain to verify.
- Native OSM prototype (8 Dec 2026): separate Expo/MapLibre screen with a GTFS rail segment, three station labels, a published but unverified saved bridge, foreground location/accuracy display, lifecycle cleanup and attribution. TypeScript, focused checks, Expo alignment, both platform JS bundles and an arm64 Android debug APK passed. Windows build helper uses a short workspace and CMake object-path hashing. No phone was connected; background navigation, alerts, native iOS compilation and device verification remain. Setup and provenance: `mobile/MAP_PROTOTYPE.md`.
- Journey details (7 Dec 2026): contrast-aware full route badges, structured walk/wait/board/alight timeline, destination ETA consistent with selection, and fixed Start navigation for existing Google/OTP guidance. Start binds to the displayed response, including walking-only choices. Waiting is scheduled and hidden when timestamps are missing or inconsistent. Local timetable details retain their existing lack of a guidance-start conversion. Phone verification remains pending.
- Route selection (7 Dec 2026): distinguish destination ETA from vehicle arrival, show separate local approach/transfer/exit walks when known, use consistent per-leg display rounding, honour sorting across providers, and keep one selected-route action outside the scrolling cards. Isolated timing/selection/layout checks cover midnight, missing ETA, departure changes, walking choices and both themes at 320/360/430/1024px. Live provider and phone verification remain pending; seven field cases still lack confirmed coordinates.
- Navigation visual polish (7 Dec 2026): theme-aware guidance camera controls, larger touch targets, readable station names, destination marker emphasis, and non-colour journey progress cues. Isolated navigation layouts pass at 320/360/430px in light and dark themes; phone verification remains under task 3.
- Combined MariBus and Google Transit journey results into one ranked list.
- Added a compact journey preview with expandable trip details and route framing that includes both endpoints.
- Consolidated the guidance map controls and made End return to the route options.
- Aligned both providers’ result buttons and walking icons and switched MariBus journey times to 12-hour display.
- Removed route outlines from several selected-route and live bus drawing paths and guarded against late route results overwriting the selected map route.
- Added GTFS snapshot validation, a routing regression catalogue, and separate OTP configuration. The SJ749 → LRT Perindustrian Puchong connection has a documented field check and signage wording.

## Current progress · 2 Dec 2026

**5 out of 10 tasks completed locally.** Completion below records implementation and focused checks. Deployment and field verification have their own tasks. The repository owner handles pushing and deployment.

| # | Task | Status and remaining work |
| --- | --- | --- |
| 1 | Journeys across midnight | Implemented. Adjacent calendars, extended times, previous-evening arrival deadlines. Commits `6c1504a`, `7e479ae`. |
| 2 | Complete browser flow | Partial. All 11 deployed smoke checks passed. Real search → details → GO → boarding → transfer → arrival and back navigation still need end-to-end checks. |
| 3 | Phone guidance verification | Pending. GPS, heading, arrivals, intermediate stops, stale/live handoff. User will test while travelling. |
| 4 | Transfer planning | Implemented within current search limits. Deadline searches and all 12 shortlisted stops at each end supported (`98d1656`). Actual returned transfer walks validated (`a60eff8`). Broader discovery remains an improvement. |
| 5 | Onboard ETA and interchange comparison | Implemented. Route-shape progress and all downstream stops considered (`b042ae1`). ETA remains timetable-based and needs field checks. |
| 6 | Saved shortcuts end to end | Pending. SJ02 pedestrian bridge and Alam Sutera LRT → Pusat Komuniti Pinggiran Bukit Jalil 2. Confirm saved-path connectivity, stop choice, geometry, and timing. |
| 7 | Walk recording verification | Pending. Test weak GPS, backgrounding, gaps, trim controls, device draft restore, and publication (`397f82d`). |
| 8 | Executable routing regressions | Partial. Three deterministic endpoint cases execute (`ae23a52`); seven real-world cases explicitly skipped for missing coordinates. |
| 9 | Project documentation | Updated on 2 Dec 2026. Preserve this checklist and separate implementation from verification. |
| 10 | Routing migration assessment | Completed. See [assessment](docs/otp-migration-assessment.md). Local runtime, graph, feed coverage, contributions, fallback, and guidance integration need trial work before cutover. |

### Recorded checks

- Migration preparation on 3 Dec adds an offline importer for explicitly reviewed contributed paths. Eight focused tests pass, including a real PBF merge, branch junctions, disconnected-path rejection and separation of overlapping paths. OSM station entrances are enabled for future OTP builds. This does not complete the migration: reviewed local anchors, a new graph build, comparison journeys and phone guidance verification remain pending. The ten-task count remains 5/10.
- The follow-up supports reviewed connections inside OSM segments. Twelve importer tests pass. The two previously unmatched endpoints both have nearby segment candidates in the regional extract. Candidate review, station/bridge level checks and the new OTP graph remain pending; this is still migration preparation, not a live routing cutover.

- OTP trial preparation on 2 Dec validated fresh Rapid Rail and existing Rapid KL bus archives with Validator 9.0.0. OTP 2.10.0 could not start under local Java 21 because its JAR requires Java 25. See [trial results](docs/otp-trial-results.md). No graph or itinerary has been verified.
- Follow-up resolved the runtime blocker with portable Java 25 and migrated obsolete routing settings. A Klang Valley graph built successfully; local departure, arrival-deadline, and walking queries passed for Alam Sutera → Awan Besar. The all-feed build failed on a KTMB stop reference. Detailed results and remaining migration gaps are recorded in the trial report.
- OTP guidance adapter now opens existing details/GO flow, retaining intermediate stops and allowing empty-result fallback. Local extended query and adapter tests passed. Browser and phone checks remain pending; the original ten-task count stays at five.

- 21 API tests passed after deadline-transfer changes. Three additional routing endpoint tests pass through `npm run test:journey-regression`.
- Transit utility tests and inline JavaScript syntax checks passed for recent changes.
- Deployed Playwright smoke suite passed 11/11. This does not establish which local commits were deployed or verify complete guidance.
- Local browser readiness and contribution-mode tests were blocked by missing Maps configuration. A scripted direct call into app functions could not access their scope, leaving the deeper flow untested.
- Earlier fixes include bus matching (`875483a`), stale tracking (`7227aff`), reroute connection checks (`f69c23a`), walking arrival (`5867637`), keeping long waits visible (`882d766`), and station correction (`9a27d63`).

## Pending verification

- Test the latest deployed build on a phone. Confirm route 600 displays without a red edge, rapid selection changes leave one selected route visible, and both providers’ cards match.
- Verify that both endpoint pins fit above the collapsed preview and that End returns to the same trip’s route options.
- Check guidance on a real walk and rail ride, including location accuracy, heading, and stop advancement.

## Follow-up

1. While office-based, continue task 2 through visible browser controls or assess OTP for task 10.
2. Capture confirmed coordinates and expected outcomes for task 8, then execute the field cases.
3. When travelling, record build/version and complete tasks 3, 6, and 7. Compare against the [routing regression catalogue](docs/routing-regression-catalogue.md).
