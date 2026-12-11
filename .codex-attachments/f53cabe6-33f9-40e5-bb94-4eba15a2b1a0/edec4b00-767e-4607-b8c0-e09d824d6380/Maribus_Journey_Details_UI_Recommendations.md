# Maribus — Journey Details UI/UX Recommendations

## Objective
Refine the existing Journey Details screen into a premium, minimalist, accessible transit itinerary. Preserve existing routing functionality and align the design with the Route Selection and Active Navigation screens.

## 1. Current issues
- Monospace typography makes the screen feel technical and heavy.
- The small GO button lacks clarity and prominence.
- SmartSJ02 is unnecessarily truncated; white text on yellow has poor contrast.
- Boarding, alighting and direction instructions are compressed into paragraphs.
- Waiting time is not explicitly displayed.
- The bottom sheet contains excessive empty space.
- The bus icon resembles a train icon.

## 2. Proposed layout

```text
┌──────────────────────────────────┐
│             MAP                  │
│      Selected route A → B        │
├──────────────────────────────────┤
│              ━━━                 │
│ ‹  Journey details               │
│                                  │
│ 56 min             [SmartSJ02]   │
│ 1:46 pm – 2:42 pm                │
│ 17 min walking · 0 transfers     │
│ ──────────────────────────────── │
│ ○  1:46 pm                       │
│ │  Walk 16 min                   │
│ │  To LRT Pusat Bandar Puchong   │
│ ○  Wait approximately 28 min     │
│ │  Scheduled departure 2:30 pm  │
│ ●  2:30 pm · Board bus           │
│ │  SmartSJ02                     │
│ │  LRT Pusat Bandar Puchong      │
│ │  5 stops · 12 min     ⌄        │
│ ●  2:42 pm · Get off             │
│ │  Sunway Pyramid                │
│ ○  Arrive at destination         │
│                                  │
│ [       Start navigation       ] │
└──────────────────────────────────┘
```

Illustrative layout only. Verify times, destination and stop counts against actual itinerary data.

## 3. Journey summary
- Make total journey duration the largest text (28–32sp).
- Display journey departure and final destination arrival times, not just transit boarding and alighting times.
- Show walking duration and transfer count as secondary information.
- Display complete route identifiers using official transit colours with accessible foreground contrast. Use dark text on yellow badges.
- Keep the summary compact and avoid repeating information unnecessarily.

## 4. Structured vertical timeline
Use reusable timeline components for walking, waiting, boarding, riding, alighting, transfers and destination arrival. Connect transit stops with the corresponding route colour and walking segments with neutral or dashed connectors.

For each transit leg, show the boarding stop, departure time, route identifier, verified direction/headsign, stop count, ride duration, alighting stop and arrival time. Use appropriate transport icons. Allow intermediate stops to expand on demand when data is available; distinguish intermediate stops from total stop counts.

### Waiting time
The screenshot shows a 56-minute journey, leaving at 1:46 pm, walking 16 minutes, boarding at 2:30 pm and alighting at 2:42 pm. This implies approximately 28 minutes of waiting (50% of the journey), assuming the displayed times are correct.

| Segment | Illustrative duration |
|---|---:|
| Walking | 16 min |
| Waiting | 28 min |
| Bus ride | 12 min |
| Total | 56 min |

The summary separately reports 17 minutes walking. Investigate rounding, omitted final walking legs or inconsistent aggregation. Do not hardcode these sample values or silently change routing data. Derive waiting from the actual stop arrival and departure timestamps, and label scheduled, estimated and real-time values appropriately. Handle missing schedules gracefully. Do not show a fabricated countdown.

## 5. Start navigation and bottom sheet
- Replace GO with a full-width sticky **Start navigation** button, 52–56sp high (or equivalent platform layout units).
- Keep the action accessible while scrolling, above the bottom safe area.
- Preserve the existing navigation-start logic and selected itinerary.
- Support collapsed, half-expanded and expanded sheet states, where compatible with the existing architecture.
- Fit short itineraries to content rather than forcing a large empty panel.
- Ensure long itineraries scroll without hiding the primary action or last timeline item.
- Keep back navigation consistent with Route Selection.

## 6. Map interaction
- Preserve existing map and route geometry functionality.
- Use consistent origin/destination markers and theme-aware controls across screens.
- Optionally highlight the corresponding route segment when a timeline item is tapped.
- Fit route bounds using padding that accounts for the current bottom sheet height.
- Preserve official transit line colours while ensuring visibility in light and dark mode.

## 7. Shared design system
Use existing shared tokens where possible; the following are proposed starting values, not mandatory platform-specific constants.

| Property | Recommendation |
|---|---|
| Typeface | Inter or existing equivalent sans-serif |
| Main duration | 28–32sp, semibold |
| Section heading | 18–20sp |
| Body | 14–16sp |
| Secondary text | 12–13sp |
| Card radius | 16–20dp |
| Bottom sheet radius | 24–28dp |
| Primary action height | 52–56dp |
| Horizontal padding | 16dp |
| Spacing | 4/8/12/16/24dp scale |
| Shadows | Subtle |

Support text scaling, accessible touch targets, screen-reader labels and contrast of at least 4.5:1 for normal text. Avoid relying on colour alone to communicate state.

## 8. Consistency across screens
- **Route Selection:** Which route should I take? Prioritise comparison.
- **Journey Details:** What exactly will my journey involve? Prioritise preparation and itinerary clarity.
- **Active Navigation:** What should I do right now? Prioritise immediate guidance.

Share typography, badges, transport icons, map controls, bottom sheets, buttons and colour tokens rather than implementing separate styling systems.

## 9. Implementation priorities

### P0 — Essential
- Inspect existing components, design tokens and itinerary data model.
- Improve typography, hierarchy, badge contrast and full route identifiers.
- Replace GO with Start navigation and preserve existing behaviour.
- Introduce structured journey timeline and verify time semantics, direction and walking totals.
- Display waiting segments when supported by itinerary data.

### P1 — UX refinement
- Add expandable stops and dynamic bottom sheet sizing.
- Unify light/dark styling and shared components.
- Improve map fitting and accessibility.

### P2 — Enhancements
- Add timeline-to-map segment highlighting.
- Consider proportional duration breakdowns and richer real-time status indicators when reliable data is available.

## 10. Acceptance criteria
- [ ] Journey duration and final arrival are immediately understandable.
- [ ] Full route identifier is visible without unnecessary truncation.
- [ ] Walking, waiting, riding and alighting instructions are distinct.
- [ ] Waiting duration and all displayed timestamps are derived from verified itinerary data.
- [ ] Missing schedule or stop information does not produce fabricated values.
- [ ] Start navigation launches the correct selected itinerary.
- [ ] Back navigation returns to route selection without losing relevant state.
- [ ] Short and long itineraries work on small screens and with enlarged text.
- [ ] Light and dark themes maintain readable contrast.
- [ ] Test walking-only, bus, rail, mixed-mode, transfer and missing-data journeys.
- [ ] Existing route calculations, GPS tracking and navigation functionality remain intact.

## Instructions for the AI coding agent
Inspect the current codebase before implementation. Identify reusable components and existing theme tokens. Implement the P0 changes first, then test before proceeding to P1 and P2. Do not rewrite the routing engine merely to change presentation. If data inconsistencies require backend changes, document the cause and proposed fix separately. Report changed files, tests performed and unresolved issues.

**Scope limitation:** These recommendations are based on the supplied screenshot and prior UI review, not source-code inspection. The sample timeline, waiting duration and proposed layout are illustrative; validate against actual routing data before implementation.
