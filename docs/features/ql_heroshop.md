# Shop, purchases and builds

[Shop](../../panorama/scripts/manifests/ql_heroshop/manifest.js) resolves
`Hud > .HudCore > CitadelHudHeroShop > Shop`. Scale and dock `MainPanel`
independently from `NavPanel/TestPanel` (three native stat components)
and `NavPanel/RecentPurchasesPanel`. Keep `#Shop` full-width with resting
insets on `MainPanel` and `NavPanel` so positive `SHOP_OFFSET_X` stays inside
`#Shop`'s hit-test bounds, and keep Simplify Shop cards at the native `82px`
horizontal footprint (`78px` + `2px` margins) so fixed-width build categories
do not wrap. Preserve native bindings and `gShopOpen` gating. Measure visible
content, not the entire navigation panel.

## Queue and history

[Quickbuy](../../panorama/scripts/hud_quickbuy_total_summary.js) runs in
its own XML context without the HUD scheduler. Queue events cause an immediate
refresh plus one pending follow-up for late leaves. Keep the queue, summary,
entry handlers and previews bound to the current host. Clear old interaction
callbacks on replacement. Shop-open queue placement and compact gameplay
placement are separate. Check empty, notify-only, disabled and active queues.

[Recent purchases](../../panorama/scripts/manifests/ql_recent_purchases/manifest.js)
reads engine-owned rows. Never delete or cap native history. Seed existing
rows without replaying them on entry. Filter controls and the central feed
have separate lifetimes from per-hero popups.

- Preserve simultaneous purchases with equal item/time. A recycled row can
  change contents without changing list length. Reuse a settled history
  version only while its evidence is current.
- Match `HeroNameHidden` and `HeroBadge.heroid` in the current team roster.
  A late identity can complete its pending purchase within the display window.
  A new occupant cannot fill an earlier event.
- Verify filter/icon restoration, expiry after hideout, closed-shop updates
  and independent scoreboard positioning. See [purchase](../../tests/clean/recent_purchases.test.js)
  and [quickbuy](../../tests/clean/quickbuy_owner_lifecycle.test.js) regressions.

## Build browser

[Better Builds](../../panorama/scripts/manifests/ql_better_builds/) splits
HUD setting publication from the popup's channel, relay, rows and browser.
The popup requests the registry and individual hero feeds over the BG1
title protocol at `builds.braydendwyer.com`. Review region and public hero
metadata, cache expiry, failure and retry. Keep row lookups inside the
selector under `BuildsContent`. The native browser previews, applies and
favorites builds. Remove `QolBetterBuildsActive` to restore native visibility
including loading state. Check tab filters and trusted-author badges.

[Build ID](../../panorama/scripts/manifests/ql_show_build_id/manifest.js)
reads the hidden `SelectedBuildInfoTitle` binding. Fall back to the current
`SelectedBuildOuter` title, excluding unresolved localization tokens.
Preserve private/public and numeric formatting. The plain-text readout lives
under `LowerLeft` and never writes native build metadata.
