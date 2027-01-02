# Settings localization

[English](../panorama/scripts/ql_settings_loc/ql_settings_loc_en.js) is the
identity map for shipped text including Dev screens. Keep punctuation,
Unicode and whitespace. Reuse an exact phrase or add English and Russian.
Missing or blank translations fall back to English. Keep Valve `#tokens`,
player names, external data and raw diagnostics separate.

[Theme](../panorama/scripts/ui/theme.js) owns `LocalizeSettingsText` in the
menu. Pass source keys to localized factories. Force localization for dynamic
statuses, overlays and tools to bypass the Presets exemption. Use
`QOL.ui.theme.FormatSettingsText(source, values)` for whole sentences.
Translate before one pass of named placeholder substitution. Arcade uses
the injected localizer. HUD globals are separate.

## Integrate reviewed translations

Update the [public checkout](https://github.com/Predi-i/QOLLOCK-translations)
explicitly after review. From QOLLOCK run

```sh
npm run translations:sync -- ../QOLLOCK-translations/locales --dry-run --json
```

- Compare incoming, runtime and `translations/import-baseline.json`. Without
  a baseline the importer bootstraps from local exchange snapshots. Unchanged
  incoming text cannot revert local corrections. Divergent edits block writes.
  Review before choosing `--resolve=local` or `--resolve=incoming`. Narrow
  input to one language when necessary.
- Remove `--dry-run` to apply. Review the dictionary and baseline together.
  Check repeat integration, regenerate local snapshots (`npm run translations:export`,
  `npm run translations:json:export -- --replace`, `npm run translations:context`)
  and run `npm test`. Only a subsequent maintainer build ships the changes.
- `translations:json:import` and `translations:import` are direct JSON/CSV
  overrides. Preview first. Use flat string keys, preserve placeholders,
  markup and CSV quoting. Duplicates and malformed inputs fail. Blanks keep
  existing text and retired keys are skipped.
- [Language mapping](../scripts/locales_helper.js) separates runtime and
  exchange codes. `zh-CN` takes precedence over old `zh`. Runtime `pt-br` uses
  `pt_br` filenames and `pt-BR` exchange. `by` maps to `be`. Unsupported
  languages stay external.

## Export and verify

[Public export](../.github/workflows/sync-translations.yml) runs on selected
main changes, daily or manually using `PUBLIC_REPO_PAT` with destination
Contents write. It preserves newer community values and exports website
context. Only propagate a local correction when the public value still matches
its ancestor. Keep `--replace` local. Reverse integration requires review.

[Context export](../scripts/export_translation_context.js) draws on the
settings source tree. Generic Settings breadcrumbs can cover unused keys.
Use the full project or context JSON for the website. Investigate unexpected
key loss before replacing prior context.

Run `npm run translations:missing -- --lang=ru` and `npm run translations:labels`.
Check proper names against `translations/intentional-names.json`. Test English,
Russian, accents and incomplete-locale fallback in Dev, Config and arcade.
Inspect actual fonts, clipping and switching in the client.
