# Rank and Statlocker

[HUD rank](../../panorama/scripts/manifests/ql_showrank/manifest.js) tracks
team cards (via shared `QOL.core.hud.getTopBarRosters`) and Escape Menu player
entries. [Match ranks](../../panorama/scripts/manifests/ql_showrank/match_ranks.js)
reads accounts and ranked tiers from a hidden native `CitadelHudRankedPlayerSummary`
(stripping its 3D `HeroScenePanelBacker`, bounding rebuilds on placeholder names
and dropping the summary once all players resolve). Revalidate membership, name
and hero even on a living handle. Clear owned images, native badge boxes,
classes and hidden account values on retirement. Escape and profile cards use
XML badge children (`RankPredictionBadgeGame`, `QOLProfileCardRankGame`),
team averages live inline under `TopBar` in `hud.xml`, and TopBar player rows
mount `RankPredictionBadgeTopBarGame` + `CitadelRankedBadgeMini` dynamically in
JS without restoring deleted TopBar XML overrides.

Scoreboard probes wait for `match_ranks` to settle before dispatching
`Activated` serially. The [card companion](../../panorama/scripts/features/ql_feat_showrank_card.js)
must correlate `qol_sr_probe_token` with `qol_sr_probe_result_token`,
including late account binding and a card that populates without onload.
Reject mismatched heroes and replaced rows. Abort on scoreboard close,
hideout or shutdown. Pause for QOLLOCK settings without taking input focus.

Publication escapes separators and percent signs and skips unchanged
`qol_sr_game_ranks` writes. Conflicting accounts for one name remain ambiguous.
Check both name and hero when available. Native `CitadelRankedBadgeMini` badges
take precedence via `QOL_UTILS.PaintRankBadge`; unranked or unavailable slots
fall back to remote Deadlock API rank images. Team-average badges account for
swapped team sides (`TeamFriendly.enemy`), and preview uses local samples.

The [profile page](../../panorama/scripts/ql_profile_statlocker.js) and
[profile card](../../panorama/scripts/ql_profile_card_statlocker.js)
have their own utility context. Statlocker buttons follow the current
`coreRating` rows and published toggle. Validate the viewed account again
on activation. A blank or vanished canonical binding cannot authorize
falling back to another player. Handle Steam `[U:1:…]` and numeric labels
through the shared parser. See [rank tests](../../tests/clean/showrank_owner.test.js)
and [native rank tests](../../tests/clean/showrank_native_ranks.test.js).
