# Settings window

Menu scripts live in [panorama/scripts/ui/](../../panorama/scripts/ui/) under [hud_escape_menu.xml](../../panorama/layout/hud_escape_menu.xml).

## UI/UX Contract

Gameplay and Audio tabs declare sections via `Q.ui.controls.renderSections(parent, sections)` using a strict 4-level hierarchy:

1. **Top-Level Section (H2):** static or toggleable (`title`, `enableKey` or `isEnabledFn`/`onToggleFn`, optional `customize`). `renderSections` inserts `RowSeparator` automatically between sections—never before the first, after the last, or inside a body.
2. **Sub-Group (H3):** `type: "subgroup"` renders a quiet header or collapsible chevron (`collapsible: true`). Never nest H2 `SectionTitleRow` panels.
3. **Setting Row:** `SettingRow` for toggles, dropdowns, sliders, palettes, multitoggles, and inline `customize: "<elementId>"`.
4. **Expandable Sub-Group (Level 2.5):** dependent `children` (`childWhen`/`when`) mount inside `.SettingSubGroup` with a left accent rail. Parent Reset and `HasChanged` include child keys.

- **Naming & Search:** do not repeat tab/section names in child rows; preserve retired names in `searchAliases`.
- **Fault Isolation:** `renderSections`, `createRow`, `window.renderTab`, and `buildSearchSectionIndex` isolate errors per item/section/tab.

## Non-obvious menu invariants

- **Stateless Console controls:** `Console` keeps `[Off] [On]` `runtime_buttongroup` buttons because Panorama cannot read back current engine cvar values.
- **Load order:** resolve `Q.ui.controls` at render time—its script loads after tab modules.
- **CSS import order:** in [ql_settings.css](../../panorama/styles/ql_settings.css), keep property icons before Active Stats, shared animations before consumers, and theme rules (including `.SettingSubGroup` and `.QOLSubGroupHeaderLabel`) across all 7 themes.
- **Sliders & reset:** exact typed values may exceed slider travel—preserve them on readback/refresh; pass `resetKeys` on sections with custom panels (`ACTIVE_ITEM_SLOTS`, `ON_DEATH_GAME_*`, hidden Customize siblings).
- **Tooltips:** one hover at a time; a voice option sends `mouseout` while its row anchors placement; track scroll during delay and invalidate on mouseout/close/tab/window change.
- **Friends search & presets:** remove only `QOLFriendSearchHidden` on retired rows. Preset preview (`ui/presets.js`) must preserve the `Bread`/`BreadRollius` alias and never silently substitute another preset on unavailable tiles. Keep retired `PREVIEWS_ENABLED` reserved in old share codes.
- **Window lifetime:** closing the window leaves Escape open; distinguish menu resume, window cancel, and walkthrough (`ui/visual_check.js`). `cloud_sync.js` owns [Auto-Save](../core/storage_bridge.md).
