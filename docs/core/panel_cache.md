# Panel lookup and invalidation

Reuse a result only for the lifetime of the fact it represents.
A live handle can outlast the slot it once occupied.

| Question | What to keep | When to read again |
|---|---|---|
| Which panel occupies this slot now? | A local variable for one synchronous update | Before the next update that needs the slot |
| Which branch owns a stable label? | A scoped resolver for that branch | On owner change, invalidation or a bounded refresh |
| Did the search fail? | The next retry time | At the deadline or immediately on a reset |
| Did we already draw this value? | The last successful write and its target | When the target or value changes |

Prefer a direct child read when it is done once per update. Share a result
within that update. `withHudReads(hud, work)` shares HudCore and its fixed
native branches during boot, settings publication and game-state delivery.
Its synchronous scope ends even when a listener throws. It never retains
player slots, queue rows or feature-created children.

Street Brawl keeps the mode for five seconds
and reads the current counter when it expires. It needs no stored panel chain.

[PanelCache](../../panorama/scripts/ql_panelcache.js) has one resolver for both
named HUD entries and feature-local lookups.

- Use `resolve(parent, key, id, options, force)` for shared names. Keep the
  options object stable. Changing the parent, ID or options invalidates the
  result. `clear()` drops named hits and retry deadlines, and increments a
  shared cache epoch so local `createIdResolver` instances also reset cleanly
  on `engine:game_state_changed` with a single integer check. The
  three-argument form retries on each miss.
- Use `createIdResolver(id, options)` locally. Call `resolve(root, force)` and
  `reset()` on disable. Local readers reset automatically on `clear()` as well.
- Set `ownerPath` to direct ID or class steps. An empty path means a direct
  child. Stable verified HUD branches omit `validateOwnerPath` and `refreshMs`
  so hits check only liveness (`IsValid()`) until `engine:game_state_changed`,
  HUD replacement, or `force`. Use `validateOwnerPath` or `refreshMs` only for
  unverified or proven-dynamic branches. Without a path the resolver searches
  descendants of the supplied owner and checks membership on reuse. A missing
  step never widens the search.
- `retryMs` delays another miss. `refreshMs` bounds a successful hit, which
  otherwise has no deadline. Force bypasses both. A new sibling can take
  priority while all parents still match. Re-select the slot before writes
  that depend on the exact player. Release old styles when rebinding.

Test a missing source that appears late, a living replaced ancestor, same-size
row reuse and re-enable. [Cache regression](../../tests/clean/panel_cache_and_style_owner.test.js).

## Validity and identity in the HUD

Panorama Lab recorded 1,471 samples across five sessions with 133 targets
each. Chat and Map resolved in every sample. Every stale validity-only
result involved a damage slot, a player slot or one of their labels.
Parent checks had the same mismatch totals. These are repeated observations
of stale slots, not counts of distinct replacements.

| Recording | Samples | Validity only | Parent checks | Event refresh |
|---|---:|---:|---:|---:|
| my40nyk6 | 291 | 3464 | 3464 | 288 |
| my40wd24 | 289 | 708 | 708 | 12 |
| my4gajup | 298 | 0 | 0 | 0 |
| my4gc94h | 297 | 2504 | 2504 | 500 |
| my4gf5g7 | 296 | 5592 | 5592 | 596 |

Counts come from `meta.watch.targets[*].policies[*].stale` in the Lab
exports. Sampling cannot establish permanent identity between updates.
In my4ggprp, the direct HUD chat path averaged 1.46 microseconds and
a missing descendant across the HUD averaged 1,690 microseconds (29 calls).
This compares two specific probes. It does not predict frame rate.

Keep static HUD branches on `IsValid()` + `engine:game_state_changed`
invalidation, and re-select dynamic per-player or dynamic-child slots before
writes that depend on the current child. A signature binding that disappears
releases its flash before the next retry. Top-bar membership can stay stable
while `StatusRow` appears or moves. Resolve it directly on each game second
before reading its cached labels.
