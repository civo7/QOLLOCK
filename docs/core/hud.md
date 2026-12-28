# HUD evidence and presentation

[ql_hud.js](../../panorama/scripts/core/ql_hud.js) owns shared class
projection and HUD queries. `refreshRootClasses` needs the complete effective
configuration, including preview and registry presentation state. Keep local
geometry, timers and created UI with the [feature](../features/README.md).

## Which state is observable?

- `isInHideout` recognizes `connectedToHideout` and `InHideout`.
  Distinguish connection from gameplay visibility. A hidden branch may
  still require cleanup. `gameplay_hud` and Top Bar are siblings.
  Check `isGameplayHudShown` and `isHudVisibleForTopBarRuntime` separately.
- [Scoreboard](../../panorama/scripts/core/ql_hud_state.js) checks HUD
  ancestry, then the stationary Damage Report listener. Only without that
  listener does it try an anchor or `minimap_persp`. A toggle event requests
  a refresh. Read current state again.
- `readHudLifeState` requires a HUD and exactly one of `alive` or `dead`.
  Spectating, replay, hideout and ambiguous evidence yield `unknown`.
  This cannot identify the local entity or replace respawn timer logic.
- Ammo, hit markers and reload share `getGunData(hud)`. During a reload
  the radial and reticle are selected directly at 20 Hz. Recheck the gun
  path at 500 ms intervals, on game-state and settings events, on HUD
  replacement or when the gun becomes invalid.
- Use `getAbilitiesContainer(hud)` for the bottom bar, passive items, item
  mirror and signature flash. Read each native child directly under it.
- Use `getTopBar(hud)` for the native bar. Clock discovery and explicit
  refreshes replace the shared binding and expire stale roster membership.
  A clockless HUD uses the same bounded refresh as other HudCore children.
  `findLowerLeft(core)` and `findGold(core)` share direct reads for one HUD dispatch.
- Reuse `getTopBarRosters` for team structure. A stable roster alone does
  not establish current account, hero or net worth. Check participant
  identity before applying delayed or cached data. For current membership
  use `getLiveTopBarRosters`. Read native `SoulsValue` with `readTopBarSouls(row)`.
  The unsecured timer and the urn's team-score fallback share this path.
  Nicknames and ultimates use `createTopBarPlayerFeature` to attach owned
  panels on a roster change and retire them when their player leaves.

## Time and hero identity

[ql_time.js](../../panorama/scripts/core/ql_time.js) resolves the native
clock. Use `readObservedGameTimeSample` to distinguish missing evidence
from zero. `readObservedGameTime` falls back to zero. `subscribeGameSecond`
shares sampling and returns an unsubscribe function. Release it on disable.
Account for pauses, clock resets and owner changes instead of advancing match
time from elapsed wall time alone.

[ql_hero_probe.js](../../panorama/scripts/core/ql_hero_probe.js) provides
`createReader()` with pregame, crosshair and top-bar sources. The reveal
requires `ShowingHero`. Crosshair detection checks hero aliases on the
current host and relevant dash children, including nested native dashes.
Conflicting markers yield an empty result. Reset on a new subject. The
top-bar reader belongs to the instance. Use the [FG rules](../features/ql_healthbar.md)
for source precedence.
