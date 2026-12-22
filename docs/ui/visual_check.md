# Dev → HUD settings walkthrough

Use Back, Next and Compare A/B on the repacked candidate. Read the values
on the card. X/Y change together. Positive Y moves several bars and ammo
up. Ammo changes both text scales because the old panel scale is a fallback.

**Test in game** hides the card and resumes play with the step active.
Open the shop, buy an item, move, reload, take damage or trigger a buff as
requested. Reopen settings to continue. Missing triggers or hideout restrictions
leave the case unverified. Check other healthbars and [edge cases](../TEST_CHECKLIST.md)
separately. The walkthrough never grades the result.

[visual_check.js](../../panorama/scripts/ui/visual_check.js) flushes real
pending edits, snapshots its own keys and restores them before each step.
It publishes temporary revisions without saving to CEF. Keep the bridge
and native Escape controls accessible when hiding menu siblings. Ordinary
close/resume, Stop and completion restore the baseline. A session watchdog
checks lost panels and reopening. Context destruction can prevent cleanup.
Verify the actual HUD returns to its prior layout and unrelated edits survive.
