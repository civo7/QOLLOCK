# Maintainer releases

## Publish a prepared release

1. Agree any package, schema or public marker change separately. Set
   `QOL_UPDATE_MARKER` in [the checker](../panorama/scripts/ql_update_checker.js)
   before building. Run [offline checks](TESTING.md), [build](../build_mod/README.md)
   and complete the [client checklist](TEST_CHECKLIST.md) on that exact bundle.
   Tag the matching source commit. ZIP validation cannot establish provenance.
2. Choose **one** publication route. Include `LICENSE`, `NOTICE`,
   `THIRD_PARTY_NOTICES.md` and any other required attribution.
   - **Local ZIP** — attach option 3's archive and notes to the tagged
     GitHub draft and publish it directly.
   - **Prepared VPKs** — attach raw VPKs to the draft, including `_dir.vpk`
     and every numbered archive for split bundles. Use a `vX.Y.Z` tag matching
     `package.json`. [Publish prepared release](../.github/workflows/release.yml)
     tests tagged sources, [checks headers and ZIP integrity](../scripts/validate_release.py),
     uploads `QOL-Lock-<version without dots>.zip` and **publishes** the draft.
     It rejects published releases and never compiles.
3. Distribute the same ZIP on Discord and [GameBanana](https://gamebanana.com/mods/updates/650634).
   Only after downloads work, publish the matching marker in
   [qollock-updates](https://github.com/Predi-i/qollock-updates) using
   **Publish QOLLOCK update marker** with Dry run off. Packaging leaves
   the public marker unchanged.

## Native review automation

For sync, pending files and validation use [the update audit](GAME_UPDATE_AUDIT.md).
The following integrations are independent of release publication.

- [Notifications](../scripts/notify_native_update.py) use the repository
  secret `DISCORD_DEV_WEBHOOK_URL`. The sender checks channel
  `1504149536891867207` and permits role `1558343429077868645`. Keep the URL
  private. Missing or failed delivery leaves the review available. Subsequent
  runs retry unacknowledged notifications. The [webhook test](../.github/workflows/discord-test.yml)
  sends a real role mention and verifies the returned message and channel.
- [Optional Worker](../tools/updater/worker.mjs) checks every ten minutes.
  Publish `upstream.json` and `native-update.yml` on the default branch first.
  Start a new deployment with `ENABLED=false`. Configure `STATE_KV` and
  a `GITHUB_PAT` secret for repository read and workflow dispatch. Test the
  scheduled handler remotely with `VERIFY_ONLY=true` for read-only preflight.
  Public HTTP only reports readiness. Clear verify-only and enable after
  preflight. The Worker waits for workflow results and backs off after failure.

Local tests neither deploy these services nor confirm live delivery.
