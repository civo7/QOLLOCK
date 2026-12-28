# QOLLOCK

Deadlock HUD mod for Panorama. Use [architecture](ARCHITECTURE.md) and
[task guides](docs/README.md) as needed. For a live run use the
[Steam, Midtown Lab and replay scripts](docs/PROFILING.md#live-automation). Verify the active XML/CSS chain,
exports, callers, comparable code and tests. HUD and menu globals are separate.

## Code quality

- Keep features focused. Own UI, state and settings together. Separate diagnostics.
  Reuse [helpers](docs/HELPERS.md) through explicit APIs. Avoid speculative layers.
- Use Panorama-compatible JS, XML includes, IIFEs and namespaces. Prefer `const`,
  `let` for reassignment and `async/await`. Preserve globals, callback behavior,
  concurrency and error handling. Keep Promise executors synchronous.
- Follow the [setting path](docs/ADDING_SETTINGS.md). Treat defaults and config
  views as read-only. Derive values in change hooks. Localize all visible text
  through [English keys](docs/LOCALIZATION.md), including Dev.
- Keep lifecycle and Scheduler callbacks synchronous. Bound live work and retries.
  Check operation and owner identity before delayed writes. Report failures.
  On disable, replacement or failed enable release UI, styles, classes, handlers
  and schedules. Invalidate caches even if the old panel survives.
- Verify native calls and paths in working code, current extracts and Debugger.
  Follow direct children. Search descendants only inside the smallest verified
  owner. Retry there. Never widen scope, borrow panels or walk the HUD in JS.
- Preserve [CSS baselines](docs/NATIVE_LAYOUTS.md), import-only wrappers, paths
  and cascade. Edit scoped rules in their owning chain. Leave `base/` intact.
  Justify specificity increases and `!important` with evidence.
- [Profile](docs/PROFILING.md) before optimizing. Trace searches, JS enumeration
  and writes. Compare matching inputs, coverage and observable results.

## Delivery

- Preserve unrelated work. Remove temporary files and superseded paths. Update
  affected English docs alongside changed contracts, behavior or checks.
- Get explicit agreement for policy, contracts, acceptance and new persistent
  defaults. Versions, schemas, wire formats and markers need separate approval.
- [Test behavior](docs/TESTING.md) through production paths including late or
  replaced panels and re-enable. Verify `npm test` before each small commit.
  Push only on request. Never open PRs.
- Maintainer only — builds, repacking and installation. Never run `build_mod`
  or `resourcecompiler.exe`, touch addons or write VPKs. Report offline results
  separately from pending client visuals, FPS and restart checks.
