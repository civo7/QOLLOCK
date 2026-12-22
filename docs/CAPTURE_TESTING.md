# Capturing a HUD scenario

The [tracked hero-testing tree](../tests/fixtures/hud/README.md) supplies
the default input. For another state, request a Panorama Debugger capture
from the maintainer with the game build, hero, mode, UI state, active settings
and exact transition. Use separate captures for mutually exclusive states.

```sh
node scripts/import_tree_dump.js receiver.json -o captures/scenario.json --stats
node scripts/audit_lookups_vs_capture.js captures/scenario.json --json
node scripts/trace_feature_hud.js --capture captures/scenario.json --all --seconds 10
node scripts/profile_hud.js --tree captures/scenario.json --seconds 10 --json
```

Use a fresh destination in ignored `captures/`. Keep original input and
metadata. The receiver's unique `CitadelHudRoot` identifies the gameplay
hierarchy. A focused subtree or unrelated window forest cannot substitute
for a whole HUD. For the audit and lookup tracer, `--vanilla` adds extracted
Panorama XML evidence. Mod overrides take precedence.

## Evidence limits

- Check reconstruction validity, collection duration, branch omissions,
  description errors and `fullHudCapture`. Debugger rows can span transitions.
  Inspector state is distinct from native panel visibility.
- Missing label text and state flags can take simulator defaults. Direct dumps
  may have `computedMeasurements`. Zero is valid. Missing measurements are
  counted separately. Captured geometry cannot reflow after a style change.
- A missing ID may be conditional or in another context. A matching ID can
  belong to the wrong subtree. Confirm parent chains and live transitions.
  See [native search evidence](../tests/fixtures/native-search/README.md).
- Reproduce source loss, late appearance and replacement in controlled tests.
  Use [matching captures](PROFILING.md) for operation comparisons.
