# Live settings and durable storage

| Question | Authority |
| --- | --- |
| What is the menu editing? | `MOD_CONFIG` in [ql_settings.js](../../panorama/scripts/ql_settings.js) |
| What can the HUD consume? | Native attribute readback through [panel persistence](../../panorama/scripts/core/ql_persistence.js) |
| What did the browser acknowledge? | [Storage bridge](../../panorama/scripts/core/ql_storage_bridge.js) over [CEF transport](../../panorama/scripts/core/ql_storage_transport.js) |

## Live publication

`MarkConfigDirty` marks edit intent and queues work. `FlushPendingSave` flushes
pending publication. `SaveAndSync` normalizes, refreshes the preset marker and
wraps the snapshot. The root, HUD and optional settings context each receive
`Deadlock_Mod_Settings_v1` followed by `QOL_USER_EDIT_REV` above the observed
revision floor. Readback verifies each write. A failed pair triggers best-effort
rollback on that host. Inspect `acceptedCount`, `complete` and `failures`.
One accepted host can notify the HUD via `ql_bridge.js`. Only a complete
publication is cached as complete. A notification tells the receiver to
reread attributes, not which settings to trust.

## Save and restore races

- [cloud_sync.js](../../panorama/scripts/ui/cloud_sync.js) owns autosave
  and manual Save feedback. Keep one in-flight autosave and the latest
  pending snapshot. Disabling queues the off preference once. Manual Save,
  explicit Load and Clear cancel queued autosaves.
  `saveSettings` validates and publishes, then
  waits for storage. The current preset module supplies no personal-profile
  save hook, so this path uses `qollock_settings`. A failed disk write can
  leave the change active. `saveStartupSettings` skips live publication.
  `clearSettings` removes the slot without resetting live values.
- HUD startup enables autoload. The menu mounts lazily. Each realm owns a
  direct `QOLStorageBridge` child. Idle panels can be disposed and recreated.
  Capture root and HUD identities, change stamp and intent before waiting.
  Startup retry retains the original baseline. Replacing a host with one at
  the same revision still invalidates it. Explicit Load takes a new baseline.
- Subsequent edits, saves, clears or loads can supersede an in-flight restore.
  Check `applied`, `skipped` and `notFound` independently of request success.
  `QOL.safeParseConfig` is the HUD recovery path and can clear corrupt data—never
  use it to handle a failed async restore. Publish a canonical envelope and
  verify selected readback before replacing live state.
- The high-level APIs return Promises and accept `(error, result)` callbacks.
  Guard UI completion against a replaced or closed settings instance.

## Transport compatibility

The realm-local FIFO uses a `CitadelHTMLPanel` and origin-scoped localStorage.
Wait for `QOL_BRIDGE_READY:frag1` via `HTMLTitle`. A stale page triggers bounded
navigation retries. The HTTPS fragment carries URI-encoded JSON. `q` identifies
each fragment, `f` selects save/saveChunk/load/next/remove and `a` contains
arguments including the **request** ID. The page ignores initial fragments.
Match `QOL_RES:` by request and sequence. In a live multipart round trip,
44 response titles carried 23 distinct replies. Repeated acknowledgments
must neither advance the transfer nor renew its deadline.

- Use UTF-8 Base64 for keys and outbound values. Split at most 1500 UTF-16
  units without breaking surrogate pairs. Validate order, totals and part
  acknowledgments. Progress renews the five-second timeout. Never dispatch
  expired queued work. A timeout after dispatch cannot undo a write.
- The [page fixture](../../tests/fixtures/qollock_bridge.html) reserves
  `__qol_` keys. Append the negotiated token for save, saveChunk, load and
  remove. Preserve it across duplicate ready titles. Once locked, writes
  require the token. Older clients can still read. Paths on the same origin
  share storage. [Earlier pages](../../tests/fixtures/qollock_bridge_untokened.html)
  can stay active until navigation. Rotate the service worker cache when
  changing the hosted page and verify fresh navigation and restart separately.

[Lifecycle tests](../../tests/clean/storage_bridge_lifecycle.test.js) check
lazy mount and disposal. Confirm title delivery, save acknowledgment and
persistence across a full process restart in the client.
