# Google place picker for the native app

From and To use Google Places as the single source for typed searches. After three characters and a 650 ms pause, one Google result list appears directly below the active field. Local GTFS station autocomplete and its loading/no-match messages are removed. Saved/recent shortcuts remain available before typing and after selection; they are hidden while live results show. No separate search button, modal, second input or confirmation is used. Google owns the result cards and attribution; MariBus does not scrape or re-render business data. The compact name/address template requests at most three Google results. Google can search stations as well as shops/addresses; coordinate-based MariBus timetable and Google Transit routing remain unchanged.

The hosted page `/static/google-place-picker.html?inline=1` stays mounted while typing. Queries are injected as safely serialized data and each receives a separate nonce. Older-query/field/origin messages and duplicate selections are rejected. Content height is measured by ResizeObserver so the surrounding native list scrolls above the keyboard. A ready handshake hides the old form if an outdated page is deployed; the timeout offers retry while station search remains available. The original full-page picker remains supported for older app versions.

The existing `/api/config` supplies its public, HTTP-referrer-restricted Maps
JavaScript key. Google Cloud must have billing, Maps JavaScript API and Places
UI Kit enabled for the key/project. Restrict the web key to the deployed MariBus
origin and needed APIs. No server credential or Android signing key is sent.
The new static page must be deployed before using the new APK.

Only the UI Kit selection event's place ID and coordinates leave the Google
component. Its documented output does not promise business-name/address fields,
so the text typed by the user becomes the journey label instead of calling ordinary Place
Details for more data. Exact selected coordinates and ID are retained; the label is not claimed to be the business name returned by Google. Google selections expire from on-device saved/recent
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
4. Type at least three characters directly in From or To. Pause briefly, tap the place in Google's inline list. Its coordinates select the endpoint immediately; there is no separate Google search button. The typed text supplies the journey label.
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

Earlier full-panel Android standalone build passed (46.1 MB). Its four embedded search/picker source
files match this checkout, the WebView runtime and native package are included,
and its signature matches the previous grey-map preview. Three saved Postman
assertions pass against the local Flask picker page. The owner reports Places
UI Kit is enabled in Google Cloud; live results still require deployment and
verification. Artifact: `mobile/dist/maribus-google-places-arm64.apk`.

Inline revision (8 December 2026): TypeScript, query debounce/session/resize/timeout/cleanup tests, parent one-tap handoff, hybrid/transit regression checks, hosted page SDK stand-ins at 320/390/430 px and keyboard layout fixtures pass locally. The SDK stand-in confirms one document load across query changes and stale-list rejection; it is not a live Google or phone test. Publish both static files before installing the inline-search APK. Phone testing must still confirm native keyboard/WebView taps and actual Google results; iOS compilation remains pending.

Final inline Android standalone build passed in 2m11s: `mobile/dist/maribus-inline-search-arm64.apk` (46.1 MB, arm64, non-debuggable). Embedded search and inline component sources match this checkout, including the measured outer WebView container height. Signing certificate matches the previous hybrid/Places APK. Deployment and actual phone Google/keyboard checks remain pending.

Android bridge repair (8 December 2026): react-native-webview 14.0.1 uses Android's WEB_MESSAGE_LISTENER on supported devices; its RNCWebView.java passes sourceOrigin to the native message event, whereas legacy Android/iOS pass the complete page URL. Exact-document-only checks silently discarded all ready/status/result messages on modern Android. The bridge now accepts the expected full URL or that exact website origin, with other paths/domains/query URLs rejected. Top-level navigation remains restricted to the expected picker document, and per-query/session nonces, payload validation and stale/duplicate rejection remain mandatory. Unit and component regressions now send the actual Android origin-only event shape. The fix also covers the retained full-panel picker.

Live browser checks of the deployed inline page returned three results for the exact query PFCC and one PFCC Puchong result with no page errors and emitted ready/loaded bridge messages. This confirms deployment and live Google service response, not physical Android keyboard/selection behavior; no Android device was attached during diagnosis. No new Cloud setting or website deployment is needed for this native bridge repair.

Bridge-fix standalone Android build passed (9m10s): `mobile/dist/maribus-search-fix-arm64.apk`, 46.1 MB, release/non-debuggable. Both fixed source modules match the embedded bundle and signing matches the previous app. Install this APK and retest PFCC on a phone; this repair requires no new hosted assets.

Google-only search revision (9 December 2026): user explicitly preferred one Google search list over combined local/Google suggestions. Native typing issues no `/api/stops` calls. Parent endpoint, persistence, route cancellation and provider-specific map regressions pass; the no-local-lookup assertion is explicit. TypeScript, Google bridge and SDK stand-in/keyboard layout checks pass locally. Static page update removes the redundant successful-search instruction; deploy that update for the text cleanup. Native-only Google search works with the already deployed inline page. Phone verification remains pending.

Google-only standalone Android build passed (10m04s): `mobile/dist/maribus-google-search-arm64.apk`, 46.1 MB, release/non-debuggable. Embedded home-screen and inline component sources match this checkout; signing matches the previous app. Owner screenshots on 9 December confirm the prior Android bridge now displays live Google results with the keyboard; the new Google-only build still needs phone selection/keyboard retesting.

Integrated visual layout (9 December 2026): suggestions now belong to the input card, immediately after the active field, instead of a sibling results section. The native WebView wrapper has no independent background, padding or rounded card. Public PlaceSearchElement styling removes the widget border/radius, matches JetBrains Mono and app light/dark colours, and moves Google attribution to its supported bottom position. Attribution remains visible with black/white colour chosen for contrast; no shadow-DOM scraping or hidden attribution is used. The place title/address template and Google-provided map-link controls remain intact.

Validation: typecheck, Google bridge and journey handoff/cancellation tests, SDK stand-in checks and 12 keyboard viewports pass. A parent regression asserts the suggestions and input share the card. `node scripts/check-google-style.cjs --live` explicitly consumes Google quota and checks the actual PFCC component in light/dark themes, border/radius/font/attribution position and screenshots. Screenshots were inspected; dark attribution contrast was corrected. This is live SDK browser rendering with local page overrides, not a deployed native phone test. Deploy both static page files and install the rebuilt APK for the complete layout.

Public styling contract: https://developers.google.com/maps/documentation/javascript/reference/places-widget#PlaceSearchElement and https://developers.google.com/maps/documentation/javascript/places-ui-kit/custom-styling .

Integrated-layout standalone Android build passed (3m43s): `mobile/dist/maribus-integrated-search-arm64.apk`, 46.1 MB, non-debuggable release. Embedded home/inline sources match the checkout and signing matches the existing app. Real Google light/dark screenshots and a browser card preview are under `mobile/dist/integrated-*.png`; the card preview is a browser layout fixture, not a phone capture. Deploy static HTML/JS and install the APK together. Actual phone/iOS verification remains pending.
