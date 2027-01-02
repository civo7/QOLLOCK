# Contributing to QOLLOCK

Requires **Node.js 24** and **Python 3** (CI uses 3.12). Run `npm ci` once. Optional pre-commit hook: `bash setup-hooks.sh`.

## What to test (by change type)

| What you changed | Offline (required before PR) | Scope: own feature vs whole mod | Live Deadlock / VProfLite |
| --- | --- | --- | --- |
| Docs, translations, CI | `npm test` | Full `npm test` | No |
| Single feature fix / setting | Iterate: `node --test tests/clean/<f>.test.js` + `trace_feature_hud.js <owner>`<br>Before PR: **`npm run check:pr`** | Own feature while iterating; **whole mod** before PR (shared Scheduler, `ql_hud`, CSS) | Only if visual, layout, CEF, or native event changed (else mark `pending client check`) |
| Optimization, Scheduler, `ql_hud`, `panelCache`, hot polls, HUD CSS | **`npm run check:pr`** + `compare_hud_refs.js --observe` (prove output still matches) | **Whole mod (`USER_FULL`, 136 non-default keys)** + optional isolated profile | **Yes:** A/B `origin/main` vs PR on `USER_FULL`; paste the 4-row `VProf JS` table (`avg / active avg / p99 / max1s p95`) into the PR |
| Deadlock patch / XML overrides | `npm run check:pr` + `npm run check:origin-css` + `audit_game_update.js` | Whole mod | **Yes** (visuals + `topbar_replay.py` + `docs/TEST_CHECKLIST.md`) |

- **Never commit** `captures/`, `tools/bench/local.json`, `tools/bench/runs/`, credentials, or `.vpk` files.
- **Approval gates:** agree new persistent defaults, version bumps, schema semver, share-code wire changes, or update markers with a maintainer first.

## Live VProfLite replay benchmark (Windows)

1. In Steam → Deadlock → Properties → Launch Options, add `-condebug`.
2. Download and verify the pinned replay (`replays/141230379.dem`, SHA-256 checked):
   ```powershell
   python tools/bench/fetch_replay.py
   ```
   Steam's `game/citadel` folder is auto-detected. Copy `tools/bench/local.example.json` to `tools/bench/local.json` only if auto-detection fails or your console key is not `F7`.
   If a Deadlock patch breaks the reference replay, compare `before` vs `after` on any local match replay using `--demo replays/<match> --tick <tick> --slot <slot>` and `--allow-custom-replay`.
3. Stage `origin/main` and your branch (`build_mod` compiles each staged folder; never ship a bench VPK):
   ```powershell
   python tools/bench/prepare_bench.py --ref origin/main --out captures/stage-before
   python tools/bench/prepare_bench.py --working-tree --out captures/stage-after
   ```
4. Capture and compare (Deadlock closed before launch; default mode uses console `demo_resume` and `VProfLite` only — no CapFrameX or `F11` bind needed):
   ```powershell
   python tools/bench/replay_bench.py --manifest tools/bench/runs/before.json capture USER_FULL --runs 2 --build captures/stage-before/build.json
   python tools/bench/replay_bench.py --manifest tools/bench/runs/after.json capture USER_FULL --runs 2 --build captures/stage-after/build.json
   node tools/bench/evaluate.cjs --compare tools/bench/runs/before.json tools/bench/runs/after.json --allow-no-base
   ```
   Paste the printed `VProf JS` table (`avg`, `active avg`, `p99`, `max1s p95`) into your PR.
5. For native resource audits, set `DEADLOCK_GAMETRACKING_DIR` / `QOLLOCK_VANILLA` to your `SteamTracking/GameTracking-Deadlock` checkout.

See [AGENTS.md](AGENTS.md) for coding-agent rules and [docs/PROFILING.md](docs/PROFILING.md) for deeper diagnostics.
