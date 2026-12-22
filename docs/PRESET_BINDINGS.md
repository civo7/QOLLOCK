# Presets and previous settings

[ql_presets_catalog.js](../panorama/scripts/ql_presets_catalog.js) supplies
`QOL_PRESETS` to the menu. [ui/presets.js](../panorama/scripts/ui/presets.js)
owns resolution, confirmation, matching and application. Use the
[clipboard importer](core/settings_codes.md) for untrusted input.

- Resolve sparse presets against current defaults. Apply normalizers after
  overlay. Retain drag, autosave and existing update-check preferences.
  Language may change. Check the Bread/BreadRollius alias and special active
  marker before changing matching. An unavailable community tile must not
  silently substitute another configuration.
- Preset and import flows capture a previous snapshot before replacing
  settings. `qollock_previous_settings` is a single restore slot. Treat
  backup availability, current matching and [durable Save](core/storage_bridge.md)
  as independent states.
- [Preset preview](../panorama/scripts/ui/preset_preview.js) temporarily
  leases a gameplay HUD through the [Customize transport](ui/customize.md).
  Its preset kind accepts a wider field set than ordinary canvas patches.
  Back returns to the diff. Close, competing edits and HUD replacement must
  retire the preview. Keep confirmation usable without a gameplay HUD.

Check partial and full presets, previous restore, preference preservation,
language refresh and current export/import. The [historical tools](../panorama/scripts/tools/presets/README.md)
target an older source layout.
