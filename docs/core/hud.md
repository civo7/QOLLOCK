# `panorama/scripts/core/ql_hud.js`

## Purpose
Provides Deadlock-specific HUD element discovery, match mode detection (Hideout, Sandbox, Street Brawl), and root CSS class synchronization.

## Dependencies
- `panorama/scripts/core/ql_namespace.js` (`QOL.core.hud`)
- `panorama/scripts/core/ql_panel_helpers.js` (`QOL.core.panel`)
- `panorama/scripts/core/ql_hud_state.js` (`QOL.hudState`, shared scoreboard observation)

## Interface (`QOL.core.hud`)
- `findHud(preferredRoot)`: Resolves and returns the main `#Hud` panel (delegates to `QOL.core.panel.findHud`).
- `isInHideout(root)`: Checks if player is in sandbox/testing/hideout mode (`connectedToHideout` / `InHideout` classes).
- `isGameplayHudShown(root)`: Reports native combat-HUD presentation evidence; requires a real Hud, joined-team state and a visible native `gameplay_hud` ancestry.
- `findShownGameplayHud(root)`: Returns the same gate's resolved `gameplay_hud` panel, or null when presentation is unavailable. Consumers that render there can reuse the checked panel in the same update.
- `isStreetBrawl(root)`: Checks current HUD/ancestor mode classes and the native HudCore gameplay/TopBar evidence. The round counter stays scoped to TopBar; missing or replaced owners never trigger whole-HUD discovery.
- `isClassActive(className)`: Checks the HUD root, native `gameplay_hud` and abilities container for a class token.
- `applyRootClasses(root, config, timestamp, hideoutConnected)`: Synchronizes feature CSS classes onto the root container based on the complete active configuration and live HUD evidence.
- `refreshRootClasses(root)`: Projects the complete current flat config from ConfigAdapter. Feature hooks use this entry point; passing a local settings slice to `applyRootClasses` would reset unrelated classes.

The core projector owns shared root class decisions. Basic cooldown classes and
native item layout belong solely to the passive-cooldown manifest; damage-report
offsets belong solely to the damage-report manifest. These native owners release
their code properties independently of shared root-class projection.

Core class/signature records remain private. Living root/abilities replacements
release the previous owner's QOLLOCK classes and receive the accepted config;
retirement and partial root/ability-class writes retry, including rejected returns and mismatched native readback. Only accepted class writes enter a completed signature; successful members of a partial pass avoid redundant writes. Mode observations bind the
current supplied HUD instead of inheriting an older live context's cache.

Core reads `gInCombat` from the HUD listener, its owner and the native game
announcements, plus the shop's `inCombat` class. The current shop alert and older
root signals remain compatibility sources.
`ql_combat_indicator` owns the current HUD's indicator classes and recovery
history. The native health styles select descendant regen elements from that
state. The former text readout is retired; historical settings slots remain
readable and export their defaults without recreating a runtime owner. Reload-circle exception evidence
also follows the current native progress source. The former unconsumed legacy
cooldown attribute writer is removed; working root CSS settings remain.

Urn/networth difference content belongs to `ql_urn_tracker`; core only projects
its CSS gate. The manifest owns source reconciliation and its created readout;
there are no core mutation exports or shared `State` caches for that overlay.
Native team scores take precedence when both exist; otherwise the retained
per-player string gold bindings supply totals. Hideout/disable retire created UI,
without mutating native score labels. This is separate from the rift timer.

Target/hint geometry belongs solely to `ql_target_shapes`. Core projects its CSS
gates but does not mutate that instance's discovery/signature caches. The target
owner derives settings in hooks and reconciles moved/replaced native children.
Its discovery poll stops when both shape and hint settings produce no overrides,
and restarts from the settings hook. Native target/hint code-style ownership has
not been replaced by stylesheet projection.

Native chat visibility/geometry belongs to the independent `ql_chat_geometry`
manifest. Core does not apply/reset chat transforms; image and translation
owners share only the read-only native label selector in `ql_chat_messages.js`.

Core also owns native quickbuy mode/count projection and the self-warning bridge
attribute. Their scoped resolvers follow current verified hosts; a living retired
host releases QOLLOCK classes/attributes without changing native content or
animation. A new host receives the complete accepted configuration even when its
values equal the previous generation. Failed writes/retirement remain retryable,
and the root quickbuy count is published before a conditional native queue exists.
These presentation/retirement records are private to the core owner.

Complete-config CSS projection also observes transient registry presentation
availability. Explicit disable, failed enable and auto-disable release the
affected central presentation rules to native/CSS policy while retaining the
accepted config. A successful enable restores those rules before/after the new
owner hook. The release map belongs to core; features do not fight the projector
with a second writer or reset persistent values to make cleanup work. Damage-number retirement releases all centrally projected clean/fountain/small/trooper/cumulative gates along with that owner's inline styles.

Use `QOL.core.hud.isInHideout(root)` for the shared two-class predicate.
Compass, cursor, zipboost, urn timer, Rejuvenator, minimap timers, legacy passive
audio, item mirror, stats position and recent purchases call this
helper directly or through a local function reference. HUD discovery is cached;
the helper reads current classes on each call rather than caching mode state.
Do not duplicate the predicate through two `isClassActive` calls or legacy
fallbacks. Feature-specific intro/visibility rules remain separate, and the
unsecured-souls timer intentionally has no hideout suppression.

The former always-true custom-context predicate and gameplay-root fallback are
removed. Content owners resolve their verified native parents and wait when
those parents are absent; a menu/loading root is not a gameplay anchor. Zip
boost and unsecured readouts own their complete
created trees through the panel helper, including moved children and rapid
disable/re-enable generations. New HUDs reset their private observation history.

## Combat HUD visibility

`isGameplayHudShown(root)` is separate from the hideout connection predicate and
top-bar visibility policy. `InHideout` is the native area gate for the first
hideout room; `connectedToHideout` alone also applies in the combat room and
must not suppress combat UI. The helper follows native `hud.css` gates for
unjoined, Escape-menu, takeover, post-game and shop presentation, and rejects
explicitly hidden/transparent native panels or ancestors. Unset inline opacity
does not establish transparency. This is observed presentation state, not
computed CSS visibility or local-player identity.

The helper reads current ancestor state and resolves the gameplay panel each
time. Crosshair stats reuses that verified panel for placement and selects
Active Player Stats under its current HudCore. Its scoped `InHideout` row CSS
also suppresses presentation between ticks.

## Engine Reality Note
- Many in-game panels are created dynamically at runtime by C++ code. The HUD root undergoes structural changes during match phase transitions (draft, spawn, hideout, game active). Always use `findHud()` or cache panel references with `isPanelAlive()` validation.
## Top-bar visibility contract

`isHudVisibleForTopBarRuntime(root, topBar)` checks the actual ancestors of
TopBar, excluding TopBar's own configurable opacity. In the native HUD XML,
`gameplay_hud` and `TopBar` are siblings; hiding the former must not suppress
geometry updates to the latter. Empty/null inline opacity means unknown, not
zero. Explicitly hidden or transparent ancestors remain suppression evidence.

Normal Escape-menu, hideout and takeover suppression remains in force. The
manual walkthrough's `QOLVisualCheckActive` class relaxes only the Escape-menu
gate, matching its scoped HudCore presentation rule. Panel visibility uses the
core panel helper directly rather than a mutable legacy alias.

## Scoreboard and life evidence

`isScoreboardOpen(root, anchor)` delegates to shared `QOL.hudState`, loaded in
both HUD and settings contexts. It first checks `gScoreboardOpen` on HUD ancestors,
then the stationary native `DamageReportGlobalClassListener`. Only when that
listener is absent does it fall back to a supplied live anchor or the native
`minimap_persp` GlobalClassListener. The stationary listener takes precedence
because Draw Over UI can reparent the minimap. Toggle events prompt a refresh;
they do not provide visibility state.

`readHudLifeState(root)` requires a real Hud/CitadelHud and exactly one of `alive`
or `dead`. It returns `unknown` for missing/ambiguous classes, `spec_mode`,
`replay_playback`, `deathReplayActive`, `InHideout`, or `connectedToHideout`.
This is deliberately HUD evidence, not an entity API or local-player guarantee.
The death arcade's respawn-timer policy has not been replaced with this helper.
Use the [HUD recorder](../ui/hud_state_recording.md) to collect client evidence.
