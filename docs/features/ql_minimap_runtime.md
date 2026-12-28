# Minimap, heading and objectives

[Geometry](../../panorama/scripts/manifests/ql_minimap_runtime/geometry.js) ·
[Runtime](../../panorama/scripts/manifests/ql_minimap_runtime/manifest.js) ·
[Loot](../../panorama/scripts/manifests/ql_minimap_loot/manifest.js)

Follow `gameplay_hud > .clamp_width > minimap_persp > minimap_container >
HudMinimapContainer > hud_minimap`. Distinguish the viewport from the
renderer. Keep `minimap_persp` in its native hierarchy. Reparenting can
break inherited district/building variables and produce `INVALID`.

## Geometry and decoration

- Re-read detail and [scoreboard state](../core/hud.md) after notifications.
  Alt takes precedence over Tab. Their centered one-sided margins move
  content by half the margin delta. Base uses edge units.
- Fixed Icon Size changes viewport and relative renderer dimensions.
  Whole-map scaling also scales icon content. Keep independent group alpha,
  native surface/underground visibility and sibling effects intact.
- Within `MinimapBackgroundTest` separate canvas tint from minimalist
  background images. Current native XML has three background images and a
  canvas. A missing legacy `map_render` is normal. Rebind on parent, count
  or view changes and periodically check for same-size replacements while
  polling. Release old styles even when the previous image is still alive.
  Scope range CSS to the renderer so late doorway and
  ability snippets inherit it. Check replacement, default size and recasts.
- Static references follow map transforms. Tunnels stay on the viewport
  with a rectangular clip excluding credit bands. Loot requires Midtown.
  District names use game localization. These images do not track live spawns.
- Edit `scripts/ql_minimap_crate_data.js` or `panorama/scripts/ql_minimap_loot_data.js`,
  then regenerate with `node scripts/generate_minimap_reference_images.js`.
  Size selects prepared images. The static roots request both a composition
  layer and caching. Cache policy alone cannot establish that the engine
  creates or reuses a layer.

## Heading and timers

[Compass](../../panorama/scripts/manifests/ql_compass/manifest.js) looks for
the active cone before a local-player fallback among renderer children.
Speed still needs player positions without a heading display. Invalidate
motion history on a new subject. Static flip adds a half turn without
replacing native team orientation. Retain the settled flip-only idle path.

[Minimap timers](../../panorama/scripts/manifests/ql_minimap_timers/manifest.js)
consume `ql_compass:minimap_rotation_changed` from the current renderer.
Rotate bridge positions and keep labels upright. Resolve native bridge markers
as immediate children. Hide only a known side with a typed active buff.
Unmeasured or ambiguous markers cannot suppress a countdown.

[Rejuv](../../panorama/scripts/manifests/ql_rejuv_hud/manifest.js) publishes
`QOL.state.rejuvState` (running, spawnWaiting, counter). Keep the producer
active for the map even with top-bar readouts off. Read `RejuvCount_1` through
`RejuvCount_4` on the two team panels. Sync the boss deadline to
`RejuvenatorTimer > MidbossTimerLabel` during `midboss_cooldown` only.
During a buff that label can freeze. Keep counting from the last deadline
until the native cooldown returns. A temporarily missing
renderer or charge source differs from an explicit clear. Reset on a new
match, hideout, Street Brawl or disable. Timer chat checks the actual channel
class, allowing Party in Hero Testing. An expired countdown alone cannot
confirm a boss spawn.

[Urn timer](../../panorama/scripts/manifests/ql_urn_timer/manifest.js)
combines match time and capture-point classes independently. Preserve a
warning deadline through missing readout panels, reset on HUD replacement
and mount under `TopBar > .TeamNetworth`. `ql_urn_tracker` owns the
net-worth difference separately.
