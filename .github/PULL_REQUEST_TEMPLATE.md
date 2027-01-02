## Summary
What changed and why (1–3 bullets):
-

## Mandatory Offline Verification (`npm run check:pr`)
- [ ] `npm test` passed
- [ ] `node scripts/check_pr.js --perf-only --base origin/main` passed (table pasted below)

```markdown
<!-- Paste `npm run check:pr:perf` table here -->
```

## Client / VProfLite Verification
For HUD, CSS, scheduler, CEF, or visual changes, run the VProfLite replay benchmark (see `CONTRIBUTING.md`) or explicitly mark **pending maintainer client check**:
- [ ] Offline only — **pending maintainer client check**
- [ ] Verified in Deadlock client (build / resolution / replay):

```markdown
<!-- Optional: paste `node tools/bench/evaluate.cjs` output here -->
```

## Remaining Checks / Approval Gates
- Persistent default, version, schema, wire-format, or update-marker changes? (`No` / `Yes — approved`)
- Pending client visual/FPS checks:
