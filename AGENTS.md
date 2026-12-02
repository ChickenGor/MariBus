# Working on MariBus

- Read [README.md](README.md) for setup, [PROJECT_CONTEXT.md](PROJECT_CONTEXT.md) for architecture, and [TASKS.md](TASKS.md) for status.
- Keep searches targeted to relevant paths and read only the sections needed. Skip dependencies, generated output, caches, and lockfiles during routine searches.
- Keep changes scoped. Preserve unrelated changes, including any local files under `mobile/`.
- Use the checks listed in README.md that apply to the change. Run the browser suite only when requested, and check its target first.
- Keep credentials in environment variables. Use `.env.example` for configuration names.
- Deployment is handled manually by the project owner. Leave pushing and deployment to them unless explicitly requested.

## Local Git workflow

These instructions apply to Codex, Antigravity, and OpenCode. When the user asks for implementation, edit the relevant files, run focused checks, review the diff, and create a local Git commit for the verified change unless the user asks to leave it uncommitted. Stage only the edits for the current task and preserve unrelated work. In the handoff, report the commit hash, checks run, and any remaining verification.

## Coding conventions

- Follow the existing vanilla JavaScript, HTML/CSS, and Python patterns. Reuse `static/transit-services.js` for testable transit logic and the map adapter for Leaflet-compatible map calls. Preserve inline event handlers’ access to functions exposed on `window`.
- Treat provider text as untrusted. Escape it in HTML templates, validate route colors, and keep service credentials server-side. Preserve authentication and ownership checks when touching Firebase.
- Keep service-day math separate from display formatting. GTFS times may exceed 24 hours, and local schedules use Malaysia time. Keep scheduled, estimated, and live values distinguishable.
- When changing route selection or guidance, guard late async results and clean up map layers, timers, and location watches on exit. Check the normal web entry point and mobile sheet behavior.
- Treat compressed GTFS databases as generated data. Use the existing build and validation scripts and review the refresh workflow before changing the data pipeline.

## Verification

- Use `git diff --check` for all changes.
- For frontend transit logic, run `npm run test:transit` or `npm run test:journey-regression` as relevant. Check inline JavaScript syntax when editing `index.html`.
- For Flask changes, run focused tests in `tests/test_api.py`. CI compiles Python sources and runs the Python unit tests.
- Playwright targets production by default. Use `PLAYWRIGHT_TEST_BASE_URL` for local checks. Record what you verified and which checks require a deployed build or a phone.
- `npm run test:journey-regression` also runs Python endpoint regressions through `python` (override with `PYTHON`). Missing field coordinates are reported as skipped. Preserve that distinction when reporting coverage.
- Track the numbered ten-task checklist in TASKS.md. Report completed local implementations separately from browser and phone verification.
