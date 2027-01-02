# Contributing to QOLLOCK

Requires **Node.js 24** and **Python 3** (CI runs 3.12). Run `npm ci` once at the repository root. Optional pre-commit hook: `bash setup-hooks.sh`.

## Mandatory checks before opening a PR

1. **Always run `npm run check:pr`** — runs the full `npm test` suite (~30 s), compares HUD operation rates against `origin/main` on the tracked December HUD tree (`scripts/compare_hud_refs.js`), and runs the 3-cycle lifecycle audit (`scripts/audit_runtime_lifecycle.js`).
   - While iterating, run a single test file (`node --test tests/clean/<name>.test.js`) and trace your owner (`node scripts/trace_feature_hud.js <owner> --sites --json`).
   - Paste the Markdown table from `npm run check:pr` into the PR description. CI also runs this diff on every PR.
   - When optimizing a feature, also pass `--observe` to `scripts/compare_hud_refs.js` so you verify the feature output still matches (a broken feature looks cheap).
2. **Never commit** `captures/`, `tools/bench/local.json`, `tools/bench/runs/`, credentials, or compiled `.vpk` files.
3. **Approval gates:** agree any new persistent default, package version, schema semver, share-code wire change, or update marker separately with a maintainer.

## Live client testing & VProfLite replay benchmark (Windows)

Required for FPS claims, layout/visual fixes, CEF storage changes, or Deadlock game updates. If you cannot test in the live client, mark **pending maintainer client check** explicitly in the PR.

1. **Enable console logging:** in Steam → Deadlock → Properties → Launch Options, add `-condebug`.
2. **Get the reference replay (`replays/141230379.dem`):**
   ```powershell
   python tools/bench/fetch_replay.py
   ```
   This auto-detects Steam's `game/citadel/replays/`, downloads the pinned replay from the `bench-replay-v1` GitHub Release, and verifies its SHA-256.
   - If a Deadlock patch breaks the reference replay, run an A/B comparison (`before` vs `after`) on any recent local match replay with `--demo replays/<match> --tick <tick> --slot <slot>` and evaluate with `--allow-custom-replay`.
3. **Stage and compile a diagnostic build** (uses [build_mod](build_mod/README.md) with Reduced CSDK 12; never ship a staged bench build):
   ```powershell
   python tools/bench/prepare_bench.py --ref origin/main --out captures/stage-before
   python tools/bench/prepare_bench.py --working-tree --out captures/stage-after
   ```
4. **Capture VProfLite runs** (with Deadlock closed; no CapFrameX or custom `F11` bind required — default mode resumes via console `demo_resume`):
   ```powershell
   python tools/bench/replay_bench.py --manifest tools/bench/runs/pr.json capture BASE_GAME
   python tools/bench/replay_bench.py --manifest tools/bench/runs/pr.json capture core --runs 2 --build captures/stage-after/build.json
   node tools/bench/evaluate.cjs tools/bench/runs/pr.json
   ```
   Copy `tools/bench/local.example.json` to `tools/bench/local.json` only if Steam auto-detection fails or your console key is not `F7`.
5. **Native resource checks:** set `DEADLOCK_GAMETRACKING_DIR` / `QOLLOCK_VANILLA` to a local checkout of `SteamTracking/GameTracking-Deadlock` when running `scripts/audit_game_update.js` or `scripts/extract_game_api.js`.

See [AGENTS.md](AGENTS.md) for concise coding-agent rules, [docs/PROFILING.md](docs/PROFILING.md) for deep profiling workflows, and [docs/TEST_CHECKLIST.md](docs/TEST_CHECKLIST.md) for manual client acceptance cases.
