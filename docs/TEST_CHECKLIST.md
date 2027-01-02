# Client acceptance

Run [offline checks](TESTING.md). The maintainer repacks and tests that exact
revision. Keep an untouched recovery export. For each case record pass, fail
or untested, commit/build, mode, resolution, density, language and expected vs
observed behavior. Keep the failing export, video or Debugger tree.

## Settings and persistence

- **U1 Sharing.** Export a distinctive full snapshot, clear the field, paste
  the complete code, inspect the diff and confirm. Save and restart. Repeat
  with a genuine legacy binary code. Record any manual recovery from old
  build storage. Malformed, wrong-shape and truncated input must fail visibly
  without partial application. Never corrupt the sole storage copy.
- **U2 Travel.** Try X 3500 and Y 2500 on Healthbar and another surface.
  Reopen at different resolutions and densities. Offscreen coordinates must
  survive. Recover by typing or Reset. Check Undo/Redo and Cancel back offscreen.
- **U3 Parent units.** Move and resize Basic and Advanced cooldowns at multiple
  densities with snapping on/off and percentages beyond former slider travel.
  Compare frame, fields and HUD. Repeat for Current/Max Ammo on standard and
  Tokamak layouts. Watch sibling flow when firing changes digit count.
- **U4 Visibility.** Compare all four normal/TAB hide combinations on native
  and custom surfaces, both cooldown modes, Base/Alt/TAB map and both purchase
  feeds. Clear to native conditions. Repeat across respawn, replacement and
  disable/re-enable with TAB held. Check custom opacity independently.
- **U5 Stats.** Import dormant nonzero coordinates with placement disabled.
  Hide alone must leave both owners in place and preserve Active Stats data.
  Check compact opacity, history, Cancel, save/import and restart. Explicit
  movement can enable placement.
- **U6 Precision.** Round-trip 73% opacity and 123% scale. Compare 100% to
  native healthbars, shop, bars and ammo. Try scale extremes, keyboard glyph
  shrinkage, fixed-icon vs whole-map zoom and odd cooldown reference sizes.
- **U7 Input.** Try a lone sign, malformed number, unfinished HEX and invalid
  range on Enter, blur and Save. Preserve accepted values. Navigate, reset,
  correct, wheel and refresh. Without measurement allow exact editing only.
  Reacquire fresh geometry on return.
- **U8 Durability.** Save combined edits, exit fully, restart, respawn and
  re-enter a match. Compare flags, coordinates, animations, independent labels,
  world-target size and opacity. Check that world targets lack screen offsets.

Edit during startup restore. Late replies must preserve newer intent. Test
unavailable storage, visible failure and retry. Explicit Load should apply
a known save and preserve current edits when the slot is missing.

## High-risk interactions

- With DL4D off, save Buff Delay 15 and Minimap Reminder 60. Restart. Expect
  bridge dispatch around 04:45 and 09:45, or 05:00 and 10:00 at zero delay.
  Verify 60-second minimap spacing. Record dispatch separately from speech.
  Restore independent DL4D cues.
- Compare scoped and full [Customize](ui/customize.md), including hidden
  elements. Try fast/slow grabs of Stamina and ammo, padded overlaps, all
  corners and a stationary grab near magnets. Expect one Undo per change.
  Grab again immediately after Reset/Undo. Escape mid-drag must leave no
  proxy, blocker or sample. Check every healthbar in sandbox and hideout,
  including temporary Minecraft hearts and lease expiry.
- Move and reopen the palette, switch colors, hide panels and drag hue and
  saturation to their limits. Check scroll isolation, HEX, presets and footer
  access in short English/Russian windows.
- At 16:9, 16:10 and 21:9 move one axis, resize and reset from default and
  custom placement. Compare siblings within each ratio — shop/stats/history,
  Souls/Items/Quick Buy/stats, abilities/actives/AP, reticle/ammo/reload,
  map timer plates including On Bridge, central and per-card purchases.
  Inspect unexpected movement and [clipping](KNOWN_GOTCHAS.md) in Debugger.
- Exercise Dev → HUD settings walkthrough (`ui/visual_check.js`), shop/menu transitions, cooldown
  filters, rapid retriggers, completion flashes, urn, buffs and Rejuvenator.
  Watch several minutes for errors and hitches. Use [frame evidence](PROFILING.md)
  for performance claims. Restore the recovery export.
