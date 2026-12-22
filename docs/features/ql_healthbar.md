# Health, warnings and combat

[Dispatcher](../../panorama/scripts/manifests/ql_healthbar/manifest.js) ·
[Variants](../../panorama/scripts/manifests/ql_healthbar/variants/) ·
[Container](../../panorama/layout/hud_health_container.xml)

Switching `HEALTHBAR_TYPE` must release the outgoing variant's UI, schedules,
styles and history. Mode zero restores the native layout. Shared scale,
position, accent and opacity have independent defaults. The HUD projects
variant classes. The game supplies the inner native bar.

## Geometry and color

- The layout root merges into the native health container. Size
  `QOLHealthbarGeometry` in logical units from measured outer dimensions
  divided by cumulative UI scale. Scale bars, numbers and hearts together.
  Apply group opacity on that canvas to avoid cropping enlarged content.
  Keep native rotation, aspect rules and state hiding outside it.
- Rebind frame and number backer separately. Check `HealthBarContent`,
  `hud_health_bars > .health_bar_line > .health_bar_border` and
  `HealthRegenAndTotal > .healthContainer`. Generated hearts cannot supply
  native HP. Verify fill `health_bar_Left` including case.
- [Warnings](../../panorama/scripts/manifests/ql_color_warnings/manifest.js)
  own the self label and fill. Budhud reads the warning color for its own
  percentage. Preserve the fill background used for wash multiplication.
  Top-bar health comes from the vertical clip on `HealthBar_Fill`, with
  style attribute fallback. Release tint on unreadable clips or ambiguous team.
- [Combat](../../panorama/scripts/manifests/ql_combat_indicator/manifest.js)
  projects HUD classes from combat signals and a deferred recovery check.
  Do not couple the warning pulse to that timer.

## Variant checks

**FG.** The portrait uses [hero evidence](../core/hud.md) from reveal,
crosshair and top-bar badge, not the level portrait. Respect spectator target
precedence and hide unknown identities. Verify hero switches, replaced frames,
hideout testing and alignment of damage, heals, shields and armor inside the
rotated opening. FG and Klutz suppress native divisions.

**Minecraft.** The controller mounts `MinecraftHeartsRoot` lazily from
`QolMinecraftHeartsRoot`. Avoid creating heart trees for other modes.
Keep generated rows separate from native children. Cancel pending blink,
jiggle and healing work on replacement or disable. Distinguish the hideout
room from playable hero testing. A Customize sample must leave real HP intact.

- Read deferred damage, healing and active Rat King armor from the relevant
  `ProgressBarWithMiddle` and its `.ProgressBarMiddle`. Compare measured
  child/parent height or percentage before layout. Guessed suffix IDs are unsafe.
- Keep XP under the current gold/AP owner's `PlayerLevelContainer`.
  Use live center and aura modifiers for poison, excluding historical entries.
  Food prefers native Dash charges and accepts either radial direction.
- Test missing bindings, barriers, off/on and still-live source replacement.
  Start with [barrier](../../tests/clean/minecraft_barrier.test.js),
  [portrait](../../tests/clean/fg_portrait_owner.test.js) and
  [accent](../../tests/clean/healthbar_accent_owner.test.js) cases.
