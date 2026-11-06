# Settings stylesheet ownership

`panorama/styles/ql_settings.css` is the public entry loaded by
`hud_escape_menu.xml`. Its import order is part of the settings cascade.
Load this entry in the settings context; do not independently include its private
fragments from layouts or HUD styles.

The files under `panorama/styles/settings/` own visual systems:

| Owner | Files | Responsibility |
| --- | --- | --- |
| Customize | `customize_overlay`, `customize_controls` | Overlay foundation before external imports; editor-specific control exceptions after shared controls. |
| Animation | `animations` | Shared named keyframes. |
| Window | `shell` | Window, navigation, footer and shared typography. |
| Controls | `controls` | Rows, labels, switches, sliders, inputs, dropdowns, reset actions, and their theme/state styling. Theme swatches and Arcade difficulty share SegmentBtn; Audio filters share checkbox/toggle controls. |
| Tiles | `tiles` | Preset tiles, personal preset rows and Support credit plaques sharing PresetGridBtn. |
| Support | `support` | Hero, CTA and credits layout, excluding the shared tile skin. |
| Dialogs | `dialogs` | Modals and tooltips. |
| Content | `tab_content`, `arcade` | Tab-specific content and game surfaces. |

Each visual owner keeps its normal, themed and interaction rules together.
Find the existing rule with `scripts/trace_style_sources.js` and edit it instead
of adding a later presentation pass. Shared classes are intentional ownership
boundaries: do not split tile skins by screen or SegmentBtn skins by feature.
Rules within an owner and the manifest imports still have ordering dependencies;
do not sort them mechanically. The property-icon import precedes the shared
crosshair-stat import, after the Customize overlay foundation.

The fragments use absolute `s2r://` resources and do not introduce `@define`
dependencies. Named animations remain in the shared loading chain. A source
expansion check can verify import order, declarations and animation contents;
it does not establish native compiler behavior, computed styles or rendering.
`tests/settings_cascade.test.js` compares selected widget properties against
pre-consolidation source snapshots across all themes, including independent
parent and subject hover. Its model covers the settings selector subset and
selected shorthands; it does not simulate inheritance or native layout.

Tests that inspect settings styling use `tests/helpers/style_source.js` to read
the component imports recursively. That helper retains directives and repeated
occurrences, refuses cycles and fails on missing files. Entry-resource assertions
continue to inspect the manifest itself. Run `npm test` before committing changes.
See [cleanup tooling](../TOOLS.md#conservative-settings-stylesheet-cleanup) for the
restricted pruning contract; it does not search across import boundaries.

After maintainer compile/repack, compare equivalent states at the same resolution,
UI scale, language and theme. Check all themes, selected/hover/focus/disabled/error
and changed controls, dropdown popups outside the window, tooltips, dialogs,
tab/scroll transitions, Support/Presets/Audio/Console/Arcade/Dev and the Customize
sibling overlay. Source checks alone leave this client comparison unverified.
