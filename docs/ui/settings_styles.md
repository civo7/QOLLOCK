# Settings stylesheet ownership

`panorama/styles/ql_settings.css` is the public entry loaded by
`hud_escape_menu.xml`. Its imports retain the existing effective source order.
Load this entry in the settings context; do not independently include its private
fragments from layouts or HUD styles.

The files under `panorama/styles/settings/` are organized in ordered layers:

| Layer | Files | Responsibility |
| --- | --- | --- |
| Context and component foundations | `customize`, `shell`, `controls`, `arcade`, `dialogs`, `actions`, `tabs` | Walkthrough/Customize surfaces, shared animations, window/navigation, controls, native dropdown menus, games, dialogs, tooltips and tab content. |
| Shared presentation | `presentation`, `layout`, `control_presentation`, `modal_presentation` | Common skin, dimensions and later component/state presentation. |
| Themes and scoped details | `themes`, `theme_controls`, `footer`, `filters`, `tab_presentation`, `theme_details`, `munfins`, `context` | Theme palettes, contrast, footer/filter controls, tab details and final context-specific states. |

These are contiguous parts of the previous stylesheet, not independent skins.
Some components still have declarations in multiple layers. Find the actual
owning rule with `scripts/trace_style_sources.js` before editing it; update that
rule rather than appending another correction. Do not gather matching selectors
into an earlier file or sort imports: equal-specificity rules can depend on their
position among other selectors. The manifest keeps the property-icon import
before the shared crosshair-stat import at their original position after Customize.

The fragments use absolute `s2r://` resources and do not introduce `@define`
dependencies. Named animations remain in the shared loading chain. A source
expansion check can verify import order, declarations and animation contents;
it does not establish native compiler behavior, computed styles or rendering.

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
