# QOLLOCK

Deadlock Panorama HUD mod. HUD (`hud.xml`) and Escape Menu (`hud_escape_menu.xml`) are separate JS/CSS contexts.

## Commands
- Full PR gate (tests + HUD perf diff vs `origin/main` + lifecycle audit): `npm run check:pr`
- Offline test suite only (required before every commit): `npm test`
- Perf + lifecycle diff only (~7 s): `npm run check:pr:perf`
- Single unit test while iterating: `node --test tests/clean/<file>.test.js`
- Single-feature lookup trace: `node scripts/trace_feature_hud.js <owner> --sites --json`
- Inline style trace: `node scripts/trace_styles_hud.js --events --json`
- Live VProfLite replay benchmark (Windows, `-condebug`): `python tools/bench/replay_bench.py list`

## Non-obvious rules (engine & repository invariants)
- **Zero guessing:** verify Deadlock `#id`, `.class`, XML paths, events, and concommands against working code, extracted native Panorama, or `scripts/data/game_api_registry.json`.
- **No machine-local paths:** never hardcode drive letters or personal directories in code, scripts, tests, or docs. Use CLI flags, env vars (`DEADLOCK_GAMETRACKING_DIR`, `QOLLOCK_VANILLA`), or gitignored `tools/bench/local.json`.
- **Panorama JS & CSS:** no browser DOM in HUD; keep XML includes, IIFEs, and Valve minifier operator placement; leave `panorama/styles/base/` untouched and edit scoped feature sheets only.
- **Bounded lookups & cleanup:** never widen `FindChildTraverse` to the whole HUD or walk panels in JS. On disable, panel replacement, or failed enable: clear created UI, inline styles, classes, handlers, and Scheduler handles.
- **Approval gates:** never change persistent defaults, mod version, schema semver, share-code wire format, or update markers without explicit maintainer approval.
- **Live builds:** do not run `build_mod`, `resourcecompiler.exe`, or modify game `addons/` unless explicitly asked to run a live client check.
- **Honest verification:** never open a PR without `npm run check:pr`. Testing matrix: docs/CI → `npm test`; single-feature fix → own test/trace while iterating + `npm run check:pr` before PR; perf/HUD/scheduler/CSS change → `npm run check:pr` + `compare_hud_refs.js --observe` + live `USER_FULL` VProfLite A/B (`VProf JS`: avg, active avg, p99, max1s p95) or mark `pending client check`. State separately: **offline verified**, **client verified**, and **pending client checks**.

## Reference docs (read only when relevant)
- Live-verified Panorama/Deadlock traps (images, glyphs, readbacks, clipping, events): [docs/KNOWN_GOTCHAS.md](docs/KNOWN_GOTCHAS.md)
- Native XML overrides, wrapper CSS order, TopBar bindings: [docs/NATIVE_LAYOUTS.md](docs/NATIVE_LAYOUTS.md)
- Helper selection table (`QOL.core.panel`, `QOL_UTILS`, `QOL.panelCache`): [docs/HELPERS.md](docs/HELPERS.md)
- Architecture & cross-context flow: [ARCHITECTURE.md](ARCHITECTURE.md)
- Offline profiling & portable VProfLite replay benchmark: [docs/PROFILING.md](docs/PROFILING.md)
