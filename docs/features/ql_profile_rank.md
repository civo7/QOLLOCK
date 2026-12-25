# Rank and Statlocker profile owners

The HUD owners are [ql_showrank](../../panorama/scripts/manifests/ql_showrank/manifest.js)
and [ql_statlocker](../../panorama/scripts/manifests/ql_statlocker/manifest.js).
They use their existing persisted toggles. The profile page and profile card
companions are separate native script contexts: their own scripts load with
`ql_utils.js`, without the HUD core or feature registry;
their existing profile tools remain available independently of those HUD toggles.
The active includes and QOL account bindings are in `citadel_db_page_profile.xml`
and `profile_card.xml`.

## Rank discovery and publication

Accounts and ranks come first from Deadlock itself.
[match_ranks.js](../../panorama/scripts/manifests/ql_showrank/match_ranks.js) creates
a hidden `CitadelHudRankedPlayerSummary` under the TopBar and reads each player's
account, name and rank from it. A name identifies a player only when it is unique in
that summary and on the surface that shows it; panel order is never evidence. A name
Steam has not loaded (`#` or `...`) never updates in an existing summary, so a new one
is made with a growing wait. The summary is deleted once every shown name has an
account, or ten minutes after the last new name. The HUD poll drives all of this.

A known rank is drawn by the native `CitadelRankedBadgeMini` control in the `...Game`
boxes and requests nothing. Its scale is inline because stock scales the control to 25%
and a class cannot override that. `PaintRankBadge` in `ql_utils.js` places the numeral.

The summary carries ranks in ranked matches only. In unranked ones it still gives every
account, so no card is opened, but all badges and averages are remote images.
Without a rank from the game, HUD and profile-card images use the Deadlock API
`/v1/players/{account_id}/rank/image?format=webp` endpoint, as the profile page always
does. Its badge reflects the latest ranked match rather than a prediction; the former
`rank-predict/image` route is a deprecated alias. Rank-image loading remains native and
asynchronous.
Team Average Rank sits below Show Player Ranks in HUD → Top Bar. The master
toggle enables rank collection. The individual Top Bar and Team Average Rank
toggles control their respective badges independently. Each average is computed from
the game's ranks. If one of the six is unknown, that badge uses the API's
`/v1/players/rank/image` endpoint with the sorted team roster; the API averages the
accounts for which it has ranked data. Both refresh when the roster changes, and the
mod hides both averages while either roster is incomplete. `TeamFriendly` is always
team 1: Deadlock gives it the class `enemy` and draws it on the right for a player of
team 2, so the averages follow that class.
Customize → Team Average Rank moves and scales both badges as a pair relative
to the Top Bar. Enabling that surface in the selected draft previews local
images without opening player cards or requesting rank images.

Show Rank reads the current TopBar roster through the native team/player
containers and discovers escape-menu `CitadelPlayersListEntry` panels under
`PlayersList`. Each native source has private identity, presentation and resolver
state. A living handle does not preserve its account when its player identity or
native membership changes. The XML badge panels belong to the layout: retirement
clears QOL images, visibility classes and hidden account labels rather than
deleting those panels.

Rows the summary cannot settle, such as equal names, fall back to profile cards.
Opening the scoreboard then starts serialized probes through the existing native
`Activated` call, but only once the summary has settled: every name was loaded, it could
not be created, or two seconds passed. There is one managed deferred HUD probe at a time. Native
row replacement, identity changes, scoreboard closure, hideout entry and feature
shutdown invalidate outstanding work. Missing identities remain retryable;
failed activation and expired probes retain the existing failed-row sentinel.
Opening QOLLOCK settings pauses probing and retires any in-flight probe without
dismissing menus or dropping input focus. Pending rows can retry after settings
close. Rank image requests send the account ID to Deadlock API.

The document also carries `qol_sr_game_rank_<account>` (`rank.subRank`) for the accounts
on screen, listed in `qol_sr_game_ranks`. The profile card shows such a rank without a
request. For any other player it requests the image only after 0.3 seconds on the same
account, so passing over a list of names loads nothing.

The HUD updates its account index and the document's hero and escaped player
name publications when the resolved rows change. Player-name keys escape
percent signs and list separators before publication. Conflicting accounts for
one name remain ambiguous, including three or more duplicates. TopBar uses the
current roster identity and checks both fields when available. It can use a
player name when its hidden hero binding is empty.

Probe correlation uses temporary document attributes: `qol_sr_probe_token` and
`qol_sr_probe_result_token`, alongside the existing probe name, hero, account and
fill attributes. The profile-card script captures the active request when its
context is created. It publishes from the card's account owner at startup or
onload and briefly retries a late binding. The HUD waits for that token's result
on the bridge, even if the card populates without onload. A populated card hero
must match the requested hero when both are available. A retained card from
another request cannot publish an account into the current row. These
attributes are ephemeral runtime state.

## Statlocker and profile companions

The HUD Statlocker manifest publishes its toggle on the shared document. The
profile-page script discovers native hero-row `coreRating` sources within the
active profile and owns each STAT button, label and activation handler. Departed
sources retire their buttons. Activation verifies the setting, active page and
current source, then reads the viewed profile's canonical account binding.

Canonical QOL profile account bindings take precedence, including a blank
binding while native data is loading. A known profile binding that disappears
also fails closed. Older account lookup fallbacks are retained only where there
is no authoritative profile binding. The shared account parser supports the
verified Steam `[U:1:<account>]` representation as well as the existing punctuated
numeric labels; invalid Steam tags and oversized account IDs are rejected.

The profile-page companion owns the friend rank image, tools visibility class
and Statlocker activation handler. It refreshes native source generations and
reads the current account at click time. Inactive pages hide tools and reject
activation; destroyed contexts stop scheduled work. The card companion owns its
link, account label and rank badge, with bounded initial retries. Retained cards
refresh through hover, click or the existing onload callback. Automated card
probes resolve identity without loading the card's rank image. The same-context
`$.RefreshStatlockerProfileCard` hook starts one bounded retry chain and is called
by the rank onload bridge; it is not a HUD global.

## Verification

`tests/showrank_native_ranks.test.js` plays whole matches with a filled summary: no
opened cards and no remote images for ranked, uniquely named players, side swaps,
equal names, late names and reused seats. `tests/showrank_match_ranks.test.js` covers
the summary's renewal and matching, and `tests/profile_card_rank.test.js` the card.
`tests/profile_rank_owners.test.js` drives production HUD lifecycle and separate
profile/card isolates. It covers identity changes, living replacement, duplicate
names, escaped names, late and stale callbacks, publication without onload,
canonical loading states, partial native writes, owned-button deletion, reactive
gating and bounded card work. Helper API and safety regressions check the shared
parser/helper boundary.

After maintainer compilation/repacking, verify that ranks appear at match start without
opening the scoreboard, the size and numeral position of the native badges on all four
surfaces, and that the averages change places when the player joins the other team. Also
verify native scoreboard activation and
dismissal, card context attachment at script initialization, per-probe card
creation/reuse, late account binding, remote rank image loading, profile navigation
and Statlocker links. Verify the team-average and card badge positions with the
scoreboard and the player context menu open. A reused card JS context belonging to an earlier probe
fails closed; client behavior must establish whether fresh context creation is
available for subsequent probes. Simulator results do not establish rendering,
native input/focus behavior, remote availability or FPS.
