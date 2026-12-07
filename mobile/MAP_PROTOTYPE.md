# Native OSM map trial

This is a separate screen in the existing Expo starter. The deployed web app,
Capacitor wrapper, Flask endpoints and journey planner are unchanged.

## Run on a phone

From `mobile/`:

```powershell
npm ci
npm run typecheck
npm run test:map
npm run android:apk
```

On Windows this builds `dist/map-prototype-arm64.apk` in a separate short-path
workspace with an explicit CMake object-path limit to avoid Windows Ninja
path-length failures. It targets arm64 Android
phones, not x86 emulators. Install it on your phone with Android's package
installer or `adb install -r dist/map-prototype-arm64.apk`. Then use
`npm run start:dev` from the original `mobile/` folder and open the development
server in the installed app. Open **Open OSM map** on the preview home screen.
Use the same Wi-Fi network as the computer. With USB debugging instead, run
`adb reverse tcp:8081 tcp:8081`, start Metro with
`npm run start:dev -- --localhost`, and enter `http://localhost:8081` in the
development client's server picker.
The build cache is retained in the printed `~/mb-...` folder; remove it manually
when finished. No environment/signing files are copied there. For other Android
architectures or non-Windows builds, `npm run android:build` uses Expo directly
and installs on an attached device/emulator; a short project path is recommended.
MapLibre is a native dependency: Expo Go cannot run this trial.

For iOS, run `npm run ios:build` on a Mac with Xcode. Alternatively, use the
`development` profile in `eas.json` with your Expo/Apple accounts. No cloud build,
store submission or deployment is performed by this prototype.

The preview bundle/package ID is `com.chickenrice.maribus.preview`, separate
from the deployed wrapper. The old starter's `.native` suffix was a Java keyword
and failed Android namespace validation; this preview corrects it. Existing
Google comparison keys may need their package/bundle restrictions updated.

## Map and geometry

- MapLibre Native renders an OSM-based OpenFreeMap Liberty style. No Google key
  is needed to open the home or trial screen. The original starter is preserved
  at `/google-map` and still needs its restricted Google Maps keys.
  The normal home screen links to the deployed web app for comparison, so a
  key-free OSM preview does not accidentally open an unconfigured Google map.
- `EXPO_PUBLIC_MAP_STYLE_URL` can select another HTTPS style; see
  `.env.map-prototype.example`. Public style URLs are embedded in the binary.
- Keep the native style attribution enabled. The screen also links to
  OpenFreeMap and OpenStreetMap copyright. Provider terms must be reviewed again
  before public launch; offline map downloading is not implemented.
- `assets/puchong-map-trial.json` contains a small SPL display segment from the
  packaged Rapid Rail GTFS (`shp_PH_0`) and stations SP24/SP25/SP26. The crop is
  for rendering, not route finding or a complete station-to-station itinerary.
- The dashed bridge is an 11-point published pedestrian bridge from the existing
  local MariBus walking snapshot, copied on 8 December 2026. Only coordinates,
  a display name and provenance were exported; no account fields. Publication
  does not mean field verification. It is not connected to a routing graph here.
- JetBrains Mono is bundled with its OFL license. Map labels use the map style's
  glyph font; app controls use the bundled font.

## Location scope

Location is requested only after pressing **My location**. A high-accuracy native
foreground watch draws the blue dot and a reported-accuracy area, recentres once,
and otherwise leaves map gestures alone. Invalid, old or out-of-order fixes are
discarded. Weak accuracy and last-known positions are labelled; no GPS accuracy
is guaranteed. **View bridge** returns to the trial area after locating elsewhere.

The watch stops on screen exit, app backgrounding and **Stop GPS**. This trial
does not track with the screen locked, calculate routes, provide get-off alerts,
or test battery use. No location fixes are uploaded to MariBus or saved. The map
provider receives normal tile/style requests for the visible area. Background
navigation and alerts are later milestones.

## Animated startup

The native launch surface is black with a lime Maribus wordmark. Once React is
laid out, a short intro shows drifting grey/lime radial glows and centred Maribus
lettering, then fades automatically into the selected screen. There is no button
or network wait. The intro lasts about 2.25 seconds, or 0.5 seconds with Reduce
Motion enabled, and has a three-second escape timer. It does not replay on normal
screen navigation or foreground resume.

Run `npm run test:splash` for completion/cleanup/reduced-motion checks. For a
static design preview using the actual component layout, run
`node scripts/preview-splash.cjs` with the root repository's Playwright installed;
this checks 320/390/430px layouts and writes `dist/splash-preview.png`.

Rebuild/reinstall the native app for the new SVG and splash modules. Test startup
on a phone, including Reduce Motion, cold start, resume and deep links. Expo Go
and development launchers do not fully reproduce the final native launch screen;
verify that part again in a standalone release build.

## Local verification · 8 December 2026

- TypeScript, `test:map`, and Expo SDK dependency alignment passed.
- Android and iOS JavaScript bundle exports passed.
- An arm64 Android debug APK compiled successfully using the short workspace
  and `CMAKE_OBJECT_PATH_MAX=250`; output: `dist/map-prototype-arm64.apk`.
- No phone/emulator was connected. Native iOS compilation and runtime map/GPS
  behaviour have not been verified. The APK is a development client and needs
  Metro; it is not a standalone store release.
- Dependency auditing reports no critical findings; four moderate upstream
  Expo/fingerprint/minimatch findings remain for review before release.

## Phone checks still required

1. Open the trial, check rail colour, all three station names, and zoom into the
   bridge. Toggle it off/on and verify attribution remains accessible.
2. Press My location once, grant permission, and check the dot, accuracy estimate
   and recentering. Pan manually; incoming fixes should not pull the map back.
3. Deny permission, disable location services, or test poor indoor GPS. Confirm
   useful messages and retry/settings controls.
4. Stop GPS, leave the screen and background the app. Confirm the watch stops,
   last position is labelled, and returning does not silently restart tracking.
5. Disable networking, retry a failed map load, and test small screens, larger
   system text, light/dark phone themes, Android and iOS.

References: [MapLibre Expo setup](https://maplibre.org/maplibre-react-native/docs/setup/expo/),
[OpenFreeMap quick start](https://openfreemap.org/quick_start/),
[OSM copyright](https://www.openstreetmap.org/copyright).

## OTA updates (prepared; Expo linkage pending)

`expo-updates` is installed. Native startup checks for compatible updates without
waiting for the network (`ON_LOAD`, zero cache wait). Downloaded updates are used
on a subsequent cold launch; there is no application-triggered reload, resume
reload or navigation interruption. An embedded bundle remains available offline,
and Expo's normal recovery measures stay enabled. Fingerprint runtime versions
separate updates after native dependency/configuration changes.

An unlinked local prototype explicitly disables updates. EAS preview/production
builds fail with a clear message if the Expo project ID is missing. Development,
preview and production builds have separate channels. The existing debug APK does
not contain this setup and is not an OTA acceptance-test build.

To finish setup with the owner's Expo account:

1. Obtain the project UUID from Expo project settings. Set `EXPO_PROJECT_ID` in
   the shell for both builds and update publishing (or save the real public UUID
   under `extra.eas.projectId` in app.json). It is not a credential. Do not commit
   account tokens. No account/project was created by this change.
2. From `mobile/`, use an authenticated EAS CLI to build an internal standalone
   preview: `npx eas-cli build --profile preview --platform android`. Configure the
   same project ID and public app environment for remote builds. This build uses
   cloud services; it has not been submitted. For iOS, signing/device registration
   must be set up separately. The Windows `android:apk` helper remains a Metro
   development build, not the standalone OTA preview.
3. After installing the preview, publish a harmless visible wording change with
   `npx eas-cli update --channel preview --message "OTA preview check" --environment preview`.
   Keep native dependencies/config unchanged for this test and ensure the public
   app environment matches the build. A project ID supplied only in a local .env
   must also be available in the build environment.
4. Open online, allow the update to download, force-close and reopen. Confirm the
   wording changed. Check offline startup and confirm that staying in the app or
   backgrounding/resuming never reloads a journey. Test a preview rollback to the
   known-good update before using the production channel.

Only after preview acceptance should a production build/update be published.
Native modules, permissions, launcher icons and native splash changes require a
new binary; OTA cannot upgrade these. Timetables and curated paths served by the
backend continue to use their own data refresh, not OTA publishing.

Checks: `npm run test:updates`, `npm run typecheck`, `npx expo install --check`.
See [Expo Update setup](https://docs.expo.dev/eas-update/getting-started/) and
[runtime compatibility](https://docs.expo.dev/eas-update/runtime-versions/).
