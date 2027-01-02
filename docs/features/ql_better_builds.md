# Better Builds

Enables paul lock's [Better Build Browser](https://gamebanana.com/mods/725437) in QOLLOCK via the Shop toggle (the only Better Builds field in QOLLOCK config). Runs across separate contexts: HUD manifest (`ql_better_builds/`), `shop.xml`, `worker.xml`, `popups/citadel_popup_build_browser.xml`, and `citadel_hud_and_db_overlay.xml`.

## External relay, privacy & side effects

- **Relay & mirror:** uses the upstream CEF relay at `https://relay.blackmore.academy/` (BG1 request/part protocol) with an in-game data mirror fallback. Browser preferences are stored on the remote relay separately from QOLLOCK's settings export.
- **Clipboard & queue side effects:** the item-note fix uses the game's copy action and **overwrites the system clipboard**; auto-updates and quickbuy requeue modify the active build/queue when opted in.
- **Optional account sync:** creates temporary verification + private sync-key builds and sends Steam ID, active/favourite builds, and private build names/IDs/update times to `https://builds.blackmore.academy/` (full private contents require a separate opt-in and use the clipboard). Disabling QOLLOCK's integration stops local services while leaving remote preferences and any linked account intact.

## Verification

- Offline: `node --test tests/clean/better_builds.test.js`. The tracked HUD capture has no open browser; load `shop.xml` separately to profile its lookups.
- Live client: test feed/mirror, popup and shop layouts across resolutions, favourites, Use Build, update checks, and restart persistence. **Only test clipboard replacement, queue changes, and account sync with opt-in and a test account suitable for real build mutations.**
