# Native styles and created panels

[Implementation](../../panorama/scripts/core/ql_panel_helpers.js) ·
[Utilities](../../panorama/scripts/ql_utils.js) · [Discovery](panel_cache.md)

## Native presentation

`createNativeStyleOwner(options)` tracks requested fields per handle.
`apply(panel, styles, classes)` releases omitted fields, `retain(panels)`
releases other targets and `clear()` releases the set. Assign one writer per
native property. Retire a previous writer before handing its target to another.

- The fast path compares cached JS values. Identical requests do not inspect
  current native styles. `verify()` currently returns true unconditionally.
  For engine-owned values that can change, verify the specific native state
  or reassert deliberately. `isReleased()` checks local records only.
- `preserveClasses` includes original class membership. `preserveStyles`
  captures selected code values, e.g. stamina rotation. `baseline` lets the
  caller compose a transform relative to the original. `resetValues` writes
  neutral values before clearing. Check `releasePosition` when x/y and a
  composite position share a target. Cleanup is best effort.
- `syncStyles(panel, styles, lastSig)` needs a per-target signature. Invalidate
  it on replacement. Retry a null signature after partial failure.
- `clearStyleProperty` reports native-call rejection. `QOL_UTILS.ClearStyleSafe`
  has legacy fallbacks without an acknowledgment. `NativeStylePropertyName`
  converts camelCase to CSS names and maps border color/width/style to `border`,
  font components to `font` and margin sides to `margin`. Clearing one component
  can affect the others. Reapply surviving values where required.

Historical evidence from October 2026 identified composite storage in
`panorama.dll` (border `0x174990`, font `0x174D80`, margin `0x176F30`).
The clear binding in `panoramauiclient.dll` (`0xCD170`) could return silently
for an unknown symbol. Treat those offsets as build-specific observations.

## Created trees

Use `createOwnedTree()` only for mod-owned content. `child(parent, type, id,
properties)` reconciles by owner-local ID and expected parent. It can retire a
same-ID child on first creation, so reserve unique IDs. Hit testing defaults
off. `children` applies the same rules to a batch. `create(type, parent, id,
properties)` always creates a fresh panel tracked by handle and preserves
native interaction defaults.

`remove` takes the recorded ID or fresh handle and retires its recorded branch.
`sweep()` checks live parents and handles, returning false when the set shrinks.
It does not detect every change of first-ID match. `dispose` aliases `clear`.
Both forget records, hide live panels and request deletion. Empty bookkeeping
cannot prove that asynchronous native deletion completed. Test immediate
re-enable, reparenting and partial construction.
