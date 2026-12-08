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

For the free hosted option, set `WALKING_PROVIDER=openrouteservice` and
`OPENROUTESERVICE_API_KEY` to a free Standard key from
[HeiGIT Account](https://account.heigit.org/). Keep the key in server environment
settings, never in `EXPO_PUBLIC_*` or the APK. The default API base is
`https://api.heigit.org/openrouteservice`; the old `api.openrouteservice.org`
host is deprecated. `OPENROUTESERVICE_BASE_URL` is only needed for a separately
hosted instance or loopback tests. No server rental or paid fallback is enabled.

The existing response remains compatible, with an added `provider` field:
`osrm` or `openrouteservice`. Provider provenance is independent of the existing
`source` (`osm` / `osm+community`). The native map credits openrouteservice by
HeiGIT when used. A quota/auth/provider failure returns the same 502 unavailable
response, and preserves approximate walking in the app. A missing key returns
503. There are no automatic retries. The free-provider mode considers at most
one saved-path candidate (up to three upstream calls per walk, often fewer with
cache). The provider enforces its account quota; an in-process 40/minute guard
and cooldown reduce waste but are not shared across Vercel instances. Confirm
current quotas in the account dashboard before enabling public traffic.

Without an explicit provider selection, a configured free-provider key selects
openrouteservice; otherwise existing OSRM configuration is used.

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

Deployed check (8 Dec 2026, after owner deployment of `8aa6300`): the Puchong
bridge endpoints return HTTP 200, `provider:openrouteservice`, `source:osm`,
491 m / 354 seconds, with ~3.5 m and ~1.5 m unconfirmed endpoint gaps. Three
saved Postman assertions pass against production. The Alam Sutera station pin
to the saved footpath's endpoint returns HTTP 200, `source:osm+community`,
313 m / 251 seconds, using both `alam-sutera-transit-pin-access` and
`walking-path-mx5lhgc5`. This verifies the deployed connection and saved path
selection, not the full walk to the community centre or physical accessibility.
Earlier fixture coordinates and an overseas example returned 502/no connected
route under the strict snapping checks; those failures did not establish a bad
API key. The saved check now defaults to the confirmed Puchong endpoints.

Free-provider integration (8 Dec 2026): 13 pedestrian API/graph tests pass,
including real HTTP POST authentication/body serialization, response provenance,
cache reuse, missing key, malformed/disconnected geometry, 403/429 cooldown,
per-process quota guard and the three-call candidate bound. Three saved Postman
assertions pass against Flask with the local ORS HTTP simulator. Real HeiGIT
authentication, current account quota and Malaysian walking results remain
unverified until a free Standard key is configured. No key or paid server was
created, and nothing was deployed. Native source now displays provider credit.

Orbit discovery provided the GeoJSON POST contract but referenced the deprecated
host; the [provider's migration announcement](https://ask.openrouteservice.org/t/deprecating-api-openrouteservice-org-in-favour-of-api-heigit-org/7912/)
establishes the current host. GeoJSON geometry and summaries follow the
[provider response documentation](https://giscience.github.io/openrouteservice/v9.10.0/api-reference/endpoints/directions/requests-and-return-types).
The test stand-in preserves that POST path, headers, coordinates and response
shape. It covers adapter behaviour, not live-provider accuracy/availability.

### Enable the free service

1. Create a [HeiGIT account](https://account.heigit.org/) and use its free
   Standard API key. No server rental is needed for this option.
2. In the MariBus Vercel project's Settings → Environment Variables, set
   `WALKING_PROVIDER` to `openrouteservice` and `OPENROUTESERVICE_API_KEY` to
   that key. Leave `WALKING_OSRM_URL` and `OPENROUTESERVICE_BASE_URL` unset for
   this setup. Do not send the key in chat or commit it.
3. Push the verified local commit and deploy/redeploy that code with the new
   environment settings. The owner still performs deployment; no deployment
   credentials are configured in this checkout.
4. Run `mobile/scripts/check-walking-route.ps1 -BaseUrl https://mari-bus.vercel.app`
   against the deployed backend. This sends a small real walking request and
   consumes account quota. Check the returned provider, geometry and duration.
5. Install the new native preview with provider credit, then test both saved-path
   field cases. Current walking previews still do not replace planner timing.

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
