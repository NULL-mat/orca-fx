# NOTICE

**FX for Orca** (product alias **Orca FX**, repository `NULL-mat/orca-fx`)
Copyright (c) 2026 NULL-mat

FX for Orca is developed and maintained by **NULL-mat**.

## Third-party components

FX for Orca includes a read-only Antigravity database parser derived from
[Agy Powertools](https://github.com/WhiteBr1ck/agy-powertools),
Copyright (c) 2026 WhiteBr1ck and contributors, licensed under the MIT License.

- `src/vendor/database.mjs`
- `src/vendor/protobuf.mjs`
- `src/vendor/database.d.mts`

The parser only reads local SQLite databases; every database is opened with
`PRAGMA query_only=ON`.

## License

FX for Orca and the third-party component above are distributed under the MIT
License. See [LICENSE](LICENSE) for the full text.
