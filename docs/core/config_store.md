# HUD configuration

[ql_config_store.js](../../panorama/scripts/core/ql_config_store.js) exposes
`QOL.core.ConfigStore`. Every feature reads the **same flat object**.
`ConfigAdapter` is a compatibility export of `loadFromFlat` and `exportToFlat`
in that file. Feature IDs route notifications, not read access.

- Defaults seed lazily because the store loads before the default catalog.
  Schema registration subscribes enable keys, setting keys and multitoggle
  option keys. Multiple features can subscribe to the same key.
- `ctx.config.view()` returns the live object. Treat it as read-only.
  `all()` and `exportToFlat()` copy it shallowly. Reading an undeclared key
  can work while its changes never reach your hook. Register every dependency.
- `set` converts booleans to numeric 0/1, uses catalog normalization where
  available and suppresses `Object.is`-equal writes. This is a trusted internal
  API. It does not enforce a whitelist or persist settings to disk.
- `loadFromFlat` patches supplied fields, ignoring `DEFAULT_HERO` and filling
  missing digit scales from legacy `AMMO_PANEL_SCALE`. Omitted keys remain.
  All writes precede notifications. Each affected feature receives one
  `config:changed` with the full `changes` map. `key` and `value` identify
  only the first entry. Read all inputs again when deriving state.

[ql_config.js](../../panorama/scripts/ql_config.js) owns compatibility and
normalization. Use `QOL.parseStoredConfig` for untrusted storage. It validates
the object/envelope, retains recognized settings and merges against defaults.
`QOL.safeParseConfig` is the HUD recovery path and can clear corrupt data.
Never use that recovery behavior to handle a failed asynchronous restore.
Preserve schema-aware language and compass migrations in the menu importer.

See [setting changes](../ADDING_SETTINGS.md), [live and durable writes](storage_bridge.md)
and [store regressions](../../tests/clean/config_store.test.js).
