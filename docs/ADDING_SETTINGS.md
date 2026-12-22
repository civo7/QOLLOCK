# Adding or changing a setting

Trace one adjacent control through both [runtime contexts](../ARCHITECTURE.md).
A visible row, a persisted field and a manifest subscription are independent.

1. Agree the persistent default, units, range, precision, dependencies and
   preset behavior with the maintainer. Obtain separate approval for schema,
   wire format, version or update marker changes.
2. In [ql_shared_presets.js](../panorama/scripts/ql_shared_presets.js), update
   `QOL_DEFAULT_CONFIG` and the current `QOL_SETTINGS_FIELDS` metadata.
   Check generated entries as well as literals. [QOL.settings](../panorama/scripts/ql_settings_contract.js)
   owns normalization and display conversion. Distinguish modes from toggles,
   stored units from displayed units and slider travel from legal typed values.
3. Subscribe each consuming [manifest](MANIFEST_STYLE.md) to its keys.
   Reuse persistent metadata. Local-only fields need their own metadata.
   Verify custom activation and every subscriber in the [flat store](core/config_store.md).
4. Edit the registered renderer, often `ui/gameplay_tabs.js`. Check
   [controls](ui/controls.md), search, reset scope, dependencies, changed state,
   preview, tooltip and [localized text](LOCALIZATION.md). For canvas edits
   also check the [presentation catalog](ui/customize.md).
5. Follow the [live publication and save paths](core/storage_bridge.md).
   Derive runtime state from the settings hook. Test the previous value,
   boundaries, invalid input, off/on and changes during pending restore.
6. Review [clipboard compatibility](core/settings_codes.md) before shipping.
   The current writer needs a permanent dictionary entry for a new persisted
   key. Never edit frozen compact tables to fit a current setting. Check
   [presets](PRESET_BINDINGS.md), import preview, apply and re-export including
   older inputs and retained local preferences.

Exercise the actual UI and production parser, run [offline checks](TESTING.md)
and list any [client checks](TEST_CHECKLIST.md) still needed.
