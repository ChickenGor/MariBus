# MariBus Grey

The native selected-journey map and OSM prototype use a bundled light-grey style
in `assets/map-grey.json`, inspired by the supplied reference: grey water and
land, white roads, subdued labels and flat buildings. Transit route colours,
selected stations and walking provenance remain separate overlay layers.
The UI can still use dark mode while the map retains the requested light style.

The 25 KB style is an adaptation of OpenFreeMap Positron. Its original road
filters, widths, zoom ranges and label rules are retained. No map raster images
or tiles are bundled. Tiles, sprites and glyphs still load online from
OpenFreeMap; this does not add offline maps. A configured HTTPS
`EXPO_PUBLIC_MAP_STYLE_URL` overrides the bundled default as before.

Source and license notices are in `assets/map-style-LICENSE.md`. The style's
source attribution retains OpenFreeMap/OpenMapTiles/OpenStreetMap and identifies
the Positron/CARTO/Stamen origin and MariBus colour adaptation. No paid map
subscription or API key is needed for the style.

Checks: TypeScript, installed MapLibre style-spec validation and actual web
MapLibre rendering with real OSM tiles in Puchong and Kuala Lumpur pass.
`node scripts/preview-grey-map.cjs` reproduces the rendered previews under
ignored `dist/`; this is a browser rendering check, not the production browser
suite or an Android/iOS native renderer test. The phone check remains pending.
