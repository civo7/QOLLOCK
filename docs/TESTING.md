# Testing QOLLOCK

Run `npm test` at the repository root before each commit. [package.json](../package.json)
defines the sequence. Use Node 24, Python 3 and `npm ci` for setup.

| Check | What a pass establishes |
| --- | --- |
| `node panorama/scripts/tools/qollock_smoke_test.js` | HUD scripts load in XML order and the registry can be inspected. It counts manifest hooks without running them. |
| `npm run check:styles` | Source delimiters, selector budget and chained `:not()` rules pass. |
| `node --test tests/panorama/*.test.cjs` | Shared XML, import and stylesheet source fixtures pass. Mirror changes to shared `tools/panorama/` and fixtures in Deadlock-UI-Mods. |
| [Clean regressions](../tests/clean/) | Selected production behavior under controlled panels, inputs and clocks. The full command limits file concurrency for memory use. |
| `node --test tests/updater_worker.test.mjs` | Updater Worker behavior under its test harness. |
| `node scripts/validate_compact_schema.js` | Preset and codec checks implemented by the validator. |
| [API checks](VALIDATION.md) and `npm run lint` | Static call names and configured JS rules. Lint cannot prove engine support, resource lifetime or async ownership. |
| `python -m unittest discover -s tests -p "*_automation_test.py"` | Repository automation and packaging logic under test conditions. |

[CI](../.github/workflows/test.yml) separately checks isolated builder logic
on Windows PowerShell 5.1 and PowerShell 7. `npm run check:origin-css` is an
optional network check against the resolved GameTracking master revision.
It looks for duplicate native HUD imports and skips vendored base snapshots.

## Choose a regression

Find the closest case with `rg -n "owner or setting" tests/clean`. Run one
file during iteration, for example `node --test tests/clean/config_store.test.js`.
Use [the harness](../tests/clean/_harness.js) and exercise the real production
entry point. Prefer observable output over private cache assertions.

- **HUD** — enable, settle, change a setting, remove and replace the source
  while the old panel survives. Verify old effects disappear, new targets
  receive current state and rapid re-enable creates one active owner.
- **Menu** — edit through the renderer, switch tabs and close with pending
  work. Exercise failed and delayed saves, context replacement and a newer
  edit arriving before restore. Keep frozen historical inputs independent
  of the current writer.
- **Runtime cost** — compare the same inputs and actual feature outputs.
  Follow [profiling](PROFILING.md). A stopped feature can look cheap.

The suite covers only the cases in the current files. Check [client cases](TEST_CHECKLIST.md)
after the maintainer repacks. Record skipped and unavailable evidence explicitly.
