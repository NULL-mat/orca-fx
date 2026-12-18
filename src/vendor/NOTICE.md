# Vendored Antigravity database parser

`database.mjs` and `protobuf.mjs` are copied from
[agy-powertools](https://github.com/WhiteBr1ck/agy-powertools) (MIT), which
parses Antigravity's local conversation SQLite databases.

They are read-only: every database is opened with `PRAGMA query_only=ON`;
WAL staging files, when needed, live in the OS temp directory.

The MIT terms are in the public Orca FX repository:
https://github.com/NULL-mat/orca-fx/blob/main/LICENSE
