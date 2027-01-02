# Panorama & Deadlock pitfalls (live-verified)

Keep only non-obvious engine, client, and native-DOM traps here—facts you cannot recover from reading JS alone.

## Core Panorama runtime & CSS

- **No browser DOM in HUD:** Panorama JS has no `window`/`document` contract. Embedded storage runs in a separate CEF `CitadelHTMLPanel`. Keep continuation operators at line ends per Valve's minifier (`eslint.config.js`).
- **Single-root `<snippet>` required by CSDK:** `resourcecompiler.exe` rejects any `<snippet>` with more than one top-level panel, even if JS mocks load it. Guarded by `tests/panorama/snippet_shape.test.cjs`.
- **Dynamic `<Image>` requires explicit `scaling`:** creating an `Image` via `$.CreatePanel("Image", ...)` without `scaling` (e.g. `"stretch"` or `"stretch-to-fit-preserve-aspect"`) crops item textures 1:1 in live screenshots.
- **Compiled `*_png.png` VPK names:** `resourcecompiler.exe` compiles `mm_tunnel_overlay_png.png` to `mm_tunnel_overlay_png.vtex_c` (single `_png`). Referencing `*_png_png.vtex` logs `ERROR_FILEOPEN` live.
- **Invisible image probes do not load:** for `ql_update_checker.js`, keep the image probe visible enough for Panorama to load it, then remove it after the attempt.
- **`CitadelBinding` mouse glyphs:** when hiding `.MouseGlyphBackground`, `.light .MouseButton1..5` binds cutout masks meant for a white background. Setting `glyphstyle: "dark"` restores solid `mouse*_dark.vsvg` glyphs without custom URLs.
- **Style readback normalization & compound resets:** Panorama normalizes inline values on readback (`"0.80"` → `"0.800"`), `style.x` can read back `null`, and partial aggregate readbacks contain `none`/`unset` (rejected by setters). Cache the last written value instead of comparing against `panel.style.*`. 71 sub-properties fail direct `ClearPropertyFromCode` and belong to 14 aggregate families — use `createNativeStyleOwner` ([panel_helpers.md](core/panel_helpers.md)).
- **Class toggle vs inline loop cost (Panorama Lab `my4gh9qb`):** mutating 96 inline widths took 63–70 ms cumulative JS wall time vs 5–10 ms for toggling one parent class (~10× faster). Direct lookup averaged 1.46 µs vs 1,690 µs for a full-HUD missing-ID traversal (~1,150× slower).
- **`visible` getter flushes style work:** avoid `panel.visible` in hot paths; check classes or cached state instead (guarded in `tests/clean/hotpath_guards.test.js`).
- **Observed vs unobserved HUD events:** `GlobalClassChanged`, `CitadelGameStateChanged`, `CitadelScoreboardToggle`, `CitadelExitUpgradeShop`, and `CitadelQuickbuyItemsChanged` fire in HUD. `CitadelOpenUpgradeShop`, `CitadelToggleEscapeMenu`, and `CitadelResumePlaying` were **not** observed as HUD notifications — use the `ShowEscapeMenu` class.
- **Zero is valid:** avoid truthy fallbacks for settings, coordinates, timer samples, and schedule handles. Account for scroll offsets and `actualuiscale_x`/`actualuiscale_y` once when converting physical cursor coordinates to design units.

## Native HUD hierarchy & feature traps

- **Recycled/reordered rows:** top-bar player slots, damage indicators, Recent Purchases rows, `ql_zipboost` buff containers, and `ql_item_mirror` labels can change contents **without changing child count** while old handles stay `IsValid()`. Never use child index or outer count alone as persistent identity.
- **Minimap (`minimap_persp`):** never reparent `minimap_persp` out of its native hierarchy—inherited district/building CSS variables break and produce `INVALID`. Fresh minimap markers can report zero width and offsets near `3.4e38`; gate positioning on finite coordinates and nonzero dimensions. Alt zoom takes precedence over Tab; centered one-sided margins move content by half the margin delta. Missing legacy `map_render` is normal in current native XML.
- **Midboss timer freeze:** sync the boss deadline to `RejuvenatorTimer > MidbossTimerLabel` during `midboss_cooldown` only; during an active buff that label can freeze.
- **Shop & Build Browser:** keep `#Shop` full-width with resting insets on `MainPanel`/`NavPanel` so positive `SHOP_OFFSET_X` stays inside `#Shop` hit-test bounds. Keep Simplify Shop cards at the native `82px` footprint (`78px` + `2px` margins) so fixed-width build categories do not wrap. `CitadelHudHeroBuilds` retains stale `{i:r:selected_hero_build_id}` / `{s:selected_hero_build_name}` in `spec_mode`—suppress build-ID rendering when `Hud` has `spec_mode`.
- **Healthbars:** size `QOLHealthbarGeometry` in logical units (`measured / cumulative UI scale`) and apply group opacity on that canvas to avoid cropping. Verify native fill `health_bar_Left` (capital `L`). Top-bar HP comes from vertical clip on `HealthBar_Fill` (with style attribute fallback). Minecraft deferred damage/healing/armor reads `ProgressBarWithMiddle > .ProgressBarMiddle` (guessed suffix IDs are unsafe); FG portrait uses reveal/crosshair/top-bar evidence, not the level portrait.
- **Rank & Profile cards:** strip the 3D `HeroScenePanelBacker` from hidden `CitadelHudRankedPlayerSummary` probes and drop the summary once players resolve. Profile cards can populate **without `onload`**; wait for `match_ranks` to settle. Team-average badges must account for swapped team sides (`TeamFriendly.enemy`).
- **Replay tick 146600 caveat:** at tick 146600 slot 10, the gun subtree measures `0×0` even in unmodified Deadlock—verify ammo visuals in Hero Testing with a visible gun.
- **Opposite percentage margins:** allow full parent-relative placement without consuming layout space.

## Unresolved: Customize native ammo clipping

Native Current/Max Ammo disappears when moved down past roughly `Y = -65` in Customize (and partially clipped in a screenshot at `X=56, Y=-30, 300%` text size). Three attempted fixes failed client verification and were removed:
1. Gated `overflow: noclip` in native gun CSS + crosshair host.
2. Replacing opposing margins with native-relative `translate3d` and compositor measurements.
3. Inline `overflow: noclip` on the native digit panels and their full ancestor chain through crosshair.

Retest the actual rendered digits in client—a visible editor outline does not prove the text renders.
