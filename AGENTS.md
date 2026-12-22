# QOLLOCK

Deadlock HUD mod for Source 2 Panorama. [Architecture](ARCHITECTURE.md) maps
owners and technical contracts. Read the relevant sections only. Verify active
XML includes, CSS imports, current exports, callers, an analogous implementation
and existing tests in the target context. HUD and settings have separate globals.

## Routes

- Shared helper → [selection guide](docs/HELPERS.md), implementation and a real caller.
- Settings → [entire change path](docs/ADDING_SETTINGS.md). Ask for new persistent defaults.
- Visible copy, including Dev tools → [English source keys](docs/LOCALIZATION.md).
- HUD investigation → [tools](docs/TOOLS.md), [profiling](docs/PROFILING.md)
  and [capture limits](tests/fixtures/hud/README.md). Profile candidates, trace
  search roots or style writers, compare matching inputs, coverage and outputs.
  Count JS child enumeration too. Repeated reads or writes alone prove no waste.

## Code quality

- Prefer readable, focused changes. Reuse matching helpers and avoid speculative layers. Keep small features together,
  split complex ones by responsibility and separate diagnostics from normal updates.
  Each feature owns its UI, state and settings. Share through explicit APIs.
- Use Panorama-supported JS, IIFEs, namespaces and explicit imports through XML.
  Use `const` by default and `let` for reassignment. Preserve globals, callback semantics, concurrency
  and rejection handling. Prefer `async/await`. Never use async Promise executors.
- Treat defaults and config views as read-only. Write through the owning API.
  Derive settings in change hooks. Use the scheduler for necessary live work.
  Keep lifecycle hooks and Scheduler callbacks synchronous. Guard delayed results
  by operation and owner identity. Surface failures. Record successful writes only.
- Bound work and retries. Avoid redundant searches, allocations and writes.
  Release owned UI, styles, classes, handlers and schedules on disable, replacement
  and failed enable. Invalidate caches even when an old panel survives.
- Verify commands, events, IDs and paths with working calls, current extracted
  XML and native Debugger evidence. Follow direct children for each verified layout.
  Search descendants only inside the smallest owner when required. Retry misses
  there. Never widen scope, borrow another owner or walk the entire HUD in JS.
- Mark native XML edits and additions with named `<!-- ==== -->` separators.
  Keep CSS wrappers import-only. Preserve baseline, paths, cascade and documented
  replacements. Edit the scoped feature rule in its owning chain. Leave `base/`
  intact. Require evidence for specificity increases or `!important`.

## Delivery

- [Test behavior](docs/TESTING.md) through production paths, including relevant
  settings, late/replaced sources and disable/re-enable. Reserve source checks for structure.
- Preserve unrelated work. Remove your temporary files and superseded active paths.
  Update affected English docs in the same commit when behavior, contracts,
  ownership or checks change. Write docs in English. Keep defaults, ranges and key lists in source.
- Agree policy, contract or acceptance changes explicitly before implementation.
  Versions, schemas, wire formats and update markers require separate authorization.
- Verify `npm test` before every small logical commit. Push only on explicit
  request. Never open PRs.
- Maintainer only — compilation, repacking and installation. Never run `build_mod`
  scripts or `resourcecompiler.exe`, touch game addons or create or modify VPKs.
  Separate offline results from pending client checks for visuals, FPS and restart durability.
