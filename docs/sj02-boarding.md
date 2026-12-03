# SJ02 boarding at SJ735

## Evidence checked on 2 December 2026

- MBSJ lists SJ02 as LRT Pusat Bandar Puchong → LRT SS18 → LRT Pusat Bandar Puchong and publishes terminal release times: https://www.mbsj.gov.my/en/map-smart-selangor-bus-initeries
- The packaged Rapid KL stop table contains `1006286`, SJ735 LRT Pusat Bandar Puchong, at `3.033481, 101.616160`. Its local timetable serves T604; the database does not include SJ02.
- A read-only production directions request from those coordinates to SS18 returned SmartSJ02 departures from `3.033440, 101.616190`, named LRT Pusat Bandar Puchong.

## Implementation

For departure searches originating within 2.5 km, query an additional provider itinerary from SJ735 after the measured walking arrival plus a one-minute boarding buffer. Combine the original walk with that itinerary only when its first transit leg is SJ02/SmartSJ02 and the actual boarding location is within 60 m of SJ735. Preserve the provider's headsign and timing. Include walking and waiting in the full journey duration. Run this bounded query alongside the normal transit query.

This does not import a complete SJ02 timetable or move another stop's pin. Terminal release times alone do not establish timings at intermediate stops. Arrival-deadline searches retain their existing provider results. The walking network still needs a usable bridge connection.

## Outbound boarding correction

The rider confirmed that the outbound boarding stop is SJ735 and the next stop is IOI Mall, while the provider also offers Lotus's Puchong. MBSJ's page lists Pusat Bandar Puchong → IOI Mall in its route description. The downloadable map is linked at https://www.mbsj.gov.my/sites/default/files/Laluan%202%20Bas%20Smart%20Selangor.pdf. The web page has no clear effective date and is not evidence for a complete stop-by-stop allowlist.

Exclude provider itineraries boarding SJ02/SmartSJ02 at Lotus's Puchong only when the provider headsign identifies SS18. This is a scoped correction based on the rider's confirmation and official outbound sequence. Keep SJ735 departures, unrelated bus routes, return-direction trips and unknown directions. Keep Lotus as a searchable place. Do not rename the Lotus stop, move its pin, or reuse its times at SJ735. This validation also applies to arrival-deadline provider results; the additional SJ735-origin probe still supports departure searches only.

On 3 December a production provider response reproduced the remaining discrepancy: SmartSJ02 departs Lotus's Puchong (`3.035177, 101.616545`) and arrives Sunway Pinnacale/BRT Sunway Lagoon (`3.071570, 101.610620`) while its headsign says LRT Pusat Bandar Puchong. The headsign-only filter was insufficient. Also reject actual northbound travel from that specific Lotus platform, identified by its name and coordinate bounds. Preserve trips travelling back south to SJ735 and unknown directions without supporting coordinates. Regression fixtures cover both plain coordinates and Google LatLng accessors.

## Verification

The live provider confirmed SJ735 departures. Focused regression tests cover the combined duration, the walking geometry, rejecting another boarding stop, and rejecting a missed departure. Full origin-to-destination results and the pedestrian bridge require deployed phone verification.
