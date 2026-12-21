# Design Goals

Ankurah lets applications share data definitions, read and edit locally,
and respond to changes from peers. These goals guide the design of the
application API and the storage engine.

## Schema / UX

### Component definitions

Define each component once in Rust. The derive supplies typed views and
editing handles. A browser app can use generated TypeScript bindings for
the same component.

<pre><code class="language-rust ignore" transclude="example/entity-access/src/main.rs#album">#[derive(Component, Debug)]
pub struct Album {
    name: String,
    artist: String,
    year: i32,
}</code></pre>

Here the writer creates one album. Other parts of the application can
[add a review or query both components](models.md) using the same ID.

<pre><code class="language-rust ignore" transclude="example/entity-access/src/main.rs#create-album">let trx = ctx.begin();
let album = trx
    .create(&amp;Album {
        name: &quot;Parade&quot;.into(),
        artist: &quot;Prince&quot;.into(),
        year: 1986,
    })
    .await?;
let album_id = album.id();
trx.commit().await?;</code></pre>

## Observability

### Track reads

When a screen reads a query or a property, the UI can track those reads
and refresh the part that changed. [Ankurah Signals](signals.md) provides
the tools to track dependencies and derive values. The book shows how to
connect them to [React](reactivity/react.md) and [Leptos](reactivity/leptos.md).

## Storage and State Management

### Multiple Backing Stores

The repository currently implements:

- **Sled** for embedded native key-value storage
- **SQLite** for embedded relational storage
- **Postgres** for client/server relational storage
- **IndexedDB** for browser/WASM storage

Ankurah is beta software. These are real implementations, not a promise that every backend has identical production maturity or feature coverage.

### Event Sourcing

Changes are committed as immutable events. An event carries per-backend operation diffs and a clock containing its parent event IDs:

- **Content identity**: An `EventId` is a 256-bit content hash of the event
- **Immutable History**: Events are immutable (with future considerations for compaction and data-retention requirements)
- **Current State**: The present state of an entity is maintained per node, including the head of its event DAG
- **Version Tracking**: Nodes causally compare known entity versions and track
  the current local head

### Entity and Event IDs

- The ID of the genesis event gives the entity a stable identity.
- A fresh nonce distinguishes independent creations even when their values match.
- Update events include the entity ID and their parent clock. Each has its own content-derived ID.

**Future Considerations:**

- Compact long event histories while preserving convergence and retention guarantees
- Harden peer validation and resource limits for adversarial environments
- Define explicit audit/export and deletion semantics above the immutable event layer

## Development Milestones

### Major Milestone 1 - Current beta foundation

Core functionality for early adopters:

- ✅ Working event-sourced model and query layer with off-the-shelf storage engines
- ✅ Rust structs for data modeling
- ✅ Signals pattern for notifications
- ✅ WASM Bindings for client-side use
- ✅ WebSocket server and client
- ✅ Maintained React bindings and React/WASM template
- ✅ Basic included data-types: CRDT text (yrs crate) and primitive types
- ✅ Sled, SQLite, Postgres, and browser IndexedDB storage implementations
- ✅ Basic single-field queries
- ✅ Multi-field queries
- ✅ Robust recursive query AST for declarative queries

### Major Milestone 2 - Stuff we need, but can live without for a bit

Enhanced functionality and possible future work (not release commitments):

- Additional distributed storage engines
- Reliable replay of writes committed while disconnected (coming soon;
  [#195](https://github.com/ankurah/ankurah/issues/195))
- Broader stale-cache reconciliation research
  ([#115](https://github.com/ankurah/ankurah/issues/115))
- Unified ingest and missing-ancestor replay
  ([#268](https://github.com/ankurah/ankurah/issues/268))
- Validated multi-durable deployments (coming soon; schema-registration
  propagation blocker: [#309](https://github.com/ankurah/ankurah/issues/309))
- Iroh peer-to-peer connector (coming soon;
  [#341](https://github.com/ankurah/ankurah/pull/341))
- Graph Functionality
- User-definable data types
- Advanced indexing strategies
- Query optimization
- Performance profiling tools

### Major Milestone 3 - Maybe someday...

Future aspirations:

- **Portable cryptographic identities**: User identities that work across nodes
- **E2EE (End-to-End Encryption)**: Privacy-preserving data synchronization
- **Hypergraph functionality**: More complex relationship modeling
- **CRDT compaction**: Efficient storage of long operation histories
- **Byzantine fault tolerance**: Security against malicious nodes

## Design Philosophy

Ankurah prioritizes:

1. **Developer Experience**: Easy to learn, hard to misuse
2. **Type Safety**: Compile-time guarantees where possible
3. **Flexibility**: Support various storage backends and use cases
4. **Performance**: Efficient synchronization and querying
5. **Scalability**: From embedded devices to large distributed systems

## Inspirations

Ankurah draws inspiration from:

- **Event Sourcing**: CQRS, Event Store
- **Reactive Programming**: SolidJS signals, MobX
- **ActiveRecord**: Ruby on Rails, Ecto (Elixir)
- **Distributed Systems**: CRDTs, operational transformation
- **Modern Databases**: Postgres, TiKV, FaunaDB

## Contributing

We welcome contributions! Join the discussion:

- [GitHub Repository](https://github.com/ankurah/ankurah)
- [Discord Server](https://discord.gg/XMUUxsbT5S)

Help shape the future of Ankurah by:

- Reporting bugs and suggesting features
- Improving documentation
- Contributing code
- Building example applications
- Sharing your use cases
