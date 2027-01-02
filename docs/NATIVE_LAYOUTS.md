# Native XML and styles

Use a native layout override for a hierarchy change, bound value, callback
or independent script context. C++ can load a component without a HUD
include. Inspect current extracts, snippets, lookups and Debugger ancestry
before retiring any override.

For styling alone, extend the component's active stylesheet. Keep wrappers
as ordered imports of the unmodified native `base/` sheet and feature rules.
Preserve documented full replacements. Check the actual chain with the
[style tracer](TOOLS.md). HUD CSS may never reach an independent panel.

Keep `qollock_defines` ahead of the baseline in [hud_health.css](../panorama/styles/hud_health.css)
and native placement before globals in [hud.css](../panorama/styles/hud.css).
[Training](../panorama/styles/citadel_db_page_training.css) and
[objectives](../panorama/styles/objectives_map.css) are full replacements.
Adding baseline imports would reintroduce deliberately omitted rules.

Compact pause uses [scoped styles](../panorama/styles/features/ql_feat_native_hud_paused.css)
on the native `PausedLabel`. Preserve its `{s:paused_text}` binding and hide
the icon on `PausedTextMoved` during the countdown.

The rank and timer panels live inside the TopBar instance in `hud.xml`.
Panorama appends them after Valve's own children. `arrangeHud` restores
their original drawing order and disables pointer input on GradientBacker.
Preserve the native TopBar layout and its own style context.

Leave `citadel_hud_top_bar_player.xml` native. Mount the nickname on the player,
rank images under `.HeroInnerContent` and the visible timer under `StatusRow`.
The source label for `{i:ult_cooldown}` updates under `UltimateStatusBG`.
The same binding directly under `StatusRow` stayed at zero during active
cooldowns in replay 141230379. Keep the two labels separate.

Keep the selected-build binding and the level portrait on their instances
in `hud.xml`. Let the native gold tooltip receive input. Escape owns the
search controls inside its FriendsList instance. Move them before
`FriendsCategories` when binding the menu. Keep `friends_list.xml` native
and wrap [friends_list.css](../panorama/styles/friends_list.css) around its
`base/` baseline plus [friends_list_search.css](../panorama/styles/friends_list_search.css)
so search styling, row hiding and Specials collapse stay inside the
FriendsList style context.

## Override map

| Layout(s) under `panorama/layout` | QOLLOCK addition / owning boundary |
| --- | --- |
| `hud.xml` | HUD script load graph, shared styles and class listeners used by HUD owners. |
| `hud_hero_testing.xml` | Additional sandbox controls for souls, buying, spawning and AI. |
| `hud_event_indicator.xml` | Inner Fountain scale canvas. Native event root positioning and all bound indicator children are preserved. |
| `hud_escape_menu.xml` | Independent settings script/style context and settings controls. |
| `hud_health_container.xml` | Shared healthbar scaling canvas, Minecraft containers, native number bindings and regen/damage presentation. |
| `citadel_hud_hero_shop.xml` | Recent-purchaser hero-name binding and permanent native shop stat children. |
| `citadel_hud_and_db_overlay.xml` | Receive Better Builds toasts and optional sync prompts in the native overlay. |
| `popups/citadel_popup_build_browser.xml` | Better Builds scripts and snippets for the native build browser. The extracted popup markup and stylesheet baseline still own the stock browser. |
| `players_list_entry.xml` | Scoreboard name, hero, account and rank display. |
| `hud_quickbuy.xml` | Independent companion, summary and previews. Only purchase rows mount cost labels and the optional notify control. Keep the entry layout native. |
| `citadel_db_page_profile.xml`, `profile_card.xml` | Independent profile/card callbacks, bound account evidence, rank and Statlocker children. |
| `ability_hud_elements/element_progress_bar_text.xml` | Legacy cast-bar children with native progress context and bound ability name. |
| `citadel_db_page_learn.xml` | Changed native sandbox-card activation. |
| `citadel_db_page_training.xml` | Additional dashboard cards/actions in the menu context. |

## After retiring an override

Remove the corresponding XML entry from `upstream.json`. Recheck sandbox and bot drills with Testing Tools off/on, party count, invites
and code menu, both target hint branches, normal/simplified shop stat tooltips,
and shield, pending health and reset for each bar variant as applicable.
Use a fresh [capture](PROFILING.md#using-a-custom-hud-capture) when hierarchy changes. Removing
an XML file cannot update a recorded hierarchy.
