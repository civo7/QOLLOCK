# Diagnostic tools

Run from the repository root. Start with one question and inspect errors and
coverage before drawing conclusions.

| Question | Command or reference |
| --- | --- |
| Which offline checks apply? | [Testing](TESTING.md) and `npm test` |
| Does active HUD code reference a captured ID or class? | `node scripts/audit_lookups_vs_capture.js --json` |
| Where might code change lookup roots? | `node scripts/audit_panel_searches.js --file ql_compass --sites` |
| Which owner does recurring work? | `node scripts/profile_hud.js --seconds 20 --json` |
| Which roots and callers account for lookups? | `node scripts/trace_feature_hud.js ql_compass --seconds 20 --sites --json` |
| Who writes inline properties on a panel? | `node scripts/trace_styles_hud.js --seconds 20 --events --json` |
| Did work change on the same input? | [Compare revisions](PROFILING.md#compare-revisions) |
| Do schedules survive transitions? | `node scripts/audit_runtime_lifecycle.js --cycles 3 --json` |
| Is the native source still current? | [Game update audit](GAME_UPDATE_AUDIT.md) |
| Regenerate minimap crate/loot `.vsvg` overlays? | `node scripts/generate_minimap_reference_images.js` |

Use [profiling](PROFILING.md#using-a-custom-hud-capture) for scenario-specific inputs.
Static matches do not establish execution. The panel search audit follows
some aliases, branches and assignments. Confirm computed names and actual
data flow in source. Distinct layouts can legitimately use distinct roots.

Dev → Copy Logs requests a fresh HUD snapshot. It copies only a matching
reply while settings remain open. On timeout, check the HUD and menu script
contexts. A clipboard dispatch still needs client verification.

## Stylesheet source investigations

```sh
node scripts/trace_style_sources.js .hud_hero_testing_root --property y --layout panorama/layout/hud.xml
node scripts/trace_style_sources.js .weapon_ammo --property color --include-base --json
```

Quote ID selectors such as `'#AbilitiesContainer'`. Trace the owning XML
root and ordered imports. Inspect duplicate routes, unresolved native
resources, cycles and coverage limits. A matching declaration does not
prove selector applicability, cascade outcome or computed client geometry.
Use the inline tracer separately.

`node scripts/cleanup_settings_css.js --file panorama/styles/settings/controls.css`
audits without writing. `--write` edits the file. The conservative mode needs
an identical surviving selector/property/value/priority witness for every
branch. Imports and at-rules are barriers. Preserve fallback declarations.
Optional `--native-root` allows selected different literal values observed
in native styles. Record the extract revision and review the diff in context.

## Reachability

Follow XML handlers, snippets, globals and namespace registration before
removing code. Import-only analysis misses these paths. Optional duplication
tools such as Fallow are useful for finding candidates. They cannot establish
that native callbacks are unused or that two owners can safely share state.
