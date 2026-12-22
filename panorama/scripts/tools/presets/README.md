# Historical preset utilities

`decode_presets.js` decodes its embedded legacy tokens with a historical hero
map and writes `decoded_presets.json`. Inspect individual errors even if a file
was produced. It cannot validate current [clipboard codes](../../../../docs/core/settings_codes.md).

**Do not run `apply_presets.js` against the current catalog.** It edits
`ql_shared_presets.js` in place. [Built-in presets](../../../../docs/PRESET_BINDINGS.md)
now live in `ql_presets_catalog.js`. Review changes there through the production
preset and import paths.
