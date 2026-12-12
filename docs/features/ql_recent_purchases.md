# Recent-purchase ownership contracts

The [manifest](../../panorama/scripts/manifests/ql_recent_purchases/manifest.js)
owns shop filters, a floating purchase feed and top-bar hero popups. It shares
shop surfaces with [ql_heroshop](ql_heroshop.md) and top-bar surfaces with
other overlays; inspect those owners before changing a shared parent.

Settings, filters, source generations, history observations and managed callbacks
belong to each manifest instance. The factory does not mutate panels or start work.
The native shop source is `Hud > .HudCore > CitadelHudHeroShop > Shop > NavPanel >
RecentPurchasesPanel`, as declared in the active XML. Top-bar cards are identified
by the existing `HeroNameHidden` labels and native `HeroBadge.heroid` evidence
under `TopBar > TeamsContainer > TeamFriendly|TeamEnemy > PlayerContents > PlayersContainer`.
The shared HUD roster snapshot retries missing teams and players. The purchase
poll binds `hero_id` when a card gets a new positive badge ID and reads the
dialog label without a separate mapping callback. When both labels have a
catalog portrait, matching portraits indicate a localized rename; a different
portrait waits for the badge ID to change. Empty or incomplete cards cannot
receive purchases. Replacing a card or changing its hero retires that
card's popups, not the history or pending purchases for the current feed.
History seeds from the native purchase container even before any card is ready.
Replacing the shop, purchase container or top bar retires the feed generation.

The current history container holds purchase rows as direct children; row
discovery does not traverse native hero-image descendants. The purchase snippet's
labels and icon are direct row children. Each
observation snapshots those siblings once and reads the values needed by active
surfaces; shop-only mode omits notification time/hero reads. Shop filtering reads
only classes excluded by the currently applicable filters. Notification modes
snapshot the complete tier/team/type class set only when observing a new event,
including when the shop surface is enabled; pending delivery retains that
snapshot. Row leaf handles expire at the end of each poll. Compatibility
lookups for nested purchase labels stay inside the individual purchase row.

The engine owns `RecentPurchasesContainer` and its purchase rows. The mod
may read and style them but must not delete or cap native history. Disable clears
owned native code styles and restores the original filter/icon class membership,
then removes only mod-created
controls, notifications and popups. Turning off the shop surface also releases
its native styling while an enabled notification surface keeps working. Controls
are ordered before the native header without reparenting native history. Hideout and mode
transitions invalidate pending expiry callbacks and hero bindings so old work
cannot recreate UI later. Re-entry should seed current native history without
replaying old purchases.

History observations follow native row identity and item/time/hero evidence;
simultaneous equal item/time purchases remain separate events. Recycled rows
refresh their filters and icons even when the list length and first row are
unchanged. A late hero label completes its existing event. Hero popups keep
unresolved purchaser evidence within the existing display window while other
purchases continue. Evidence from a recycled row cannot fill the earlier event. Notification limits
apply only to owned entries, whose existing expiry and fading behavior remain.
Failed child creation retains the pending purchase for the next poll, and partial
style writes retain an unsuccessful signature for retry.

Shop and native icon styling use shared native ownership, including feedback
invalidation and cleanup-only retries after disable. Filter/icon classes opt into
baseline preservation: a new instance inherits the original native membership,
including when the previous instance's retirement was rejected. A retiring
instance cannot remove a newer instance's style or class lease. Created
notification styles remain local to their deletable panels. Controls and
notification trees use fresh-handle ownership, including anonymous entries and
children moved away from their created parents. Generation retirement hides
those handles and retains rejected deletion through cleanup-only retries after
disable; a new instance's content is never adopted by the retiring instance.
Native history and interactive control creation properties remain unchanged.
While Item Notifications is selected in a leased Customize session, the owner
keeps separate sample rows under the actual central or mapped hero container.
They use the production row constructor and shared geometry, without joining
history, pending purchases, real entry limits or expiry queues. A scoped sample
class conceals real entries for a stable editing footprint; their deadlines
continue. Samples can render without native purchase history and are removed
on selection/lease withdrawal, mode or owner replacement and disable. Hero
selection measures the sampled container rather than the central-only path.
Stopped settings
hooks neither derive configuration nor project presentation.
Leased Shop, Shop Stats and Recent Purchases edits also permit shop presentation
in hideout. They do not enable notification delivery there; the separate Item
Notifications sample lease retains that preview behavior. Ending the shop lease
releases native purchase styles and owned filter controls through the ordinary hideout gate.
Shop and Recent Purchases selections also create a stable example list beside
the native history, using existing catalog item names and images. A scoped class
hides native history only during that preview; real rows stay engine-owned and
are still observed normally. Selection withdrawal, source replacement and disable
remove the example list with the other owned shop controls. The native shop
stylesheet explicitly restores recent-purchase icon visibility because current
native item components collapse the generic `mod_icon` class.

The HUD poll retries a missing native shop panel at a bounded interval instead
of walking the full HUD on every tick. The existing `engine:shop_opened` signal
retries discovery on the next poll; periodic retry remains the fallback when
that event arrives before native layout or is unavailable. Once found, the
purchase container is resolved directly under its native panel.

Scoreboard positioning reads the current state through
`QOL.core.hud.isScoreboardOpen`. Default appearance releases code overrides back
to CSS; nondefault scales compose the active shop and scoreboard CSS baselines.
Native feedback transforms remain engine-owned. The manifest observes the existing
ultimate-cooldown, objective-map and urn settings through canonical shared config
inputs when positioning notifications; it does not write those owners' panels.
Shared root classes are projected by the core HUD owner from the complete config.

`tests/recent_purchases_owner.test.js` exercises living replacement, recycled rows,
independent filters, shared geometry, default restoration and failed-write retry;
`tests/recent_purchases_lifecycle.test.js` retains history, hideout and missing-source
regressions. Native rendering and reported client stutter
require client evidence separate from Node lifecycle checks.
