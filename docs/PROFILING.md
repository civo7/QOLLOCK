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

## Native frame evidence

The current [Dev tab](../panorama/scripts/ui/dev_tab.js) offers a HUD walkthrough
and diagnostics. It has no configuration, minimap or exclusion investigation
launcher. The shipped scripts do not emit the `[QOLLOCK:NativeFPS]` windows
expected by the separate collector. Do not promise those scans on this build.

For compatible historical captures, `node scripts/analyze_game_frames.js
captures/<run>/frames.csv captures/<run>/capture.json` replays analysis.
Keep the raw CSV, metadata, source revision, condition IDs, settings, marker
coverage and restoration results. [Collector](../scripts/capture_game_frames.ps1)
requirements include Windows, PowerShell 7 and the pinned PresentMon executable.
A standalone probe can establish capture availability only.

Require a stable foreground process and swap chain, valid QPC/UTC alignment,
complete paired windows, comparable scene and repeated A/B/B/A blocks with
sham controls. Distinguish frame presentation intervals from displayed frames,
JS callback timing and UI cadence. Report noise, missing windows and uncertainty.
A setting exclusion can change several owners. Verify actual state, teardown
and restoration before assigning cost to one feature.
