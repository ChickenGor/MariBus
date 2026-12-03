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

## Contributed-path import preparation · 3 Dec 2026

`prepare_otp_walks.py` adds an offline audit and merge workflow. It uses the separate pinned `requirements-otp.txt` dependency, explicit reviewed path IDs and OSM node anchors, and hashes binding reviews to the input files. Original OSM data remains unchanged. The merged file is a private OTP build input, not an upload to OSM.

Eight focused tests passed with Pyosmium installed, including an actual PBF round trip. Tests establish shared OSM node references, an explicit branch splitting a saved path segment, bridge/covered/stair tags, rejection of missing or distant anchors, and refusal to join overlapping unconnected paths. No new OTP graph or routing result has yet been established by this importer.

A read-only snapshot of the public MariBus walking-path collection contained 16 published records: 15 path lines and one entrance point, with 22 explicit saved junction references. The regional OSM audit completed. Thirteen path lines have a candidate OSM node within 15 m at both ends. `walking-path-mwxh4jg6` has no candidate at point 8; the Alam Sutera path `walking-path-mx5lhgc5` has no candidate at point 0. The entrance point has a node candidate 1.44 m away. Candidates are not approved connections; side-of-road, bridge level and street continuity still require review. A missing node candidate may indicate an endpoint on the middle of an OSM segment, not a missing walkway. Segment-anchor support is a follow-up before importing those cases; do not extend a path across a barrier merely to reach a node.

The pinned OTP 2.10.0 build documentation confirms support for `osmDefaults.includeOsmStationEntrances`; the local configuration now enables it. This requires a graph rebuild and does not create missing pedestrian links. The earlier temporary Java runtime and trial graph were no longer present when this work began.

For import commands, review format and limitations, see [OTP setup](../otp/README.md). Field review of anchors, actual graph import, Alam Sutera/SJ735 comparison queries and GO guidance checks remain required before cutover.

### Segment-anchor follow-up · 3 Dec 2026

The importer now audits and accepts explicitly reviewed connections to the middle of OSM ways. It inserts shared nodes into the existing way without changing its ID, tags or relation references. Invalid indexes, changed node pairs and missing ways abort the merge. Twelve focused tests pass, including real PBF segment splitting, relation preservation, multiple anchors in order, and removal of partial output on failure.

A targeted regional-extract audit of the two previously unmatched paths completed:

- `walking-path-mwxh4jg6`, point 8: service way `609361909`, segment 2, is 2.43 m away; pedestrian way `200884790`, segment 1, is 3.28 m away. Both are tagged at layer 0. The other end has a nearby steps segment on a bridge at layer 1, so the actual descent and saved junctions must be reviewed.
- `walking-path-mx5lhgc5`, point 0 at Alam Sutera: tertiary way `565754625`, segment 2, is 10.54 m away; footway `779958700`, segment 2, is 14.40 m away. Both are tagged at layer 0. These candidates do not establish platform-to-street accessibility.

The targeted audit and snapshot are under ignored `otp/walking-trial/`. Both unmatched endpoints have segment candidates, but none is automatically approved. The earlier node-only limitation is resolved in the importer. Physical level/access review and an actual graph build/routing comparison are still pending.

### Sources

- [OTP 2.10.0 build parameters](https://raw.githubusercontent.com/opentripplanner/OpenTripPlanner/v2.10.0/doc/user/BuildConfiguration.md)
- [Pyosmium data writers](https://docs.osmcode.org/pyosmium/latest/reference/Data-Writers/)
- [Pyosmium mutable OSM objects](https://docs.osmcode.org/pyosmium/latest/user_manual/06-Writing-Data/)

## Earlier trial sources

- [Validator 9.0.0 release](https://github.com/MobilityData/gtfs-validator/releases/tag/v9.0.0)
- [OTP 2.10.0 release](https://github.com/opentripplanner/OpenTripPlanner/releases/tag/v2.10.0)
- [Official GTFS feed documentation](https://developer.data.gov.my/realtime-api/gtfs-static)
