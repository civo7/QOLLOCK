# Tracked hero-testing HUD

`2026-12-23-hero-testing.json` was captured on 2026-12-23T11:19:53.264Z in Hero Testing
(HUD-Dumper debugger session `my01jdm8-debug`, stripped of redundant `domForest` and
`debuggerRows` to keep repository size down).

- SHA-256: `1ede9d7cc775ea0ac28b4875f2d1f585bb7a5b7769b83941a290c26acd0f936b`
- Selected `CitadelHudRoot` hierarchy: **39,357 panels**, **1,661 unique IDs**,
  **1,835 unique Debugger-rendered classes**, **186 panel types** (`classesIncomplete: 0`,
  `descriptionParseErrors: []`, `remainingCollapsed: 0`).
- Cross-checked against direct Hero Testing dump `my01b7dp-2` from the same session
  (39,332 panels): **39,332 / 39,332** matched (`directOnly: 0`, `debuggerOnly: 24`).
- `CitadelHudRoot` closed cleanly at debugger row `60703`; the source multi-window forest
  truncated later on an unrelated world panel (`panorama_world_panel_89`), recorded
  honestly via `debuggerRowsComplete: false`, `domTreeComplete: true`,
  `sourceForestRecoveredPartial: true`.

Static snapshot limits remain: `fullHudCapture` is false, 104 Labels/TextEntries lack
captured text, target visible/enabled flags and computed measurements are unavailable.
Keep ad-hoc captures in ignored `captures/` at the repository root.
