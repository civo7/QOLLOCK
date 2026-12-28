# Item cooldowns

[Basic](../../panorama/scripts/manifests/ql_passive_cooldown/manifest.js)
owns native `hud_passive_items` geometry, opacity, mode and shop classes.
Advanced uses the [mirror](../../panorama/scripts/manifests/ql_item_mirror/).
Release native overrides on mode switches. Check actual mirror availability
before suppressing native UI. Audio belongs to `ql_legacy_audio_passive`.

- `data.js` supplies item mappings. `sources.js` reconciles the current
  `StatsAndModsContainer > LowerLeft > ModsContainer` inventory. IDs are local
  to a list. Use panel identity, tier, category, image and exceptions.
  Keep acquisition order and per-source history across presentation filters.
- `renderer.js` owns slots and estimates. Prefer numeric native text, then
  infer remaining time from radial movement. Only the renderer delays retries.
  Re-scan empty labels even if the outer child count is unchanged. When a slot changes occupant,
  invalidate image, mask, class and flash state. Retire ready feedback when
  suppressed or disabled.
- `controller.js` coordinates visibility and lifetime. Distinguish the initial
  hideout from the playable combat room. A selected Customize sample must
  remain independent of live cooldown history.
- Opposite percentage margins allow full parent-relative movement without
  consuming layout space. Measure icons rather than a full placement canvas.
  Check Basic and Advanced independently after switching shop, dying, rapid
  retrigger and resizing. [Mirror regressions](../../tests/clean/item_mirror.test.js).
