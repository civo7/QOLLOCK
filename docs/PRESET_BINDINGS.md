# Presets and account bindings

## Source ownership

- `panorama/scripts/ql_shared_presets.js`: `QOL_PRESETS`, flat defaults,
  `QOL_ACCOUNT_PRESET_BINDINGS` and the current settings catalog.
- `panorama/scripts/ql_legacy_compact.js`: frozen binary import schemas.
- `panorama/scripts/ql_settings_code.js`: current lossless sharing codec and its
  append-only key/reference dictionary.
- `panorama/scripts/ui/presets.js`: visible preset entries, name resolution,
  application, comparison and active-button tracking.
- `panorama/scripts/ql_config.js` and the settings normalization chain:
  migrations/dependency normalization used when values change.

`QOL_ACCOUNT_PRESET_BINDINGS` is currently empty. Historical Ranger/Gyzeh
binding investigations do not establish a current account-to-preset mapping.
Do not invent automatic account selection from a preset's name or author.

## Current application behavior

`applyPresetConfig` resets flat default keys, overlays the preset's own keys,
then runs normalizers. It preserves `DRAG_ENABLED`, `AUTO_SAVE_CHANGES` and an
existing `ENABLE_UPDATE_CHECKER` preference. The confirmation candidate uses those same preservation rules, while pure preset resolution used for matching remains independent of live preferences. This is not a generic rule that
all UI preferences survive preset changes: `LANGUAGE` can change.

Preset values are overlaid as supplied; this function is not an unknown-key
validation boundary. User-provided serialized configurations must use the
canonical parsing/import path rather than being treated as trusted preset data.

`applyPresetByName` resolves the existing Bread/BreadRollius naming compatibility,
updates the runtime preset name, calls `SaveAndSync` and refreshes language UI.
`ACTIVE_PRESET_NAME` has special Bread matching behavior; it is not a general
persistent record of whichever preset button was last clicked.

Community entries are ordered by displayed name, case-insensitively. Base
presets retain their separate first row. An entry without a supplied configuration
is a non-applying tile with an explanatory tooltip, not a substitute configuration.

Base, community and personal preset confirmations expose Preview preset. In a
gameplay HUD this hides settings and shows the temporary configuration with a
compact Apply/Back panel. Back and Escape return to the diff; closing settings,
HUD replacement or a conflicting canonical edit withdraw the preview. Without a
gameplay HUD the diff remains usable and explains the match/sandbox requirement.
Other visual editors cannot run concurrently. Drag the panel's heading to move it
within the screen; its position lasts only for the current preview session.

`ui/preset_preview.js` owns the session and uses `core/ql_customize_preview.js`'s
leased transport with an explicit preset kind, validated against the current
settings catalog. Ordinary Customize drafts retain their presentation whitelist.
Preview does not publish canonical settings or write preset/startup storage.
Apply waits for HUD configuration delivery and uses the existing preset callback;
this acknowledgment establishes configuration delivery, not native rendering.
Conditional HUD content still requires its native context, and separate native
UI script contexts do not acquire this temporary configuration.

## Previous settings backup

Before applying any preset or importing a settings code, `Q.ui.presets.capturePreviousSnapshot` saves a single-slot backup of the prior configuration in `qollock_previous_settings`. The Presets tab exposes **Restore previous** whenever that backup exists, presenting the same diff and live preview modal before applying it.

## Maintenance

1. Change values in `QOL_PRESETS`, not a second Markdown table of preset data.
2. If changing visible membership/name, update the entries in `ui/presets.js`.
   Display names and stored names are not always identical.
3. If a new key is needed, follow [ADDING_SETTINGS.md](ADDING_SETTINGS.md):
   maintainer-approved defaults, actual UI renderer, localization, consumers,
   normalization and compatible codec representation.
4. Check application over an already-customized config, preserved preferences,
   dependent settings, active-button matching and export/import round-trips.
5. Add an account binding only with explicit requirements and a real runtime
   consumer. Check that a late autoload cannot overwrite newer manual edits.

The preset roster changes in source; this document intentionally does not keep
a stale second roster or historical account IDs. For durable restore behavior,
see [storage bridge](core/storage_bridge.md); preset selection alone does not
prove disk-save success.
