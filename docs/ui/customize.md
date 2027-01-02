# HUD editor

[Presentation catalog](../../panorama/scripts/ql_customize_data.js) and
[extensions](../../panorama/scripts/customize/) declare fields, owners,
units, availability and frame targets. [Editor modules](../../panorama/scripts/ui/customize/)
measure and edit. Feature manifests under `panorama/scripts/manifests/` render the real HUD.
Use [the client checklist](../TEST_CHECKLIST.md) for acceptance.

## Entry and scope

- `tab.js` opens the full catalog or a [section action](controls.md).
  `session.js` limits selection and writes to allowed elements and keys.
  Shop includes all `requiresShop` entries. Ammo and Player Stats include
  children. Shared colors remain shared. Locks and selection last one session.
- Use visibility metadata including inversion. A retained template can
  measure positive while disabled. Keep disabled entries accessible through
  All elements. Settings-only children must not intercept canvas input.
- Without a real HUD, allow exact input, colors, reset and history. Skip
  preview and measurement-dependent actions. A generic storage root cannot
  stand in for the HUD. Exclude concurrent walkthrough and preset sessions.
- `editor.js` observes `gShopOpen`. Toggle `citadel_open_hero_sheet` once
  when needed. Balance a queued open on exit, preserve an already open shop
  and respect a native close. Keep shop and compact layouts separate (see [KNOWN_GOTCHAS.md](../KNOWN_GOTCHAS.md)).

## Draft and delivery

1. Flush earlier edits. Capture config fingerprint, change stamp, window and
   HUD identity. A replacement or competing edit invalidates the session.
   Normalize the entire patch before editing. Keep differences from baseline.
2. [Preview](../../panorama/scripts/core/ql_customize_preview.js) writes a
   token, stamp, patch and optional selection/gesture to `QOL_CUSTOMIZE_DRAFT`.
   Renew the 2.5 s lease. HUD consumption requires `QOLCustomizeActive`,
   a current stamp and already normalized values. Only
   preset preview (`ui/preset_preview.js`) uses the wider settings catalog.
3. Project a complete effective config into feature hooks and global classes.
   Acknowledge **both token and payload** after delivery and reconciliation.
   Rejection restores the prior layer and requests retry. Withdrawal restores
   the complete canonical config, including omitted defaults. Never persist
   the preview or replace the canonical snapshot with it.
4. `QOLCustomizeLiveHud` and owned samples expire with the lease. Selected
   purchases, cooldowns, ranks, reload, stats and healthbars can use example
   content without injecting gameplay events. Preserve live history, expiry
   and native visibility. Retire samples on selection change, disable and
   replacement. Clear only the matching token.
5. Cancel discards the draft. Apply calls `MarkConfigDirty` and
   `FlushPendingSave`, then [saves to CEF](../core/storage_bridge.md).
   A failed save leaves edits applied. Offer Retry or Close. A successful
   response still needs a restart check.

## Input and history

- `inspector.js` uses declared conversion, precision and domain. Never infer
  units from captions. Incomplete text cannot change the accepted preview.
  Save rejects it. Navigation and history accept valid peers and revert
  rejected text. Cancel delayed input on selection, reset or exit.
- Keep one Undo per gesture, group rapid color updates and clear Redo on
  a new branch. Reset clears unfinished text even on a no-op. Restore only
  eligible presentation fields and scoped children. Preserve toggles,
  inactive fields and `reset: false` content modes.
- `chrome.js` positions floating panels. The native `CitadelColorPicker`
  has a separate palette window. Opening or seeding it must not edit color.
  Keep picker position across fields, preserve inspector scroll and leave
  history and Save reachable. HEX wheel input must not edit color.
- Stamina Rotation displays additional rotation. Zero preserves the native
  transform. Convert through the legacy 45 sentinel without rewriting it
  on display. Compose custom rotation with the native transform.

## Geometry and restoration

- `geometry.js` measures visible content in canvas units. Separate actual
  bounds from padded input. Trim overlap while keeping a move target and
  put selected corners above neighboring frames. Use window cursor deltas
  or a placed drag proxy. Keep capture stable across transient layout loss.
- Snap only supported axes to viewport and neighbor edges/centers after
  movement. Convert once to parent units with density, origin and direction.
  Slider travel depends on measurements. Exact coordinates can remain off
  screen. Recover by typing or Reset. Never clamp stored values on selection.
- Resize from declared fields. Distinguish relative scales, pixel sizes and
  the fractional cooldown reference size (`manifests/ql_item_mirror/`).
  Wait for acknowledged, stable native geometry after reset or history.
  Correct the opposite corner once inside the same history entry only while
  the original draft and gesture generation still match.
- Current and Max Ammo flow right. Account for Current width when measuring
  Max. Use balanced margins and acknowledge font size by height because
  digits change width. `AMMO_PANEL_SCALE` aliases Current. Keep magazine
  geometry separate. Ammo and Reload share `qol_free_reticle_placement`.
  Release overflow only when neither needs it. Preserve native radial clips.
- Restore Souls and Healthbar coordinates before releasing position. Preserve
  a remaining customized AP or stamina axis. Check [clipping](../KNOWN_GOTCHAS.md)
  in the client.

## Visibility

Use [scoreboard state](../../panorama/scripts/core/ql_hud_state.js) and existing
update hooks. Normal/TAB suppression combines with native conditions and
additional opacity. Release restores conditional visibility. Check drawn
content, especially stamina pips, even when computed visibility looks correct.

Map states share suppression on the square viewport. Both cooldown modes
share flags. Ammo digits inherit the group. Stats suppresses via the outer
wrapper to retain data for mirrors. Compact opacity and Stats List geometry
remain local. Move both coexisting stats owners together. Only explicit
position edits activate dormant `ENABLE_STATS_POSITION`. Never invent screen
offsets for world targets or damage numbers.
