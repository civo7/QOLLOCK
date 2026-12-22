# Contributing to QOLLOCK

Use Node.js 24 and Python 3 (CI uses 3.12). From the repository root run
`npm ci` once, then `npm test`. An optional local hook installed by
`bash setup-hooks.sh` runs the same suite before each commit.

1. Find the [runtime owner](ARCHITECTURE.md) and follow the
   [project rules](AGENTS.md#code-quality). Panorama loads scripts through XML.
   Node runs the offline tools.
2. Reproduce the issue, change the owner and add a focused regression.
   Verify the [offline suite](docs/TESTING.md). Keep captures, credentials and
   build artifacts out of Git.
3. Describe the problem, changed behavior, evidence and remaining client checks.
   Agree new persistent defaults, contract changes and version changes separately
   with the maintainer. Update the [affected references](docs/README.md).

The maintainer [builds and repacks](build_mod/README.md) with Deadlock closed
and runs the [client checklist](docs/TEST_CHECKLIST.md). Agents must leave
compilation, VPKs, installation and publication to the maintainer.
