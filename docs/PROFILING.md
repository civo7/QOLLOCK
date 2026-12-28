# HUD performance evidence

[Choose a tool](TOOLS.md) · [Capture identity](CAPTURE_TESTING.md) ·
[Client scenarios](TEST_CHECKLIST.md)

## Find the work

1. Run `node scripts/profile_hud.js --seconds 20 --json`. Review enabled
   owners, errors, unsupported calls, read and enumeration coverage. A low
   ranking may hide a read-heavy path. Grouped reads do not identify the
   same panel, value or unnecessary work.
2. Trace the owner with `node scripts/trace_feature_hud.js ql_compass --sites --json`.
   Use `--all` for attribution gaps or `--events` for individual calls.
   A filter narrows the report. Other features still run.
3. For styles use `node scripts/trace_styles_hud.js --events --json`.
   Compare panel identity, property, writer and order. UIDs are local to
   the run. Paths can reflect an earlier parent. Requested values do not
   establish native readback, visibility or a conflict.
4. Check a steady interval and transitions. Inspect lookup misses, native
   traversal visits, `Children`, returned references, `GetChild`,
   `GetChildCount`, `GetParent` and `IsValid` separately. Moving traversal
   into JS or slowing a retry can hide work or delay recovery.

The HUD profiler, its tracers and the lifecycle audit run the client cadence
on a virtual clock. This includes the scheduler grid, staggered subscribers,
steady compass rate and closed-shop Quickbuy backoff. Unit fixtures may use
exact delays instead. Never compare old exact-delay counts to client cadence.

The profiler and lookup tracer normally use expanded settings. Use
`--defaults` for the normal configuration and `--enable KEY=VALUE` for
specific branches. Choose `--healthbar` explicitly when comparing variants.
Match capture, effective settings, warm-up, sample duration and enabled owners.
Use `--tree` for the profiler and comparator and `--capture` for traces.

## Compare revisions

```sh
node scripts/compare_hud_refs.js --before HEAD --after working-tree --expanded --seconds 20 --json
```

Add `--observe` with a read-only expression returning JSON for the actual
feature output, e.g. relevant labels and class membership on the verified
owner. The comparator reads Git sources without checking them out. Inspect
`comparison.issues`, coverage and observation status. Without valid inputs,
matching coverage and equal start/end observations, percentages are withheld.
Even matching endpoints can miss a broken intermediate transition. Exercise
it separately. A crash or disabled owner invalidates an apparent saving.

Use `node scripts/audit_runtime_lifecycle.js --cycles 3 --json` to compare
modeled HUD and quickbuy lifetimes. Separate steady background callbacks from
growth across cycles. Keep callback errors, attribution gaps and pending work
in the report. Offline counts and synthetic weights cannot establish FPS.

## Live automation

Start with the existing Windows scripts. Use a separate diagnostic build
with explicit permission to compile and install. Keep the game closed
until the runner starts it through Steam. Set `-condebug` and configure
the console key in the rewrite's ignored `tools/bench/local.json`.
The runner uses the foreground game and replaces the clipboard during
export. It expects a 1920 × 1080 client for the two Midtown clicks.

```powershell
$bench = Join-Path $rewrite 'tools/bench'
python "$lab/prepare.py" $env:DEADLOCK_GAMETRACKING_DIR --qollock . --output $stage
# Compile and mount only the diagnostic copy for this session.
python scripts/run_panorama_lab.py --bench $bench --lab $lab --out captures/midtown-01 L K N
```

Supply checkout paths for `$rewrite` and `$lab` (Panorama-Lab next to
HUD-Dumper), plus a new staging directory. The script starts the receiver
before each hotkey. L compares slot identity and includes controls. K times
operations. N checks attribute delivery. Only the rewrite Lab build also
exercises its isolated CEF save with N. M probes style changes. Check
`controls.passed`, presence, per-target errors and actual resolver samples.
A missing target can mean the probe path is wrong. Remove the diagnostic
copy after the client exits.

For a loaded HUD, replace the preparation command above with
`python scripts/prepare_user_full.py --bench $bench --lab $lab --out $stage`.
This variant uses the current working tree. It runs one isolated multipart
CEF check at startup. Verify `[QLActive]`, `[QLCef] check [true,...]` and
`[QLCef] removed true` in console.log. Group reply lines by request and
sequence to detect duplicate titles. No player settings are needed.

## Player bindings after a game update

```powershell
python scripts/topbar_replay.py --bench $bench --stage $stage --prepare HEAD
# Compile and mount the diagnostic copy in $stage, then close the game.
python scripts/topbar_replay.py --bench $bench --stage $stage --capture captures/players.json
```

Use a new report path. Replay 141230379 starts with slot 3 at tick 5100,
then seeks forward to 146600 for slots 10, 3 (Escape) and 10. Check
`complete` before using a report. A failed pass can leave partial results.
Compare reference IDs, name matches, timer input/output and rank image
presence. Slot selection is a request. Check the actual spectator flags.
Each pass samples at 0, 1, 3 and 6 seconds. Remove the diagnostic VPK
after exit. Keep these probes out of FPS captures.

## Replay timing

Use the rewrite's `tools/bench/replay_bench.py` and its local config.
The reference is `replays/141230379`, tick 146600, slot 10. Run 20 s
of shader warmup and at least two fresh 18 s passes per revision. F11
resumes a measured pass and can trigger CapFrameX. Verify the capture
file or label the run VProfLite only. Compare FPS, P1, Javascript and
PanoramaUI avg/p99 with identical settings and active sources.

```powershell
python scripts/prepare_user_full.py --bench $bench --ref HEAD --out $stage
# Compile and mount this diagnostic copy only. Use a new manifest per build.
python "$bench/replay_bench.py" --manifest $manifest capture USER_FULL --runs 2 --build "$stage/build.json"
```

Use the same checkout to decode both profiles. The staging script reads
the committed runtime at `--ref`, isolates browser keys and seeds the
HUD with USER_FULL from the runner's budget. L selects it. M checks seven
settings, HUD owners, active count (at least 40) and registry errors.
Compare `[QLProfile]` counts and inspect both error lists in console.log.
Remove the diagnostic VPK after exit. A normal build has no QLBench
markers. BASE_GAME requires an unmodified installation.

Historical PresentMon traces use [the collector](../scripts/capture_game_frames.ps1)
and [frame analysis](../scripts/analyze_game_frames.js). The current
client scripts do not emit its NativeFPS markers.

### Attribute scheduler work

Use a separate diagnostic capture with the same replay and M checks.
Replace the staging command above with
`python scripts/prepare_scheduler_trace.py --bench $bench --ref HEAD --out $stage --detail`.
After exit, save console.log and run
`python scripts/summarize_scheduler_trace.py $log --skip-warmup`.
Each M records scheduler batches from seconds 1 through 17. Skip the first
window only when it was the shader pass. Omit `--detail` for owner timing alone.

Offsets are milliseconds. Durations are microseconds, quantized to 1000 µs
when `highRes` is false. Compare aggregates over equal windows. `slow` counts
batches at least 2 ms long and reports each owner's time in those batches.
`over2ms` counts callbacks reaching that threshold. The game clock excludes
its timed second subscribers. Nested `part/` samples overlap their callers.
This probe adds overhead and excludes work outside the scheduler. Use clean
VProf captures for frame percentiles and the JS share of frame time.
