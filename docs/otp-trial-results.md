# Routing trial preparation · 2 Dec 2026

## Version and license checks

- MobilityData GTFS Validator 9.0.0 CLI downloaded from its official GitHub release and executed. Release license is Apache-2.0.
- OpenTripPlanner 2.10.0 shaded JAR downloaded from its official GitHub release. Release license is LGPL-3.0-or-later. Its startup requires Java 25 (class version 69); local Java 21 supports up to class version 65.
- Downloaded tools and generated reports are under `%TEMP%/maribus-routing-trial`. Binary inputs remain ignored by Git.
- Attribution in the published app must include the required license texts and notices for components actually shipped. Hosting and map-data licenses require their own review.

## Feed checks

Rapid Rail was freshly downloaded from the official data.gov.my static endpoint into `otp/rapid-rail-kl-gtfs.zip`. Validator reported 8 routes, 187 stops, and calendar ranges ending 31 Dec 2026. There is no `pathways.txt`, and no stop has a populated `platform_code`.

Rail warnings include 2 stops too far from shape, 11 stops too close, route-colour contrast, mixed case, and a missing recommended file. No error-severity notices were reported.

The existing local Rapid KL bus archive was also validated. It contains 137 routes and 4,053 stops. Warnings include 6 unusable trips, 16 stops matching shapes out of order, 35 stops too far from shapes, and fast travel times. No error-severity notices were reported. This archive was not refreshed during this trial; validation does not establish current schedule accuracy.

Reports are `rail-validation/report.html` and `bus-validation/report.html` under the temporary trial directory.

## Runtime result and next action

OTP startup failed with `UnsupportedClassVersionError` under Java 21. No graph build or routing query ran. Docker CLI is installed, but its Linux engine was unavailable.

Continue with either a Java 25 runtime for the pinned JAR or a verified release-matched container after starting Docker. Check configuration and GraphQL compatibility before enabling the OTP URL in MariBus. Existing README commands using `latest` are not a verified trial recipe.

Next, refresh remaining Klang Valley feeds, inspect unusable trips, build a graph, and exercise confirmed walking/transfer cases. Saved Firestore paths still need an explicit graph-integration design, and OTP results need guidance integration before a production switch.

## Java 25 follow-up

A portable Temurin Java 25 JRE was downloaded through Adoptium and its archive SHA-256 verified against the published checksum. OTP 2.10.0 starts under this runtime. The system Java remains unchanged.

Strict configuration validation rejected the old flat walking preferences and `minTransferTime`. `router-config.json` now uses nested `walk` preferences and `transferSlack` with a two-minute value. The strict check passed and graph building began.

The full regional build completed street construction but failed during GTFS import because KTMB trip `ktmb_26` references a missing stop. A separate Klang Valley trial uses only Rapid Rail, Rapid KL bus, and MRT feeder inputs. Trial inputs and logs are under `%TEMP%/maribus-routing-trial/klang-valley` and `%TEMP%/maribus-routing-trial/otp-klang-build.log`.

The Klang Valley retry succeeded in 11 minutes 20 seconds with a 4 GB Java heap and saved a roughly 520 MB graph. OTP was served on localhost, then tested with official station coordinates for Alam Sutera (3.0547, 101.656468) and Awan Besar (3.062131, 101.670555), using 2 Dec 2026 at noon.

- Existing Flask multimodal adapter returned HTTP 200 and scheduled SPL itineraries.
- Direct departure query returned 6 itineraries, with a first ride duration of 243 seconds.
- Direct `arriveBy: true` query returned 6 itineraries without GraphQL errors. MariBus's UI still bypasses OTP for arrival deadlines.
- Walking-only query returned one itinerary of 2,472.29 m and 1,940 seconds.
- Trial query summaries are in `%TEMP%/maribus-routing-trial/query-results.json`.

These checks establish local engine/query compatibility for one station pair. They do not establish current bus-feed accuracy, saved-path integration, the reported shortcut outcomes, live ETA accuracy, or GO guidance compatibility. Refresh feeds and check those cases before cutover.

## Guidance adapter follow-up

OTP results now adapt to existing journey details and GO guidance. Walking/transit modes, route colours, direction, times, geometry, and intermediate stops are retained. Empty or unsupported itineraries fall back to the other planners. Arrival-deadline OTP integration remains bypassed in the UI.

The extended query was exercised locally for Kinrara BK5 → Awan Besar on 2 Dec at noon. Flask returned six itineraries with an SPL ride and two intermediate stops. Adapter tests cover walking/transit conversion, station codes, and rejection of unsupported modes or absent geometry. Complete browser guidance and field behavior remain unverified.

## Sources

- [Validator 9.0.0 release](https://github.com/MobilityData/gtfs-validator/releases/tag/v9.0.0)
- [OTP 2.10.0 release](https://github.com/opentripplanner/OpenTripPlanner/releases/tag/v2.10.0)
- [Official GTFS feed documentation](https://developer.data.gov.my/realtime-api/gtfs-static)
