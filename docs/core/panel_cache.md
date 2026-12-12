# Typed panel cache

Source: `panorama/scripts/ql_panelcache.js`; export `QOL.panelCache`.

`getPanel` validates handles; `getList` validates a nonempty array of handles.
Data entries have no panel validation. Keys share a context-wide namespace.

This is the sole panel-cache storage. `ql_state.js` publishes only shared runtime
snapshots, without a second panel dictionary or exposed cache internals. The
retained root `QOL` access names delegate to this cache; `setCachedPanel(key, null)`
clears that key across categories. Typed callers select their category explicitly.
Core HUD's bounded-miss resolvers retain private discovery records and publish
resolved handles here; their miss deadlines reset when the root or ID changes.

`resolve(parent, cacheKey, traverseId)` associates the resolved handle with both
parent and ID, validates ancestry on reuse, and re-resolves moved/replaced panels.
It also checks the selected panel against its current direct parent/ID.
Invalid parents and failed lookups clear that entry. Misses are not backoff-cached.
`setPanel` invalidates the resolver association. `clear` resets entries and
associations. Features must clear only their own keys and still invalidate any
style signatures derived from replaced panels.

`createIdResolver(id, options?)` returns a feature-owned `{resolve(root, force?),
reset()}` without using shared cache keys. By default a live handle under an
unchanged search root is reused in O(1), without checking ancestry. Set
`refreshMs` to periodically repeat discovery on a resolve, for example when
an earlier duplicate could take priority. Misses return null and back off for
`retryMs`. A root change or `force` bypasses both deadlines.

`ownerPath` supplies an authoritative direct-child path, including an empty
path when the root owns the target directly.
Steps are ID strings or `{className}` selectors of immediate children. An
`{id, optional: true}` step can account for a known outer wrapper; a step naming
the current panel is already satisfied. The final ID is searched directly under
the selected owner. A miss returns null, including on forced reads. A thrown
native lookup remains retryable and does not skip an optional step.
Use a resolver without `ownerPath` only for an explicitly scoped descendant
lookup whose supplied root is the narrowest verified owner.
Do not infer mandatory paths from the absence of panels in a single capture.

Event-driven callers such as damage impact and damage report opt into
`validateOwnerPath: true` with `ownerPath`. Each live hit checks the cached
parent links and selectors through the final ID. A broken link or selector
triggers immediate discovery on the same path. An absent optional wrapper
is rechecked directly. This does not schedule work, detect earlier duplicates
while the chain still matches, or change descendant resolvers.

Call `reset()` on disable and invalidate caller-owned style/content signatures
when the resolved handle changes. The resolver neither restores styles nor
proves player identity. Supply breadcrumbs only from verified source/captures;
an absent panel remains a conditional discovery case. A missing capture alone
does not establish that a panel ID is obsolete.
