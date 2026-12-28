# Rank and Statlocker

[HUD rank](../../panorama/scripts/manifests/ql_showrank/manifest.js) tracks
team cards and Escape Menu player entries. Revalidate membership, name and
hero even on a living handle. Clear owned images, classes and hidden account
values on retirement. Escape uses XML children. The top bar owns two
images per active player and keeps account IDs in memory.

Scoreboard probes dispatch `Activated` serially. The [card companion](../../panorama/scripts/features/ql_feat_showrank_card.js)
must correlate `qol_sr_probe_token` with `qol_sr_probe_result_token`,
including late account binding and a card that populates without onload.
Reject mismatched heroes and replaced rows. Abort on scoreboard close,
hideout or shutdown. Pause for QOLLOCK settings without taking input focus.

Publication escapes separators and percent signs. Conflicting accounts for
one name remain ambiguous. Check both name and hero when available. Rank
images use the Deadlock API and send the account ID. Team-average preview
uses local samples. Verify actual remote loading and card reuse in the client.

The [profile page](../../panorama/scripts/ql_profile_statlocker.js) and
[profile card](../../panorama/scripts/ql_profile_card_statlocker.js)
have their own utility context. Statlocker buttons follow the current
`coreRating` rows and published toggle. Validate the viewed account again
on activation. A blank or vanished canonical binding cannot authorize
falling back to another player. Handle Steam `[U:1:…]` and numeric labels
through the shared parser. See [rank tests](../../tests/clean/showrank_owner.test.js).
