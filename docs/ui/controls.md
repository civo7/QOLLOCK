# Settings window

Work in [the menu scripts](../../panorama/scripts/ui/) loaded by
[hud_escape_menu.xml](../../panorama/layout/hud_escape_menu.xml).

## Settings UI/UX Contract

Gameplay and Audio tabs declare their sections through `Q.ui.controls.renderSections(parent, sections)`.
Every tab follows one 4-level visual and interaction hierarchy:

1. **Top-Level Section (H2):** Either a static section (`title`, optional `customize`)
   or a toggleable feature section (`title`, `enableKey` or `isEnabledFn`/`onToggleFn`,
   optional `customize`). `renderSections` inserts one `RowSeparator` between top-level
   sections automatically — never before the first, after the last, or inside a section body.
   Section headers hold only title, hover Reset, optional master switch, and optional Customize.
2. **Sub-Group (H3):** `type: "subgroup"` renders either a quiet `QOLSubGroupHeader`
   (`createSubGroupHeader`) or a chevron `createCollapsibleSubSection` (`collapsible: true`).
   Never nest H2 `SectionTitleRow` panels inside another section.
3. **Setting Row:** `SettingRow` for toggles, dropdowns, sliders, palettes, multitoggles,
   and action/customize rows (`type: "customize"`). Individual rows may attach an inline
   Customize button (`customize: "<elementId>"`) instead of creating a duplicate H2 header.
4. **Expandable Sub-Group (Level 2.5):** Dependent child rows (`children` + optional `childWhen`,
   or `when`) mount inside `.SettingSubGroup` with a left accent rail and collapse smoothly
   when the parent is inactive. Parent row Reset and `HasChanged` include child keys.

- **Naming & Search:** Follow the descendant naming rule (do not repeat tab/section names
  in child rows or duplicate the H2 header as the first row). Preserve legacy names in
  `searchAliases` so existing search queries keep working.
- **Fault Isolation:** `renderSections`, `createRow`, `window.renderTab`, and
  `search.buildSearchSectionIndex` isolate exceptions per item, section, and tab so one
  malformed entry cannot prevent the settings window or search index from building.
- **Stateless Console Controls:** `Console` keeps `[Off] [On]` `runtime_buttongroup` buttons
  because Panorama cannot read back current engine cvar values.

## Adding a row or tab

1. `layout.js` owns sidebar order, groups, names and icons via `ql_settings_tabs.js`.
   Follow `registerTabRenderer` in `window.js` to the visible rows, usually in
   `gameplay_tabs.js` or `audio.js`. Escape has no gameplay registry. Register every tab in
   a loaded script. Resolve `Q.ui.controls` at render time because its script
   loads after the tab modules. Layout sections still feed breadcrumbs.
2. Prefer `Q.ui.controls.renderSections` for new or edited sections. `createRow` owns
   registration, validity checks, reset, inline Customize, search aliases and changed state.
   Each `mount*` function builds one widget. Attach a `hooks.sync` callback for visual
   refresh and `hooks.reset` only for runtime controls with their own reset semantics.
   Search collection exits before mounting widgets.
   Follow [the setting](../ADDING_SETTINGS.md) into `controls.js`. Use contract
   units, steps and display factors. A valid exact position can exceed thumb
   travel. Preserve it on native readback and refresh. Validate full numbers
   on Enter and blur. Keep the last accepted value on error.
3. Pass `resetKeys` on sections that include custom panels (such as `ACTIVE_ITEM_SLOTS`,
   `ON_DEATH_GAME_*`, or hidden Customize siblings like `activeItems`/`abilityPoints`).
   Keep Customize actions available when collapsed. Collect field aliases during search
   without constructing the editor.
4. [ql_settings.css](../../panorama/styles/ql_settings.css) orders component
   imports. Keep themed and interaction states with their component (including
   `.SettingSubGroup` and `.QOLSubGroupHeaderLabel` across all 7 themes), property
   icons before Active Stats and shared animations before consumers. Check
   short viewports, long translations, focus and disabled controls.

Config builds its ordinary rows once for both the card layout and search.
Only a visible render may replace feedback ownership. Search indexes backup
actions without creating the clipboard controls or cancelling pending feedback.

## Window lifetime

- Bind drag once per handle. Retire cached content, fades and late feedback
  on window replacement. Returning to the current tab supersedes a pending
  transition. Closing the window leaves Escape open. Distinguish menu resume
  from window cancel and walkthrough (`ui/visual_check.js`) gameplay.
- [Tooltips](../../panorama/scripts/ql_settings_tooltips.js) have one hover.
  A voice option sends mouseout while its row anchors placement. Track scroll
  even during delay. Hide until quiet, recheck ancestry and viewport, and
  invalidate pending work on mouseout, close, tab or window change.
- `friends.js` scopes search to one native friends list. Remove only
  `QOLFriendSearchHidden` on retired rows. Unknown names remain readable.
  Test rebinding, clear and replacement.
- Preset preview (`ui/presets.js`, preserving the `Bread`/`BreadRollius` alias and
  refusing silent fallback on unavailable tiles) and Customize lease the HUD.
  Keep the retired `PREVIEWS_ENABLED` slot reserved in old codes.
  `cloud_sync.js` owns [Auto-Save](../core/storage_bridge.md).
