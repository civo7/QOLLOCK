# HUD evidence and presentation

[ql_hud.js](../../panorama/scripts/core/ql_hud.js) owns shared class
projection and HUD queries. `refreshRootClasses` needs the complete effective
configuration, including preview and registry presentation state. Keep local
geometry, timers and created UI with the [feature](../features/README.md).

## Which state is observable?

- `isInHideout` recognizes `connectedToHideout` and `InHideout`. While in a
  match or replay, `false` is cached briefly (2 s) and invalidated immediately
  on `CitadelGameStateChanged` and `CitadelActiveHideoutConnectionChanged`
  (`engine:hideout_connection_changed`), with 1 s and 2 s settle rechecks
  scheduled by `ql_app.js`. While `true` (Hideout lobby and Practice Range) it
  reads live so Hideout → Match transitions update immediately, while
  `isGameplayHudShown` reads `InHideout` live for Practice Range visibility.
  Distinguish connection from gameplay visibility. A hidden branch may still
  require cleanup. `gameplay_hud` and Top Bar are siblings. Check
  `isGameplayHudShown` and `isHudVisibleForTopBarRuntime` separately.
- [Scoreboard](../../panorama/scripts/core/ql_hud_state.js) checks HUD
  ancestry, then the stationary Damage Report listener. Only without that
  listener does it try an anchor or `minimap_persp`. A toggle event requests
  a refresh. Read current state again.
- Ammo, hit markers and reload share `getGunData(hud)`. During a reload
  the radial clip is sampled at 20 Hz while `gun_data`, `reticle_status`,
  and `attack_delayed_progress_bar` stay cached while valid and refresh on
  `engine:game_state_changed`, HUD replacement, or an explicit `force` lookup.
- Use `getAbilitiesContainer(hud)` for the bottom bar, passive items, item
  mirror and signature flash. Read each native child directly under it.
- Use `getTopBar(hud)` for the native bar. Stable `HudCore` branches
  (`TopBar`, `gameplay_hud`, `AbilitiesContainer`, `minimap_persp`) are
  retained while valid and invalidated on `engine:game_state_changed` or
  HUD replacement instead of re-walking parent chains on a timer.
  `findLowerLeft(core)` and `findGold(core)` share direct reads for one HUD dispatch.
- Reuse `getTopBarRosters(hud)` across all top-bar consumers (`ql_showrank`,
  `ql_unsecured_souls_timer`, `ql_urn_tracker`, `ql_hero_probe`,
  `ql_recent_purchases`). Team containers are cached while valid; player
  slot membership is refreshed at most once per second (or immediately on
  `engine:game_state_changed` / `force`). Read native `SoulsValue` with
  `readTopBarSouls(row)`. Nicknames and ultimates use
  `createTopBarPlayerFeature` to attach owned panels on a roster change
  and retire them when their player leaves.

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
