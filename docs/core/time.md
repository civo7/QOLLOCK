# `panorama/scripts/core/ql_time.js`

## Purpose
Provides parsing and formatting helpers for Deadlock match time and cooldown clocks.

## Dependencies
- `panorama/scripts/core/ql_namespace.js` (`QOL.core`)
- `panorama/scripts/core/ql_panel_helpers.js` (`QOL.core.panel.isAlive`, `findHud`)
- `panorama/scripts/core/ql_scheduler.js` (shared game-second observation when subscribed)

## Interface (`QOL.core.time`)
- `formatSeconds(seconds)`: Formats finite seconds into an `M:SS` string (e.g. `65` -> `"1:05"`). Non-finite or negative inputs clamp to `0`.
- `readGameTime(topBar)`: Reads the native `GameClock > GameTime` under a supplied TopBar or follows the current HUD's `HudCore > TopBar` path. Returns elapsed seconds, or `0` if the source is missing or unreadable.
- `parseClockSeconds(str)`: Parses `"MM:SS"` or `"M:SS"` strings into integer seconds. Clamps seconds to modulo 60.
- `getGameSecondsForUrn(topBar)`: Alias for `readGameTime`.
- `subscribeGameSecond(callback, priority)`: Starts a shared 100 ms observation while subscribed. Calls listeners on a changed second or source/root generation, ordered by ascending priority, and returns an unsubscribe function. Equal seconds on a replacement source still notify consumers. Rejuvenator state updates before minimap consumers.
- `readObservedGameTime(topBar)`: Returns the last shared sample for the observed root/topbar; reads directly before the first sample or when the requested/current root differs.
- `readObservedGameTimeSample(topBar)`: Same observation with `null` for an absent or unreadable native clock so audio reminders can distinguish it from a real zero.

Backward-compatibility aliases on root `QOL`: `QOL.getGameSecondsForUrn`, `QOL.parseClockSeconds`, `QOL.formatSeconds`.

## Invariants & Architectural Notes
- Polls only while a feature has a game-second subscription. The slower feature loops still handle native state changes between seconds, using the last observed second for countdowns.
- Each observation resolves direct children and reuses the parsed value for unchanged label text.
- The final unsubscribe cancels shared observation. Listener mutation is safe, and new subscriptions join the next dispatch.
- Native layout/binding timing requires maintainer client verification; the
  offline tests establish source selection and subscriber coordination only.
