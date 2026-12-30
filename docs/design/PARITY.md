# MariBus design system parity

**Workstream:** MariBus Design.
**Updated:** 30 December 2026.

This is the working checklist for making na- tive and web share one visual system. It is
not a second project handoff. Current status is deliberately split into **aligned**,
**diverged**, and **unverified**.

## Source of truth

- Tokens: [`../../design/tokens.json`](../../design/tokens.json)
- Generate both outputs: `npm run design:tokens`
- Web: `static/design-tokens.css`
- Native: `mobile/lib/design-tokens.ts`

| Token role | Light | Dark |
| --- | --- | --- |
| canvas | `#F4F5F0` | `#141814` |
| surface | `#FFFFFF` | `#202620` |
| ink | `#172018` | `#F3F6ED` |
| muted | `#626C63` | `#AFBAAF` |
| border | `#DCE1D8` | `#3C473D` |
| accent | `#507218` | `#C8FF24` |
| selected | `#F3F7EA` | `#1C2417` |

**Type:** Inter for interface text; JetBrains Mono for times, durations, route codes,
walk counts and station codes. Sizes are 11/12/14/20/26 with 15/16/21/26 line heights in
the token file; not every legacy rule consumes them yet.

## Component parity

| Area | Web | Native | Status |
| --- | --- | --- | --- |
| Home map | Leaflet + Google controls; rail overlay + legend | Google Maps + bundled rail overlay + legend | **Diverged** — station-dot and line treatment differ; both clients now carry a rail legend |
| Home sheet | Sidebar/header search | frosted bottom sheet | **Diverged** — different composition |
| Route cards | `.journey-card` compact list | card rows | **Aligned type**, **diverged layout** |
| Details | panel + itinerary | tinted timeline card | **Diverged** — native uses route-coloured step rail |
| Menu | sidebar + secondary pages | full-screen menu | **Diverged** — no shared component |
| Search | header planner | full-screen search | **Diverged** — shared fields, different chrome |
| Time selection | segmented controls | wheel + presets | **Diverged** |
| Guidance | guided map panel | foreground step sheet | **Diverged** |
| Secondary pages | separate `pages.css` palette | not applicable | **Intentional divergence** |

## Required states for any parity work

- light and dark theme;
- selected, unselected, walking-conflict and time-needs-review;
- scheduled, estimated, live and stale;
- loading, empty, provider partial failure and no network;
- long route names and long station names;
- 320/360/390 px narrow and 1024 px wide (desktop only for web);
- keyboard/focus visible on web; reduced motion respected.

## Screenshot capture

| Surface | State | Status |
| --- | --- | --- |
| Native layouts | home/routes/details/menu at 320/390/1024, light/dark | **Captured as a fixture** on 30 Dec 2026 (30 cases; `mobile/dist/journey-<screen>-<width>-<theme>.png`). JourneyCanvas is still stubbed, so the map and rail legend are not in the captures; menu icons and sheet glass are rendered. This is not phone verification |
| Web home and cards | light/dark, narrow/desktop | **Not captured** — requires local Maps configuration |
| Phone / Android | installed APK | **Unknown** — no device capture in this checkout |
| Web deployed | production | **Unknown** — owner deploys manually |

Do not treat an HTML mockup or a fixture render as phone verification. Record the target
next to every capture.

The 320 px route list was re-read on 30 Dec 2026: the Fastest/Less walking/Fewer
transfers tabs and the selected 22 min card fit on one line, so the suspected wrap
defect was not real.

The web rail legend was checked the same day by rendering the real `index.html` styles
against sample lines at 390 and 1024 px in both themes. That covers the component only;
the live-map path (agency switch, cache restore, empty state) stays unverified until the
owner deploys.

## Next parity actions

1. Review the repaired native fixture captures, then repeat the same states on a phone.
2. Check the new web rail legend on the deployed map: 390 and desktop, both themes,
   with a slow network so it is seen before and after the rail lines load.
3. Migrate route cards and details to the shared radius/space/type roles rather than
   one-off literals.
4. Decide whether the web sidebar and native menu should share a component model or
   intentionally remain platform-specific.
