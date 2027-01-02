# HUD performance & live replay benchmarking

[Diagnostic tools](TOOLS.md) · [Client acceptance](TEST_CHECKLIST.md) · [Contributing](../CONTRIBUTING.md)

## 1. Mandatory offline checks (no game required)

Run from the repository root (uses the tracked December Hero Testing tree `tests/fixtures/hud/2026-12-23-hero-testing.json`):

```sh
npm run check:pr             # full npm test + compare_hud_refs vs origin/main + 3-cycle lifecycle audit
npm run check:pr:perf        # fast (~7 s) perf + lifecycle diff only
```

Digging into a specific owner or style hotspot:

```sh
node scripts/profile_hud.js --seconds 20 --json
node scripts/trace_feature_hud.js ql_compass --sites --json
node scripts/trace_styles_hud.js --events --json
node scripts/compare_hud_refs.js --before origin/main --after working-tree --expanded --seconds 20 --observe "<expr>" --json
node scripts/audit_runtime_lifecycle.js --cycles 3 --json
```

- Always add `--observe` with a read-only JSON expression returning observable feature output when claiming an optimization; a crashed or disabled owner looks cheap.
- The simulator runs client cadence on a virtual clock. Use `--defaults` for normal config, `--enable KEY=VALUE` for branches, and `--healthbar <0..5>` for variants. Offline counts cannot establish FPS—use VProfLite below for frame timings.

### Using a custom HUD capture

Keep ad-hoc captures in gitignored `captures/` (never commit them):

```sh
node scripts/import_tree_dump.js receiver.json -o captures/scenario.json --stats
node scripts/audit_lookups_vs_capture.js captures/scenario.json --json
node scripts/profile_hud.js --tree captures/scenario.json --seconds 10 --json
```

Pass `--vanilla <extracted-panorama-dir>` (or set `QOLLOCK_VANILLA`) to add native XML evidence.

## 2. Portable VProfLite replay benchmark (Windows)

All benchmark tools live directly in [tools/bench/](../tools/bench/) (`budget.json`, `prepare_bench.py`, `fetch_replay.py`, `replay_bench.py`, `evaluate.cjs`).

### One-time setup
1. Add `-condebug` to Deadlock's Steam Launch Options.
2. Fetch and verify the reference replay (`replays/141230379.dem`, tick `146600`, slot `10`):
   ```powershell
   python tools/bench/fetch_replay.py
   ```
   Steam's `game/citadel` path is auto-detected from the registry and `libraryfolders.vdf`. Copy `tools/bench/local.example.json` to gitignored `tools/bench/local.json` only if auto-detection fails or your console key is not `F7`.

### Run a before/after comparison
1. Stage isolated diagnostic trees (never ship a staged bench build; CEF storage is isolated under `PanoramaLab/Perf/`):
   ```powershell
   python tools/bench/prepare_bench.py --ref origin/main --out captures/stage-before
   python tools/bench/prepare_bench.py --working-tree --out captures/stage-after
   ```
2. Compile and mount **one** diagnostic tree at a time via `build_mod` (or keep addons empty for `BASE_GAME`), then close Deadlock before running the runner.
3. Capture `BASE_GAME` and modded profiles (`@core` = `T0_DEFAULTS`, `USER_FULL`, `CHAT_HINT`; or specific feature names from `python tools/bench/replay_bench.py list`):
   ```powershell
   python tools/bench/replay_bench.py --manifest tools/bench/runs/after.json capture BASE_GAME
   python tools/bench/replay_bench.py --manifest tools/bench/runs/after.json capture core --runs 2 --build captures/stage-after/build.json
   node tools/bench/evaluate.cjs tools/bench/runs/after.json
   node tools/bench/evaluate.cjs --compare tools/bench/runs/before.json tools/bench/runs/after.json
   ```
- Default mode uses console `demo_resume` and `VProfLite` only (no CapFrameX or custom `F11` bind needed). Pass `--capframex` if you explicitly want DXGI capture via `unpauseKey`.
- Before launching Deadlock, `tools/bench/vpk_audit.py` inspects the VPK directory indexes in `game/citadel/addons/` and blocks extra Panorama `.vxml_c`/`.vcss_c`/`.vjs_c` mods (non-Panorama skin/sound VPKs are allowed; override with `--allow-extra-panorama-mods`).
- If a Deadlock patch breaks `141230379.dem`, run both `before` and `after` on any fresh local match replay:
  `--demo replays/<match> --tick <tick> --slot <slot>`, and evaluate with `--allow-custom-replay`.
- Budgets (`tools/bench/budget.json`): `T0_DEFAULTS` JS avg ≤ 0.01 ms / p99 ≤ 0.05 ms; `USER_FULL` & feature profiles JS avg ≤ 0.10 ms / p99 ≤ 0.50 ms / 1s-p95 ≤ 0.70 ms / PanoramaUI delta ≤ +0.15 ms.
- Remove the diagnostic VPK after Deadlock exits.

## 3. Advanced client diagnostics (optional)

### Attribute scheduler work per owner
```powershell
python scripts/prepare_scheduler_trace.py --ref HEAD --out captures/stage-sched --detail
# Compile/mount captures/stage-sched, run replay_bench.py capture USER_FULL, then:
python scripts/summarize_scheduler_trace.py "<citadel>/console.log" --skip-warmup
```
Adds probe overhead—use clean VProfLite captures above for FPS and JS frame share.

### TopBar player bindings after a game update
```powershell
python scripts/topbar_replay.py --stage captures/stage-players --prepare HEAD
# Compile/mount captures/stage-players, close Deadlock, then:
python scripts/topbar_replay.py --stage captures/stage-players --capture captures/players.json
```
Pass `--demo replays/<match>` if testing on a newer replay. Check `"complete": true` in the JSON report.

### Midtown Panorama-Lab (requires external `Deadlock-UI-Mods` checkout)
```powershell
python "$lab/prepare.py" $env:DEADLOCK_GAMETRACKING_DIR --qollock . --output captures/stage-lab
# Compile/mount captures/stage-lab, close Deadlock (requires focused 1920x1080 window), then:
python scripts/run_panorama_lab.py --lab $lab --dumper $dumper --out captures/midtown-01 L K N
```
For a loaded `USER_FULL` HUD + CEF multipart check, stage with `python scripts/prepare_user_full.py --lab $lab --out captures/stage-lab`.
