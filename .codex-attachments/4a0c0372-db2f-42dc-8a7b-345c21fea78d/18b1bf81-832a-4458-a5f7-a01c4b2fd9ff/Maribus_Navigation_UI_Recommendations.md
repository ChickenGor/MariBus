# Maribus --- Active Transit Navigation UI Improvement Plan

## Objective

Refine the existing navigation screen into a polished, minimalist, glanceable transit experience. Preserve Maribus's visual identity and existing navigation functionality rather than rebuilding the entire screen.

## 1. Design direction

-   Use Inter or a similar sans-serif font for headings, station names, buttons and supporting text. Retain monospace optionally for station codes.
-   Maintain the minimalist ivory map in light mode and corresponding dark theme.
-   Use the active transit line colour consistently for the route, train marker, station timeline and line badge.
-   Reduce heavy shadows, unnecessary borders and competing controls.
-   Prioritize three questions: Where am I? How many stops until I get off? What should I do next?

## 2. Station progress panel

Make this the primary source of station-level information.

Example based on the existing screenshot:

``` text
Sri Petaling Line · GPS estimate

2 stops to go

● Current station
│ Salak Selatan · SP13
│
○ Next station
│ Cheras · SP12
│
◎ Get off at
  Chan Sow Lin · SP11

  View all stations ⌄
```

-   Make the remaining stop count prominent.
-   Emphasize the alighting station using the active line colour and stronger typography.
-   Use a connected vertical timeline with distinct current, upcoming and destination markers.
-   Keep the full station list collapsed by default, with an expandable view.
-   Distinguish confirmed station arrival from estimated location. When travelling between stations, use wording such as "Last station" and "Next station" rather than incorrectly claiming the user is at a station.
-   Retain the GPS estimate indicator; do not imply that GPS estimates are confirmed live train positions.

## 3. Map and floating controls

-   Preserve the existing route geometry and train marker.
-   Keep the map visually subdued so the active route stands out.
-   Replace the heavy black floating control container in light mode with a compact white or ivory surface and subtle shadow.
-   Retain orientation and recenter controls with accessible touch targets (approximately 48 dp).
-   Avoid overlapping the bottom sheet or station progress panel.

## 4. Bottom journey panel

Focus on journey-level information and the next required action, rather than repeating station progress.

``` text
              ━━━
57 min remaining                 [Bell]

✓ Walk 15 min › SPL › Walk 1 min › AGL

Stay on the train
Get off at Chan Sow Lin

[ I've arrived at my stop ]

             End journey
```

-   Make remaining journey duration prominent, with a clear label.
-   Preserve the horizontal journey segment overview.
-   Use the corresponding transit line colour for the active SPL badge instead of black.
-   Visually distinguish completed, active and upcoming segments without relying on colour alone.
-   Remove the duplicated "Next: Cheras" heading; the station progress panel already communicates it.
-   Integrate the notification button into the sheet header rather than floating over other controls.
-   Replace the large red End button with a less prominent red text action and confirmation dialog.
-   If the existing X closes the sheet rather than ending navigation, use a collapse affordance instead. Verify its current behaviour before changing it.
-   Clearly distinguish total stops from remaining stops. For example, "2 stops remaining" versus "7 stops total on this leg", only if those values actually represent those metrics.

## 5. Context-aware journey actions

Replace the ambiguous "Get off / Continue" button with state-specific instructions and actions.

  ------------------------------------------------------------------------------------------------------------------
  Journey state                                   Display instruction         Primary action
  ----------------------------------------------- --------------------------- --------------------------------------
  On board                                        Stay on the train           Optional manual arrival confirmation

  Approaching alighting station                   Get ready to alight         I've arrived at my stop

  At alighting station (estimated or confirmed)   Get off at Chan Sow Lin     I've got off

  Alighting confirmed                             Continue to your transfer   Start walking / Continue journey

  Final destination reached                       You've arrived              Finish journey
  ------------------------------------------------------------------------------------------------------------------

Treat this as a proposed state model, not a description of the existing implementation. Reuse existing journey-state logic where possible. Do not automatically advance the journey solely because of an uncertain GPS reading. Allow manual correction when GPS is unavailable or inaccurate. Prevent accidental skipping of journey legs.

## 6. Suggested visual tokens

These are starting points, not mandatory replacements for existing design tokens.

  Element                 Suggested value
  ----------------------- ----------------------------
  Main heading            24--28 sp, semibold
  Station name            16--18 sp, semibold
  Supporting label        12--14 sp, regular
  Panel corner radius     20--24 dp
  Primary button height   48--56 dp
  Panel padding           16 dp
  Light panel surface     White / warm ivory
  Primary text            Near-black in light mode
  Active accent           Actual transit line colour

Ensure readable contrast in both themes and support system font scaling. Do not communicate journey states through colour alone.

## 7. Implementation priorities

### P0 --- Clarity and navigation correctness

-   Clarify remaining versus total stop counts.
-   Replace ambiguous journey action labels with context-aware actions.
-   Handle uncertain GPS and manual journey progression safely.
-   Remove duplicated next-station information.

### P1 --- Visual polish

-   Improve typography and information hierarchy.
-   Refine station timeline and destination emphasis.
-   Simplify bottom sheet controls and map controls.
-   Apply consistent line colours and light/dark theme tokens.

### P2 --- Interaction refinement

-   Expandable full station list.
-   Smooth transitions between journey states.
-   Accessible arrival alerts and optional haptic feedback where supported.
-   Responsive layout across screen sizes and font scales.

## 8. Acceptance criteria

-   Users can identify their next station, alighting station and remaining stops at a glance.
-   Station progress and bottom sheet never present contradictory counts or instructions.
-   Each primary action has a clear, single purpose appropriate to the current journey state.
-   Ending navigation requires confirmation while navigation is active.
-   GPS uncertainty is communicated accurately and does not cause unintended journey progression.
-   Map controls and bottom sheet do not overlap on smaller devices.
-   Light and dark modes maintain consistent hierarchy and readable contrast.
-   Existing route tracking, transfer handling, notifications and journey functionality remain intact.

## 9. Instructions for the implementation agent

Inspect the current navigation components, journey-state logic and design tokens before editing. Reuse existing components and data sources. Implement the changes incrementally, starting with P0. Test on-board, approaching-stop, alighting, transfer, GPS-loss and journey-completion states in both themes. Do not introduce new dependencies or change routing algorithms unnecessarily. Report changed files, assumptions, unresolved issues and test results.

## Scope and assumptions

This proposal is based on the supplied UI screenshot and visual review, not an inspection of the Maribus source code. The suggested typography, spacing and journey-state model are design recommendations. Verify the meaning of the existing stop counts, X button, notification control and GPS events against the actual implementation before modifying behaviour.
