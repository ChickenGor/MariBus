# Google place picker for the native app

The native search keeps rail-first timetable suggestions and adds an explicit
Google places button for shops, malls, landmarks and addresses. A hosted page at
`/static/google-place-picker.html` runs Google's **Places UI Kit Place Search
Element** inside a full-screen WebView. It renders the Google-owned result list
with attribution; MariBus does not scrape that list or re-render ordinary Places
API results on the OSM map. Queries run on explicit submit, not every keystroke.

The existing `/api/config` supplies its public, HTTP-referrer-restricted Maps
JavaScript key. Google Cloud must have billing, Maps JavaScript API and Places
UI Kit enabled for the key/project. Restrict the web key to the deployed MariBus
origin and needed APIs. No server credential or Android signing key is sent.
The new static page must be deployed before using the new APK.

Only the UI Kit selection event's place ID and coordinates leave the Google
component. Its documented output does not promise business-name/address fields,
so a user-editable journey label is returned instead of calling ordinary Place
Details for more data. Google selections expire from on-device saved/recent
data after 30 days. Search pages use no persistent WebView cache/storage; the
bridge validates its origin, request ID, payload size, coordinate ranges and
expiry. Closing/unmounting discards the panel; old selections cannot update a
later search. External result links open in the browser, outside the bridge.

References: [UI Kit place search](https://developers.google.com/maps/documentation/javascript/places-ui-kit/place-search),
[service terms, Places UI Kit §16](https://cloud.google.com/maps-platform/terms/maps-service-terms),
[UI Kit architecture](https://developers.google.com/maps/architecture/places-ui-kit-getting-started).
Orbit discovery returned legacy web-service APIs, which are not used here.
The direct UI Kit SDK documentation is the integration contract. Postman
workspace discovery is unavailable through the installed CLI.

Verification must distinguish the local SDK stand-in/bridge tests, native
compilation, live Google UI Kit activation/billing and actual phone selection.
No ordinary Places API proxy is added. A live Google result cannot be claimed
until the deployed picker loads using the owner's enabled/restricted key.

## Owner setup and phone check

1. Push/deploy the new static picker HTML and JS to the MariBus Vercel site.
2. In the Google Cloud project for the current `GOOGLE_MAPS_API_KEY`, enable
   **Places UI Kit** with billing. Keep Maps JavaScript API enabled. If API
   restrictions are set on the key, include these services; keep HTTP referrers
   restricted to the MariBus web domain (for example `https://mari-bus.vercel.app/*`).
   The picker uses the existing public web key, not the Android SDK key.
3. Install the new standalone native APK (WebView is a new native dependency;
   the older grey-map APK does not contain the picker).
4. Type at least three characters, tap **Google places** in the compact header
   or **Search Google places** below the full form, then select the result in
   Google's list. Confirm/edit its journey label and tap **Use selected place**.
5. Check both origin/destination, keyboard visibility, Back/cancel, offline/retry,
   address/landmark disambiguation and returning to route selection. Google
   place coordinates do not themselves prove a usable pedestrian entrance.

Local checks pass for the bridge's origin/session/bounds/size/expiry rules,
native WebView close/timeout/timer/navigation handling, parent endpoint handoff,
hosted-page selection/errors/stale results at 320/390/430 px with an SDK stand-in,
and Flask serving both new static assets. Native search checks and 12 reduced
keyboard layouts pass. No live Google result or native phone selection has yet
been verified. The earlier GPS walking failure still needs the user's exact
starting point; this search feature does not establish that issue is fixed.

Android standalone build passed (46.1 MB). Its four embedded search/picker source
files match this checkout, the WebView runtime and native package are included,
and its signature matches the previous grey-map preview. Three saved Postman
assertions pass against the local Flask picker page. The owner reports Places
UI Kit is enabled in Google Cloud; live results still require deployment and
verification. Artifact: `mobile/dist/maribus-google-places-arm64.apk`.
