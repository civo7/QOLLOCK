# Panel lookup and invalidation

[ql_panelcache.js](../../panorama/scripts/ql_panelcache.js) provides a HUD
cache and per-owner resolvers. Keep keys scoped to the feature and subject.
A valid panel can remain in a detached HUD, move or represent a new player.

- `getPanel` and `getList` check liveness. An empty list needs separate
  negative-cache handling. `resolve(parent, key, id)` can reuse a live handle
  by key alone. It does **not** validate the original root or ID on a hit.
- Prefer `createIdResolver(id, options)` for a known owner. Pass `ownerPath`
  with direct ID or class steps and mark only verified optional wrappers.
  The final ID is a direct child. Omitting the path uses descendant lookup
  under the supplied root. A missing step must not widen the search.
- `resolve(root, force)` resets on root change. `retryMs` bounds misses.
  Successful hits can live indefinitely by default. Use `validateOwnerPath`
  with a path, finite `refreshMs` or explicit invalidation where replacement
  can occur. A forced call bypasses both hit reuse and miss throttling.
- Check feature-specific identity separately. Release stale presentation
  before rebinding and reset signatures even when displayed text is identical.
  Call `reset()` on disable. A global cache clear does not reset local readers.

Test a missing source that appears late, a living replaced ancestor, same-size
row reuse and re-enable. [Cache regression](../../tests/clean/panel_cache_and_style_owner.test.js).
