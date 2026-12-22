# Native XML and styles

Use a native layout override for a hierarchy change, bound value, callback
or independent script context. C++ can load a component without a HUD
include. Inspect current extracts, snippets, lookups and Debugger ancestry
before retiring any override. Mark changed XML as required in [AGENTS](../AGENTS.md).

For styling alone, extend the component's active stylesheet. Keep wrappers
as ordered imports of the unmodified native `base/` sheet and feature rules.
Preserve documented full replacements. Check the actual chain with the
[style tracer](TOOLS.md). HUD CSS may never reach an independent panel.

Keep `qollock_defines` ahead of the baseline in [hud_health.css](../panorama/styles/hud_health.css)
and native placement before globals in [hud.css](../panorama/styles/hud.css).
[Training](../panorama/styles/citadel_db_page_training.css) and
[objectives](../panorama/styles/objectives_map.css) are full replacements.
Adding baseline imports would reintroduce deliberately omitted rules.

## Override map

| Layout(s) under `panorama/layout` | QOLLOCK addition / owning boundary |
| --- | --- |
| `hud.xml` | HUD script load graph, shared styles and class listeners used by HUD owners. |
| `hud_hero_testing.xml` | Additional sandbox controls for souls, buying, spawning and AI. |
| `hud_event_indicator.xml` | Inner Fountain scale canvas. Native event root positioning and all bound indicator children are preserved. |
| `hud_escape_menu.xml` | Independent settings script/style context and settings controls. |
| `hud_health_container.xml` | Shared healthbar scaling canvas, Minecraft containers, native number bindings and regen/damage presentation. |
| `hud_gold_and_ap_container.xml` | Native `CitadelHeroImage` child inside the level amount. FG uses other hero evidence. |
| `citadel_hud_hero_shop.xml` | Recent-purchaser hero-name binding and permanent native shop stat children. |
| `citadel_hud_hero_builds.xml` | Hidden selected-build ID/name/version binding consumed by the build readout. |
| `popups/citadel_popup_build_browser.xml` | Better Builds scripts and snippets for the native build browser. The extracted popup markup and stylesheet baseline still own the stock browser. |
| `citadel_hud_top_bar.xml` | Buff/rejuvenator display surfaces and retained compatibility score wrappers. |
| `citadel_hud_top_bar_player.xml`, `players_list_entry.xml` | Native player/hero evidence, rank badges and topbar nickname/objective/ultimate displays. Restricted SPM/unspent markup remains compatibility content. |
| `hud_quickbuy.xml`, `hud_quickbuy_entry.xml` | Independent quickbuy companion, summary/preview/queue children and native pointer-input changes. |
| `citadel_db_page_profile.xml`, `profile_card.xml` | Independent profile/card callbacks, bound account evidence, rank and Statlocker children. |
| `friends_list.xml` | Search input/clear button children and their local stylesheet. |
| `hud_paused.xml` | Pause glyph plus localized pause text alongside native countdown controls. |
| `ability_hud_elements/element_progress_bar_text.xml` | Legacy cast-bar children with native progress context and bound ability name. |
| `citadel_db_page_learn.xml` | Changed native sandbox-card activation. |
| `citadel_db_page_training.xml` | Additional dashboard cards/actions in the menu context. |
| `citadel_db_play_menu.xml` | Practice-versus child in a historical menu override. Verify current native and C++ reachability before removal. |

## After retiring an override

Recheck sandbox and bot drills with Testing Tools off/on, party count, invites
and code menu, both target hint branches, normal/simplified shop stat tooltips,
and shield, pending health and reset for each bar variant as applicable.
Use a fresh [capture](CAPTURE_TESTING.md) when hierarchy changes. Removing
an XML file cannot update a recorded hierarchy.
