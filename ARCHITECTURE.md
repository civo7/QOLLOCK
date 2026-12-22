# QOLLOCK architecture

Start at the layout that creates the affected panel. Its ordered script includes
and stylesheet imports define the available APIs and cascade. Resolve
`s2r://panorama/scripts/…vjs_c` to `panorama/scripts/…js`. Source paths below
are relative to [scripts](panorama/scripts/) unless linked elsewhere.

## Entry points

| Layout | Start here | Boundary |
| --- | --- | --- |
| [HUD](panorama/layout/hud.xml) | `core/ql_app.js` boots last, after [manifests](docs/features/README.md) register | Live gameplay, feature lifecycle, startup restore and HUD presentation |
| [Escape Menu](panorama/layout/hud_escape_menu.xml) | `ql_settings.js` after `ui/` and the locale catalogs | Edits, presets, clipboard, Customize, storage controls and arcade |
| [Quickbuy](panorama/layout/hud_quickbuy.xml) | `hud_quickbuy_total_summary.js` and `ql_recent_purchases_data.js` | Independent queue UI |
| [Profile page](panorama/layout/citadel_db_page_profile.xml) and [card](panorama/layout/profile_card.xml) | `ql_profile_statlocker.js` vs `ql_profile_card_statlocker.js` and `features/ql_feat_showrank_card.js` | Inspect the account and card instance in that context |
| [Build browser](panorama/layout/popups/citadel_popup_build_browser.xml) | `manifests/ql_better_builds/popup.js` and its preceding includes | Browser rows live here, the HUD manifest coordinates the channel |

A shared script executes in each including realm. Globals, config objects,
subscriptions and caches belong to that realm. Loading `core/ql_namespace.js`
creates namespace buckets, not service implementations. In particular the
menu loads neither HUD manifests nor their registry. Check actual includes
before moving a helper or changing call order.

## From a settings edit to the HUD

1. A registered tab renderer builds controls against the menu configuration.
   [Adding a setting](docs/ADDING_SETTINGS.md) covers metadata, localization,
   normalization and compatibility. The [Customize editor](docs/ui/customize.md)
   and preset previews temporarily project a draft without saving it.
2. `MarkConfigDirty` queues publication. `SaveAndSync` normalizes the current
   settings and publishes a serialized configuration through
   `core/ql_persistence.js`. A revision coordinates live readers.
   [Storage](docs/core/storage_bridge.md) separately acknowledges disk requests.
3. The HUD app selects a nonempty payload at the highest observed revision.
   A higher revision **or changed bytes** triggers synchronization. The app
   parses, updates the shared flat [ConfigStore](docs/core/config_store.md),
   reconciles enabled features and projects root classes. Preview state can
   override presentation without replacing the canonical settings.
4. [FeatureRegistry](docs/MANIFEST_STYLE.md) manages synchronous instances,
   subscriptions and teardown. Features own their panels and state. A live
   native panel can already have been replaced. Use [owner checks](docs/HELPERS.md)
   before reusing a handle or a render signature.

## Crossing a context boundary

[ql_bridge.js](panorama/scripts/ql_bridge.js) declares named panel channels.
`ClientUI_FireOutput` wakes the [HUD app](panorama/scripts/core/ql_app.js).
The app coalesces config, preview and diagnostic messages on a scheduled
callback and rechecks the HUD owner. A config refresh takes precedence over
preview alone. Game state and Escape transitions also resync published data.
Use the local EventBus for listeners within a realm. Browser storage has
its own queue and acknowledgment protocol.

## Where to change behavior

| Task | Owner and common trap |
| --- | --- |
| Add or change a HUD feature | [Feature map](docs/features/README.md). Check its active XML chain, shared keys and registration before introducing another owner. |
| Change a panel's look | [Native layouts](docs/NATIVE_LAYOUTS.md). A separately created component can have a different stylesheet chain from HUD. |
| Change menu controls or text | [Settings UI](docs/ui/controls.md) and [localization](docs/LOCALIZATION.md). A layout description alone may never render. |
| Fix import, preset or lost edits | [Clipboard codes](docs/core/settings_codes.md), [presets](docs/PRESET_BINDINGS.md), [storage](docs/core/storage_bridge.md). Identify the writer and the last confirmed state first. |
| Diagnose recurring work | [Measurement choices](docs/TOOLS.md). Distinguish an offline operation count from client frame time. |
| Investigate a game update | [Update audit](docs/GAME_UPDATE_AUDIT.md). Missing panels in one static dump cannot establish removal. |

Use [testing](docs/TESTING.md) for executable checks, the
[client checklist](docs/TEST_CHECKLIST.md) for native evidence and the
[documentation index](docs/README.md) for maintenance procedures.
