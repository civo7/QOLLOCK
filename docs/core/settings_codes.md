# Settings exchange codes

The Escape Menu loads [ql_settings_code.js](../../panorama/scripts/ql_settings_code.js)
after the shared JSON codec and legacy reader. `QOL.persistence.serializeSettingsCode`
delegates to `QOL_CODEC.SerializeSettingsCode` for the Config tab. The HUD
consumes [published JSON](storage_bridge.md), not clipboard tokens.

Export uses `[QOL-<release-with-dashes>]:<Base64Url>`. Inspect the decoded payload
to identify the format. Keep older `-C`, historical binary and JSON import paths.
Never rewrite the legacy compact tables. Use `scripts/legacy_compact_encoder.js`
only for development.

## Permanent dictionary

Each array position in the module is a permanent ID for a `[key, reference]`
pair. Entries are frozen, append-only wire data. Never remove, reorder, reuse or
change a published pair. A retired setting keeps its slot. Current settings
metadata, ranges and defaults remain owned by their existing modules.

An omitted record inside the sender's prefix means its immutable reference
value. Newer fields outside that prefix follow current default-based import
policy. The parser filters retired fields after decoding. Append new persisted
keys without disturbing previous prefix signatures. The writer rejects
unregistered keys. Reject unknown prefixes before applying any values.

The Shop customization and Better Builds branches extended the same prefix.
The binary writer preserves the Shop and team-rank IDs and appends Better
Builds. The reader also recognizes the earlier Better Builds prefix signatures,
which map the overlapping IDs to their original settings. Earlier builds may
require an update to read codes exported with the current dictionary.

## Binary layout

After ASCII `Q` and format byte `1`, read the fields in this order.

1. Dictionary count as unsigned varint.
2. Dictionary-prefix CRC32, little endian. Input is each pair's JSON plus LF,
   concatenated in ID order (the shipped reference table uses ASCII).
3. Changed-field count as unsigned varint.
4. Records in increasing ID order using varint `4 * (id - previousId - 1) + tag`,
   with initial `previousId = -1`, followed by the tagged value.
5. CRC32 of all preceding payload bytes, little endian.

Tag `0` flips a numeric zero/one reference. Tag `1` carries a ZigZag-varint
integer delta, `2` the exact JavaScript decimal number string and `3` text.
Integer deltas are used only when operands, delta and ZigZag representation are
safe integers. Number strings must be canonical and finite. Text is a varint
code-unit count followed by varint UTF-16 code units, preserving Unicode and
unpaired surrogates without browser APIs. CRC32 detects accidental corruption.
It does not authenticate configurations.

Readers bound payload size, reject non-minimal/overflowing/truncated varints,
out-of-range IDs, invalid types, redundant assignments and trailing data. New
tokens also require a complete, canonical Base64Url body. Unknown format or
dictionary reports that an update is needed. Other failures report invalid
input. Parsing failures leave live settings intact.

Settings codes preserve values accepted by the current shared settings contract.
They do not bypass normalization or grant additional numeric precision. The
release/schema tag is retained for display, but new-code compatibility is owned
by the dictionary and format, not release numbers. Normalization and application
use current settings metadata. The import preview and local preferences
(`DRAG_ENABLED`, `AUTO_SAVE_CHANGES`, `ENABLE_UPDATE_CHECKER`) keep their existing
behavior.

Test malformed/truncated data, older prefixes, sparse presets, tagged colors,
fractions and text through the menu importer. Confirm preview and apply agree
and that a failed import leaves live settings intact. Verify copy/paste after
the maintainer repacks.
