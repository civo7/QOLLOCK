### Changes
-

### Verification
- `npm test` — pass
- `npm run check:pr:perf` — 0 lifecycle failures (`nodes` %, `lookups` %, `GetParent` %, `IsValid` %)
- Replay VProf JS benchmark vs `origin/main` (`USER_FULL`, `replays/141230379` — required for perf/HUD/scheduler changes; delete table if N/A):

| VProf JS | `origin/main` | PR | Delta |
|---|---:|---:|---:|
| avg | ms | ms | % |
| active avg | ms | ms | % |
| p99 | ms | ms | % |
| max1s p95 | ms | ms | % |

- Live client check: <!-- tested scenes, or "pending maintainer client check" -->
