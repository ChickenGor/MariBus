# OpenTripPlanner migration assessment

Reviewed 2 Dec 2026. Task 10 covers assessment. Production cutover and route-quality verification remain separate work.

## Decision

Proceed with a local routing trial before a production switch. Keep the existing map during the trial. OTP itineraries can already be requested and drawn, but active guidance uses a different journey representation.

## Observed readiness

| Area | Finding |
| --- | --- |
| Runtime | Java 21 and Docker CLI installed. Docker engine unavailable during review. |
| Inputs | About 249 MB OSM extract and 13 GTFS archives present. Rapid Rail archive absent. The preparation script includes Rapid Rail among its configured sources. |
| Graph | No saved `.obj` graph present. No local itinerary executed. |
| Dates | Several feed calendar ranges end before review date, including KTMB and MRT feeder. Check calendar exceptions and refresh inputs before assessing coverage. |
| Version | README uses Docker image `latest`. Select a tested release and check its GraphQL schema before building. |
| API | Flask proxies `plan` to `OTP_GRAPHQL_URL`. Network and GraphQL failures permit fallback. Setting that URL also enables the OTP-first UI branch. |
| App | OTP results draw journeys but lack GO guidance integration. Arrival-deadline searches bypass OTP. |
| Fallback | A successful empty OTP result stops the search instead of comparing other providers. Fix before enabling OTP broadly. |
| Contributions | Firestore paths feed the existing browser walking network. The preparation process does not import them into the OTP graph. |
| Evidence | Seven field cases lack confirmed coordinates. Their shortcut quality remains unverified. |

## Trial sequence

1. Pin an OTP release and validate configuration and query fields against it.
2. Refresh relevant GTFS including Rapid Rail. Check calendars and exceptions on the test dates and record input timestamps.
3. Start Docker or use the release's Java distribution. Build and serve a graph, recording build errors and memory requirements.
4. Verify departure and arrival-deadline queries, then no-result, timeout, and GraphQL error behavior through Flask.
5. Confirm endpoints for the SJ02 bridge and Alam Sutera cases. Check whether OSM contains each connection and define how saved contributions enter routing.
6. Adapt OTP legs to existing details and guidance, preserving timing, stop order, trip identity, geometry, and estimate labels.
7. Compare providers before enabling OTP-first search. Cover overnight trips, transfers, walking access, and missing paths.
8. Follow the owner's manual deployment process and record the deployed revision before phone tests.

## References

- [OTP build configuration](https://docs.opentripplanner.org/en/latest/BuildConfiguration/)
- [OTP version and API comparison](https://docs.opentripplanner.org/en/latest/Version-Comparison/)
- Repository `otp/README.md`, configuration JSON, `prepare_otp_data.py`, Flask multimodal endpoint, and `tryMultimodalJourney` in `index.html`.
