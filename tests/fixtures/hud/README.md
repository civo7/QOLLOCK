# Tracked hero-testing HUD

`2026-10-03-hero-testing.json` was captured at 11:46:57.838 UTC on 2026-10-03,
session `musbu75a-debug`. Preserve the repaired
[HUD-Dumper](https://github.com/Predi-i/Deadlock-UI-Mods/tree/main/HUD-Dumper)
receiver artifact `deadlock_hud_dump_debugger-hero-testing-rebuilt_musbu75a-debug.json`
with raw rows, window forest and reconstruction metadata.

SHA-256 `5f5d4497978ffe70b2ab2232003d8c656d26e17efb5c4f4481c0615ccaf432b8`.

The selected `CitadelHudRoot` hierarchy contains 15,435 panels and 1,331 distinct
displayed classes. Reconstruction reports valid tree/forest, no description parse
errors, no remaining collapsed branches and no unrepresented branches.

This is a static hero-testing snapshot collected over about nine minutes.
`fullHudCapture` remains false. Independent live HUD coverage and description
freshness are unverified. There are 97 Label/TextEntry descriptions without text,
and target visible/enabled flags are unavailable. Inspector visibility is not
target visibility. These limitations remain in replay reports.

Use this input for [matched comparisons](../../../docs/PROFILING.md).
October 1 reports use a different tree. Keep new [captures](../../../docs/CAPTURE_TESTING.md)
in ignored `captures/` at the repository root.
