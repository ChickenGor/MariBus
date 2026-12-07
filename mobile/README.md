# MariBus Native

## OSM prototype · 8 December 2026

A separate **Open OSM map** screen now tests MapLibre, native foreground GPS,
SPL station labels and a saved Puchong bridge. It requires a native development
build, not Expo Go. See [the trial instructions](MAP_PROTOTYPE.md) for setup,
data provenance, limitations and phone checks. The original Google screen remains.

The React Native replacement for the existing Capacitor WebView app. It uses the current Flask API, so both clients can be developed in parallel.

## First run

1. Optionally copy `.env.map-prototype.example` to `.env` to customise the API or map style. Google keys are only needed for the original comparison screen.
2. Install dependencies: `npm install`.
3. Start the development server: `npm run android`.

For local backend testing on an Android emulator, set `EXPO_PUBLIC_API_URL` to `http://10.0.2.2:5000`. A physical device needs the computer's LAN address instead.

## Google Maps setup

For the optional original Google comparison screen, enable **Maps SDK for Android** and **Maps SDK for iOS** in Google Cloud. Use Android- and iOS-restricted keys: put the Android key in `GOOGLE_MAPS_ANDROID_API_KEY` and configure it for `com.chickenrice.maribus.preview` plus debug/release SHA-1 fingerprints; put the iOS key in `GOOGLE_MAPS_IOS_API_KEY` and restrict it to the same bundle ID. Keys are embedded in native binaries; do not commit `.env`. The OSM screen does not need them.

## iOS builds

The project is configured for iPhone and iPad. Building or publishing iOS requires an Apple Developer account and either a Mac with Xcode or an Expo Application Services (EAS) build account.

The map currently proves the native migration path: it displays live Rapid KL buses from `/api/live-buses` and can request foreground location. Next screens should cover nearby stops, route details, journey planning, sign-in, saved journeys, and push notifications.
