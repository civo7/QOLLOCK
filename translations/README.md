# Translation exchange

[Review and integrate](../docs/LOCALIZATION.md) into [runtime dictionaries](../panorama/scripts/ql_settings_loc/).
Commit `import-baseline.json` with the translations it tracks. Keep intentional
proper names in `intentional-names.json`.

Regenerate the local BOM CSV, [flat JSON](locales/README.md) and website
breadcrumbs after source changes.

```sh
npm run translations:export
npm run translations:json:export -- --replace
npm run translations:context
```

Reserve `--replace` for these local snapshots. Public exports merge community edits.
