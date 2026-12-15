# `panorama/scripts/core/ql_app.js`

## Purpose
Top-level application boot coordinator and native engine event bridge. Orchestrates the initial discovery of the Deadlock HUD, deserializes saved configuration from panel attributes, triggers `FeatureRegistry.boot()`, synchronizes settings between the HUD and Escape Menu isolates via panel attributes and a native event, and hooks native C++ engine events.

## Dependencies
- All core subsystems (`ql_namespace.js`, `ql_logger.js`, `ql_event_bus.js`, `ql_scheduler.js`, `ql_panel_helpers.js`, `ql_config_store.js`, `ql_config_adapter.js`, `ql_feature_registry.js`)
- Loaded last in `hud.xml` `<scripts>` block.

## Interface (`QOL.core.App` / `QOL.core.app`)
- `boot()`: Main entry point. Resolves HUD panel, restores configuration from `Deadlock_Mod_Settings_v1` attribute, boots all enabled features, starts cross-isolate config synchronization, and registers native engine event listeners.
- `shutdown()`: Retires the current event handlers and scheduled callbacks, saves modified settings only to its captured living HUD when no newer publication is pending, and shuts down all active features.
- `isBooted()`: Returns `true` if application initialization succeeded.
- `getHud()`: Returns the bound HUD while valid, otherwise attempts discovery. The application checks ownership at lifecycle boundaries, not on every read.
- `syncRootClasses(hudPanel?, flatConfig?)`: Projects root classes from a complete flat config. Without explicit arguments, resolves the HUD and the current stress/runtime/exported config, including an applicable Customize preview. Do not pass a feature-local bucket.
- `syncDiagnosticState(hudPanel)`: Handles diagnostic requests and publishes telemetry to panel attributes. An active benchmark owns a five-second reporting callback.
- `writeDiagSnapshot(hudPanel, forceToken?)`: Writes the structured snapshot as JSON to the panel's `QOL_Diag` attribute. Without a panel it does nothing; this is not a disk save.
- `buildDiagSnapshot(forceToken?)`: Returns the diagnostic snapshot object, optionally carrying the request token; it does not publish the object.

Diagnostic `disabled` entries include registered owners whose configuration calls
for enablement but which have no active instance, as well as retained legacy
disable evidence. Ordinary off settings are excluded. This preserves failure
visibility after the registry clears a retired owner's consecutive-error count.

Idle gameplay does not publish periodic diagnostic JSON. Explicit requests still
publish immediately, diagnostic completion callbacks publish their results, and
active benchmark requests retain the five-second periodic snapshot interval.
Configuration bridge hosts are reused only while their context/ancestor identities
remain current, so a still-living HUD can follow a changed publication ancestor.

## Native Engine Event Bridging
Deadlock C++ engine events are captured using `$.RegisterForUnhandledEvent` and forwarded to `EventBus`:
- `CitadelScoreboardToggle` → `engine:scoreboard_toggle` (refresh notification; no visibility payload)
- `GlobalClassChanged` for `gDetailView` → `engine:detail_view_changed` (refresh notification for the native Detail View action)
- `CitadelOpenUpgradeShop` → `engine:shop_opened` (reactive shop opening)
- `CitadelExitUpgradeShop` / `CitadelUserMsg_ForceShopClosed` → `engine:shop_closed` (reactive shop closing)
- `CitadelToggleEscapeMenu` → `engine:escape_menu_toggled` (reactive escape menu state)
- `CitadelGameStateChanged` → `engine:game_state_changed` (reactive match phase transitions)

## Cross-Isolate Config Delivery & Match Lifecycle

Settings, Customize, and Dev publish to panel attributes, then send a namespaced
`ClientUI_FireOutput` notification. App batches notifications on the next scheduled
callback so the publishing transaction can finish first. Only the relevant channel
is read. Config delivery also checks for a preview invalidated by the new revision.
Boot reads the current config once. Game-state and Escape Menu events reconcile
settings as well.

Customize has a one-shot lease expiry check. A rejected delivery gets one deferred
retry, and an open editor can signal again when its draft is unsettled. Dev sends
notifications for explicit requests. Only an active benchmark needs its heartbeat.

A five-second presentation watchdog tracks HUD lifetime and late reload-circle
sources. Boot, the watchdog, native transitions and queued bridge delivery can
detect a new verified Hud even when the previous one remains valid. A handoff
retires old callbacks, preview state and publication search paths, projects the
replacement's settings and notifies feature owners without saving to the old
Hud. An invalid Hud with no confirmed successor still follows normal teardown.
Session generations guard callbacks even if native cancellation fails. Ordinary
teardown uses its captured Hud and preserves publications it has yet to consume.

Runtime enable-state reconciliation uses the registry's automatic mode. It preserves explicit, failed-enable and error-triggered retirement across unrelated settings changes; an explicit retry, deliberate setting off/on transition, or new session may restore the owner. This transient policy does not change stored defaults or configuration.

## In-Game Benchmark & Stress Test Harness
`ql_app.js` coordinates live in-game performance benchmarks requested via `QOL_DiagRequest` tokens (prefixed `bm_`):
- **Normal Benchmark (`bm_<dur>_normal_<token>`)**: Measures the CPU overhead and polling execution metrics of the user's active configuration over `<dur>` seconds without altering any settings.
- **Stress Benchmark (`bm_<dur>_stress_<token>`)**:
  - Captures the player's canonical configuration and revision in a transient stress lease before applying the expanded configuration. A transient Customize draft is not part of that restoration snapshot.
  - Builds an expanded configuration via `_buildMaximalConfig()`, using current toggle metadata for declared enable keys and eligible toggles/multitoggle options. Hide controls, including normal/TAB visibility suppression, are cleared for the sample; `DISABLE_` controls and numeric values retain their defaults. Numeric modes, compatibility restrictions, runtime suppression and native source availability still limit which features actually run or appear; this is not an all-features-visible guarantee.
  - While the lease is active, the presentation refresh preserves the expanded root classes (e.g. Centered ESC Menu, Minimap transforms) and feature configuration.
  - Buffers any incoming user configuration edits during the benchmark so they are cleanly applied after completion without interfering with the test.
  - Arms a safety timeout fallback timer (`durSec + 3s`) to attempt configuration restoration if normal completion is missed. The callback still depends on the native runtime delivering it.
  - Upon benchmark completion, setup/start error, timeout, or application shutdown, triggers `_restoreStressBenchmark()` to cleanly restore original user settings, reload `ConfigAdapter`, re-sync manifests, and re-apply normal HUD CSS classes. A failed setup does not start a measurement.

Diagnostic requests own their Scheduler benchmark handles and report callbacks;
shutdown retires that request before restoring settings. The stress lease owns
its safety fallback separately, so an older fallback cannot restore a replacement
stress run. Replacing stress with another stress request retains the latest
buffered user configuration. A normal request made while stress is active keeps
the existing lease until its fallback restores that configuration; the settings
UI normally serializes benchmark requests.

`fps_config_<token>[_<condition IDs>]` leases the same expanded settings as the
ten-second stress benchmark, then delegates to `ConfigInvestigation`. Its
configuration API exposes the lease readback and registered configuration;
`apply(patch)` updates shared settings, hooks, enable policy and root classes,
and returns the complete expected owner set, including owners enabled by a
canonical value that differs from Expanded. Native packet/end transport follows
App restoration, as for the minimap suite. See the
[configuration investigation](../TESTING.md#native-expanded-configuration-investigation).
The native configuration baseline is rejected on new monotonic registry failures,
nonzero current error streaks or missing intended owners. Its error checkpoint
precedes Expanded application; setup failure restores the lease and publishes
the UI diagnostic plus a compact native failure packet/end without trial windows.

## HUD state observation bridge

`QOL_DiagRequest` tokens beginning `state_` start the opt-in 60-second recorder
in `ManifestTests.observeHudStates`. Snapshots include `hudStateObservation`;
completion publishes the report through `QOL_Diag`. No configuration is changed.
See [HUD state recording](../ui/hud_state_recording.md). Native bridge registration
alone does not validate every event: the optional force-shop-close compatibility
listener remains subject to the API checker's known warnings.
