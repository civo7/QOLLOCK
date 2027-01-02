# After a Deadlock update

Use the local dependency audit to find consumers, and the upstream review
to propose resource changes. Neither establishes that the client still renders.

## Compare extracts

Set `QOLLOCK_VANILLA` to the extracted `panorama` directory containing `layout/`
and `styles/` or pass `--vanilla` each time. **Before replacing the old extract**
run `node scripts/audit_game_update.js snapshot --label before-update`.
Keep `scripts/game_update_runs/before.json`. The snapshot records actual files,
including local edits. Use the same new `--baseline <path>` on both commands
for another cycle. Never reconstruct the baseline from the updated files.

After replacement run `node scripts/audit_game_update.js check --json` for
all call sites and changes. Text output caps dynamic and unverified lists.
Exit 0 means completed. `--fail-on-change` returns 1 for findings or changed
overrides. Invalid input or parse errors return 2.

- `SOURCE_REMOVED` lost all evidence. `SOURCE_CHANGED` lost a location, type
  or ancestor path even if the name survives elsewhere. Check changed
  overridden XML for bindings and includes independently of JS hits.
- `UNVERIFIED` lacks recognized evidence. `modOnly` can mean a copied reference.
  `dynamic` needs manual tracing. [Scanner](../scripts/audit_game_update.js)
  sees some constant aliases and wrappers, including inactive scripts.
  CSS references, conditional snippets and C++ panels need live confirmation.

## Review a proposal

[upstream.json](../upstream.json) tracks native blobs. Preview with
`python scripts/upstream_sync.py --dry-run`. This writes local reports in
`.upstream-review/` without applying or validating a changed tree.
[Actions](../.github/workflows/native-update.yml) runs hourly, manually or
on `game-update`. Its manual preview applies candidates in a disposable
checkout for validation and skips publication and Discord. Inspect the
artifact even on failure. Incomplete native listings must stop the review.

- CSS can replace a matching baseline or merge disjoint edits. Preserve
  local syntax repairs. Source scanning cannot verify native grammar.
  For XML inspect insertion parents, unique anchors, bindings and reference
  suffixes after structural checks. Keep upstream deletions and conflicts
  pending for review. The Native XML checks in `report.md` compare the
  proposed XML (or retained local file) against the new native file. Check
  missing tag/ID pairs, attribute bindings and global listener classes.
  Repeated items count separately. These hints do not change merge status
  or detect a move that preserves the counts.
- `blob` and `base_commit` track the applied base. `pending_blob` preserves
  unresolved evidence, including removal. After resolving a specific override
  the maintainer can acknowledge it with
  `python scripts/upstream_sync.py --sha <reviewed-commit> --accept-review <native-path>`.
- Keep manual fixes separate from `codex/native-resource-update`. The bot
  maintains one review PR and never merges it. It requires Actions PR creation
  permission. Duplicate suppression considers the native fingerprint and
  proposed source, tests and tooling. New watched paths invalidate Worker
  checkpoints. See [automation setup](RELEASING.md).

## Historical evidence

For merge and return-to-base checks with a fetched GameTracking checkout,
choose a new ignored output directory and pin the native revision.

```sh
python scripts/replay_native_updates.py --native-repo <checkout> --ref <sha> --revisions 60 --cases 200 --output .upstream-review/native-history-run
```

Read `report.json` for blobs, refusal reasons and restore differences.
Coalescing additions already present locally can change the return diff.
A pending file retains its local source. Review ownership before inferring loss.

**Coverage gap.** [Replay](../scripts/replay_native_updates.py) looks for
top-level `tests/*.test.js` and names retired mutation tests. Its
`--file-tests`, `--snapshots` and `--mutations` cannot establish current suite
coverage. Run [current checks](TESTING.md) on the proposed tree.

At native revision `0ba033e3eea00d658d63e03719295cf5039e8057` an obsolete
quickbuy card dimension blocked review. Check actual dependencies before
changing an assertion. Preserve queue hooks, enhanced preview alignment,
party button/count geometry, name-dependent stamina placement, shop stacking,
fixed-icon map proportions, localized practice controls and HUD bootstrap.
Verify full/locked slots, high souls, shop input, respawn, hideout and re-entry
in the client. Compare [fresh captures](PROFILING.md#using-a-custom-hud-capture) for missing owners.
