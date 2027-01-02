# HUD editor (Customize)

Catalog in [ql_customize_data.js](../../panorama/scripts/ql_customize_data.js) + [customize/](../../panorama/scripts/customize/); editor in [ui/customize/](../../panorama/scripts/ui/customize/). Acceptance: [TEST_CHECKLIST.md](../TEST_CHECKLIST.md).

## Cross-context draft & lease protocol

1. Flush earlier edits, snapshot config fingerprint, change stamp, window, and HUD identity—replacement or competing edits invalidate the session.
2. [Preview](../../panorama/scripts/core/ql_customize_preview.js) writes `{ token, stamp, patch, selection/gesture }` to `QOL_CUSTOMIZE_DRAFT` with a **2.5 s lease**. HUD consumption requires `QOLCustomizeActive`, current stamp, and already-normalized values. Only `ui/preset_preview.js` uses the wider settings catalog.
3. HUD projects effective config into hooks/global classes and acknowledges **both token and payload**. Rejection restores the prior layer and retries; withdrawal restores canonical config including omitted defaults. Never persist a preview.
4. Cancel discards the draft. Apply calls `MarkConfigDirty` + `FlushPendingSave`, then saves to [CEF storage](../core/storage_bridge.md). A failed CEF save leaves edits active in HUD—offer Retry/Close.

## Non-obvious geometry, input & visibility invariants

- **Availability & headless fallback:** a retained template can measure positive while disabled. Without a live HUD (a generic storage root cannot stand in), allow exact input, colors, reset, and history only. Exclude concurrent walkthrough and preset sessions.
- **Shop open balance:** `editor.js` toggles `citadel_open_hero_sheet` once when needed, balances a queued open on exit, preserves an already-open shop, and respects native close. Keep shop and compact layouts separate ([KNOWN_GOTCHAS.md](../KNOWN_GOTCHAS.md)).
- **`CitadelColorPicker`:** has a separate native palette window—opening, seeding, or HEX wheel input must **not** edit the color.
- **Stamina Rotation legacy sentinel:** displays additional rotation (`0` preserves native transform) and converts through the legacy `45` sentinel without rewriting it on display.
- **Coords & Undo:** exact coordinates may live off-screen—never clamp on selection; recover via typing or Reset. One Undo per gesture; group rapid color drags; clear Redo on a new branch.
- **Ammo & Reload coupling:** Current and Max Ammo flow right (account for Current width when measuring Max); acknowledge Ammo font size by height because digits change width; `AMMO_PANEL_SCALE` aliases Current. Ammo and Reload share `qol_free_reticle_placement`—release overflow only when neither needs it. Preserve native radial clips and check [ammo clipping](../KNOWN_GOTCHAS.md).
- **Visibility & Stats:** check **drawn content** (especially stamina pips), even when computed visibility looks right. Stats suppresses via its outer wrapper so mirrors retain data; only explicit position edits activate dormant `ENABLE_STATS_POSITION`. Never invent screen offsets for world targets or damage numbers.
