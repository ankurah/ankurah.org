# API and Crates

Start with the main crate, then add the storage engine and connector your
node uses. A server using Sled and WebSockets needs these dependencies.

```toml
[dependencies]
ankurah = { version = "0.10", features = ["derive"] }
ankurah-storage-sled = "0.10"
ankurah-websocket-server = "0.10"
```

- **[`ankurah`](https://docs.rs/ankurah)** -- the main API crate. Re-exports
  `Node`, contexts, transactions, queries, and core types. With
  `features = ["derive"]`, it also re-exports `#[derive(Component)]` and the
  derive/query macros used throughout this book.

The workspace splits into focused crates underneath; you will mostly meet
them in error messages and Cargo trees rather than importing them directly:

| Crate | What it is |
|-------|------------|
| [`ankurah-core`](https://docs.rs/ankurah-core) | The engine: entities, transactions, the event DAG, policy, reactor |
| [`ankql`](https://docs.rs/ankql) | The query language: parser and AST for predicates, `ORDER BY`, `LIMIT` |
| [`ankurah-core-types`](https://docs.rs/ankurah-core-types) | Shared component, property and reference types |
| [`ankurah-stream`](https://docs.rs/ankurah-stream) | [Streaming entity graphs](../guides/streams.md) without a node |
| [`ankurah-evpack`](https://docs.rs/ankurah-evpack) | Portable packs of events, including component definitions |
| [`ankurah-digest-tree`](https://docs.rs/ankurah-digest-tree) | [Digest trees](../digest-tree/index.md) for comparing ordered data |
| [`ankurah-signals`](https://docs.rs/ankurah-signals) | [Standalone signals and observers](../signals.md) |
| [`ankurah-proto`](https://docs.rs/ankurah-proto) | Wire and storage data types: events, clocks, ids, attestations |
| [`ankurah-derive`](https://docs.rs/ankurah-derive) | The `#[derive(Component)]` macro |

Storage engines and connectors are separate crates so applications only
compile what they use:

| Crate | Role |
|-------|------|
| [`ankurah-storage-sled`](https://docs.rs/ankurah-storage-sled) | Embedded native key-value storage; the current starter templates default to it |
| [`ankurah-storage-sqlite`](https://docs.rs/ankurah-storage-sqlite) | Single-file SQL storage (native, including mobile) |
| [`ankurah-storage-postgres`](https://docs.rs/ankurah-storage-postgres) | PostgreSQL-backed storage for server deployments |
| [`ankurah-storage-indexeddb-wasm`](https://docs.rs/ankurah-storage-indexeddb-wasm) | Browser storage for WASM nodes |
| [`ankurah-websocket-server`](https://docs.rs/ankurah-websocket-server) | WebSocket server connector |
| [`ankurah-websocket-client`](https://docs.rs/ankurah-websocket-client) | WebSocket client connector (native) |
| [`ankurah-websocket-client-wasm`](https://docs.rs/ankurah-websocket-client-wasm) | WebSocket client connector (browser) |
| [`ankurah-jwt-auth`](https://docs.rs/ankurah-jwt-auth) | JWT-based policy agent extension |

Ankurah is beta software and its extension crates may publish on a different
cadence. Check compatible versions in the selected crate's dependency list before combining releases.

Explore [the ecosystem map](/ecosystem/) to see what each crate provides
and which projects use it. For the design of the engine, see
[Architecture](../architecture.md) and [Storage Engines](../internals/storage-engines.md).
