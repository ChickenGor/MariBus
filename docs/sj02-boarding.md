# SJ02 boarding at SJ735

## Evidence checked on 2 December 2026

- MBSJ lists SJ02 as LRT Pusat Bandar Puchong → LRT SS18 → LRT Pusat Bandar Puchong and publishes terminal release times: https://www.mbsj.gov.my/en/map-smart-selangor-bus-initeries
- The packaged Rapid KL stop table contains `1006286`, SJ735 LRT Pusat Bandar Puchong, at `3.033481, 101.616160`. Its local timetable serves T604; the database does not include SJ02.
- A read-only production directions request from those coordinates to SS18 returned SmartSJ02 departures from `3.033440, 101.616190`, named LRT Pusat Bandar Puchong.

## Implementation

For departure searches originating within 2.5 km, query an additional provider itinerary from SJ735 after the measured walking arrival plus a one-minute boarding buffer. Combine the original walk with that itinerary only when its first transit leg is SJ02/SmartSJ02 and the actual boarding location is within 60 m of SJ735. Preserve the provider's headsign and timing. Include walking and waiting in the full journey duration. Run this bounded query alongside the normal transit query.

This does not import a complete SJ02 timetable or move another stop's pin. Terminal release times alone do not establish timings at intermediate stops. Arrival-deadline searches retain their existing provider results. The walking network still needs a usable bridge connection.

## Verification

The live provider confirmed SJ735 departures. Focused regression tests cover the combined duration, the walking geometry, rejecting another boarding stop, and rejecting a missed departure. Full origin-to-destination results and the pedestrian bridge require deployed phone verification.
