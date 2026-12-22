# Panorama pitfalls

- Panorama JS has no general browser DOM or web platform contract. The embedded
  storage page runs in a separate CEF environment. Check a working call in the
  same [script context](../ARCHITECTURE.md). Use native scheduling. For
  shipped scripts keep continuation operators at line ends per the
  [Valve minifier rule](../eslint.config.js).
- XML shows possible structure. Only a client observation establishes the
  active native branch. Missing on startup, detached but alive, reparented and
  recycled are distinct [lifetime cases](core/panel_cache.md).
- Static layout offsets in a scrolling container do not tell you what is
  visible. Account for scrolling and `actualuiscale_x`/`actualuiscale_y` once
  when moving between physical cursor coordinates and design units.
- A zero may be intentional. Avoid truthy fallbacks for settings, positions,
  timer samples and schedule handles. Native class changes may overwrite
  inline styles. [Clear the stored composite](core/panel_helpers.md).
- Keep enough transition handling active to restore native presentation when
  hideout, shop, scoreboard or match state changes.

## Customize: native ammo clipping remains unresolved

The maintainer reported native Current/Max Ammo disappearing when moved down
beyond approximately `Y = -65` in Customize. A later client screenshot showed
Current Ammo partially clipped within a visible selection frame at
horizontal offset `56`, vertical offset `-30` and text size `300%`. These are
reported reproduction values, not a verified universal clipping threshold.

Three attempted fixes failed client verification and were removed:

1. Moving gated `overflow: noclip` rules from HUD CSS into native gun stylesheet
   chains and also opening the crosshair host's overflow.
2. Replacing positional opposing margins with native-relative `translate3d`,
   preserving the original transform and measuring Ammo frames through compositor
   coordinates. The native digits still clipped.
3. Applying owned inline `overflow: noclip` directly to the native digit panels
   and their actual ancestor chain through crosshair, with native overwrite repair
   and restoration on Reset, replacement and disable. The maintainer reported
   that clipping persisted.

Retest the native digits and their clipping ancestors. A visible editor
outline does not establish that the text inside it renders.
