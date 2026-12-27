# Settings window

Work in [the menu scripts](../../panorama/scripts/ui/) loaded by
[hud_escape_menu.xml](../../panorama/layout/hud_escape_menu.xml).

## Adding a row or tab

1. `layout.js` owns sidebar order, groups, names and icons via `ql_settings_tabs.js`.
   Follow `registerTabRenderer` in `window.js` to the visible rows, usually in
   `gameplay_tabs.js`. Escape has no gameplay registry. Register every tab in
   a loaded script. Resolve `Q.ui.controls` at render time because its script
   loads after the tab modules. Layout sections still feed breadcrumbs.
2. `createRow` owns registration, validity checks, reset and changed state.
   Each `mount*` function builds one widget. Attach a `hooks.sync` callback
   for visual refresh and `hooks.reset` only for runtime controls with their
   own reset semantics. Search collection exits before mounting widgets.
   Follow [the setting](../ADDING_SETTINGS.md) into `controls.js`. Use contract
   units, steps and display factors. A valid exact position can exceed thumb
   travel. Preserve it on native readback and refresh. Validate full numbers
   on Enter and blur. Keep the last accepted value on error.
3. `createSliderRow` takes an optional seventh argument `inlineCheckbox`
   (`key`, `label`, `description`). Include both keys in search, reset,
   resync and changed tracking. `createSectionTitle` takes a fourth argument,
   the [Customize](customize.md) ID. Animated sections use
   `sectionOptions.customizeElement` and `resetKeys` for extra fields such as
   AP and Active Items. Keep actions available when collapsed. Collect field
   aliases during search without constructing the editor.
4. [ql_settings.css](../../panorama/styles/ql_settings.css) orders component
   imports. Keep themed and interaction states with their component, property
   icons before Active Stats and shared animations before consumers. Check
   short viewports, long translations, focus and disabled controls.

Config builds its ordinary rows once for both the card layout and search.
Only a visible render may replace feedback ownership. Search indexes backup
actions without creating the clipboard controls or cancelling pending feedback.

## Window lifetime

- Bind drag once per handle. Retire cached content, fades and late feedback
  on window replacement. Returning to the current tab supersedes a pending
  transition. Closing the window leaves Escape open. Distinguish menu resume
  from window cancel and [walkthrough](visual_check.md) gameplay.
- [Tooltips](../../panorama/scripts/ql_settings_tooltips.js) have one hover.
  A voice option sends mouseout while its row anchors placement. Track scroll
  even during delay. Hide until quiet, recheck ancestry and viewport, and
  invalidate pending work on mouseout, close, tab or window change.
- `friends.js` scopes search to one native friends list. Remove only
  `QOLFriendSearchHidden` on retired rows. Unknown names remain readable.
  Test rebinding, clear and replacement.
- [Preset preview](../PRESET_BINDINGS.md) and Customize lease the HUD.
  Keep the retired `PREVIEWS_ENABLED` slot reserved in old codes.
  `cloud_sync.js` owns [Auto-Save](../core/storage_bridge.md).
