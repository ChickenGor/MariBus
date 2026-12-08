# Native pedestrian route previews

## Contract

`GET /api/walking-route?from_lat=3.05458&from_lon=101.65648&to_lat=3.054216&to_lon=101.656072`

Additive, read-only API. Coordinates must be finite, within latitude ±85 and
longitude ±180, with endpoints no more than 10 km apart. No arbitrary upstream
URL is accepted. Invalid inputs return 400. A missing walking router returns
503; provider failure or no connected route returns 502. Errors contain
`success:false` and a public `error` string, never provider credentials/body.
The API allows 30 requests per minute per client; excess requests return 429.

Success: `{success:true,data:{segments,distance_m,duration_seconds,source,
community_path_ids,snapshot_date}}`. Each segment has `kind` (`osm`, `community`,
or `gap`), GeoJSON-order `coordinates` (`[longitude,latitude]`), `distance_m`,
`duration_seconds`, and optional `path_id`. Community paths remain labelled as
published contributions. Small provider endpoint snaps are separate `gap`
segments; their accessibility has not been confirmed. No field verification,
turn-by-turn navigation, live timing or step-free access is implied.

## Hosting

Set `WALKING_OSRM_URL` to an OSRM instance **built using a pedestrian profile**,
for example `https://your-router.example/foot`. The handler appends
`/route/v1/foot/...`; the URL profile name alone does not change an OSRM graph
built for cars. HTTPS is required except loopback for local tests. No public
demo server is silently enabled. Deploy the backend before installing the new
native build. The public API URL in the native build must point at that backend.

OSRM requests use full GeoJSON geometry, foot mode and 15 m snap radii. Responses
are validated; larger gaps are rejected. Requests have bounded timeouts and
positive routes are cached in process for 15 minutes. Each preview compares a
direct pedestrian route with at most two connected contributed-path candidates.
Only explicit saved junctions within 0.3 m connect different paths. Unknown
escalator direction is excluded. Nearby geometric crossings do not create links.

`WALKING_PATHS_FILE` optionally replaces `walking_paths/published.json`. This
small server-side snapshot includes geometry and public path metadata only;
it excludes account data and is not bundled in the app. It is a snapshot, not a
live Firestore subscription. Refresh from the public curator export after
reviewing publication state and explicit junctions. Entrance-only points cannot
create a pedestrian route. Imported paths have not been approved for an OTP
graph; this preview does not change that approval workflow.

## Evidence and limits

Provider contract: [OSRM HTTP API](https://project-osrm.org/docs/v5.24.0/api/).
Public [FOSSGIS demo policy](https://routing.openstreetmap.de/about.html)
requires attribution, identification, at most one request per second and no
heavy use; it is not the default production router. Orbit discovery returned an
OSM data exporter (no routing) and a separate commercial service, neither used.
Postman workspace/consumer discovery was unavailable in the installed CLI;
repository callers were inspected. Tests use a local HTTP pedestrian fixture,
including unavailable, malformed and disconnected responses. They do not prove
real bridge accessibility or correct station levels. Phone field checks remain
required at Puchong and Alam Sutera.

Local results: seven pedestrian graph/API tests and 21 existing API tests pass;
native TypeScript, selected-map lifecycle/HTTP checks and journey checks pass;
transit utility checks pass. Three saved Postman assertions passed against Flask
and an HTTP provider fixture. Six normal and six walking design viewports passed
at 320/390/430 px, light/dark. One real public foot-routing request between the
Puchong snapshot endpoints returned ~490 m / 394 seconds with small snap gaps.
This is not a completed journey to the requested bus platform or community
centre. Seven existing field regression cases still lack coordinates and remain
skipped; the ten-task checklist stays at 5/10.
