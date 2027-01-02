# Testing QOLLOCK

Run `npm test` before every commit and `npm run check:pr` before opening a PR.
Requires Node 24, Python 3 (CI uses 3.12), and `npm ci`.

| Check | What a pass establishes |
| --- | --- |
| `npm run check:pr` | Full `npm test` + HUD operation diff vs `origin/main` (`scripts/compare_hud_refs.js` on the December HUD tree) + 3-cycle lifecycle audit (`scripts/audit_runtime_lifecycle.js`). Prints a PR-ready Markdown table and fails on errors or removed owners. |
| `node panorama/scripts/tools/qollock_smoke_test.js` | HUD scripts load in XML order and register manifests cleanly. |
| `npm run check:styles` | Source delimiters, selector byte budget, and chained `:not()` rules pass. |
| `node --test tests/panorama/*.test.cjs` | Shared XML includes, style wrappers, style source tracer, and CSDK single-root `<snippet>` shape (`snippet_shape.test.cjs`) pass. |
| `tests/clean/*.test.js` | Production behavior under controlled panels, inputs, and virtual clocks. |
| `tests/updater_worker.test.mjs` | Native-update Worker behavior under its test harness. |
| `node scripts/validate_compact_schema.js` | Preset and share-code wire codec invariants pass. |
| `npm run check:api` & `npm run lint` | Static commands/events match `scripts/data/game_api_registry.json` and ESLint rules pass. |
| `python -m unittest discover -s tests -p "*_automation_test.py"` | Release packaging, upstream sync, scheduler trace, build_mod helpers, and `tools/bench/` automation pass. |

[CI](../.github/workflows/test.yml) runs `npm test` on Ubuntu, runs the PR HUD perf/lifecycle diff into the Job Summary, and checks `build_mod` logic on Windows PowerShell 5.1 and 7. `npm run check:origin-css` is an optional network check against `SteamTracking/GameTracking-Deadlock`.

## Writing a focused regression

Find the closest file with `rg -n "<owner or setting>" tests/clean` and run it directly:
`node --test tests/clean/<file>.test.js`. Use [the harness](../tests/clean/_harness.js) and assert observable output over private cache internals.

- **HUD:** enable, settle, edit a setting, replace a still-alive native panel, disable and rapidly re-enable.
- **Menu:** edit through the renderer, switch tabs, close with pending work, and exercise delayed/failed CEF saves.
- **Performance:** compare matching inputs with `--observe` (see [PROFILING.md](PROFILING.md)).

Record skipped and pending [client checks](TEST_CHECKLIST.md) explicitly in the PR.
