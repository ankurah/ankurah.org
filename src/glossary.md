# Glossary

This glossary defines key terms and concepts used throughout Ankurah.

## Core Concepts

### Component

A set of properties and the entities that belong to it. Each component has
a `ComponentId`. An entity can belong to several components at once.

### Model

An owned representation of data. A [component struct](models.md) such as
`Album` holds the fields of one component. An `EntitySnapshot` holds the
memberships and recorded values of a whole entity.

<pre><code class="language-rust ignore" transclude="example/entity-access/src/main.rs#album">#[derive(Component, Debug)]
pub struct Album {
    name: String,
    artist: String,
    year: i32,
}</code></pre>

### Collection

Earlier versions used collections to group entities by a single model.
In 0.10 a query can require several component memberships on one entity.

### Entity

A single identity (`EntityId`) with component memberships and property
values. Adding another component to an album leaves its identity unchanged.

### Projection

The type you request in a [context read](queries/index.md). For example,
`Album` selects an `AlbumView`, `Entity` selects an `EntityView`, and
`(Album, Entity)` selects both views of the same entity.

### View

A read-only handle to an entity. A component view such as `AlbumView`
provides typed getters. `EntityView` reads properties across the entity
by ID. [Querying Data](queries/index.md) shows how to request either
kind or a tuple of views.

### Mutable

A transaction-bound handle for editing an entity. The generated
`AlbumMut` exposes the operations of each album field's backend.

<pre><code class="language-rust ignore" transclude="example/entity-access/src/main.rs#update-album">let trx = ctx.begin();
let edit = album.edit(&amp;trx)?;
edit.name()?.replace(&quot;Purple Rain (Deluxe)&quot;)?;
edit.year()?.set(&amp;2017)?;
trx.commit().await?;</code></pre>

### Event

An immutable change to one entity. The first event, called **genesis**,
records its creation. Updates name their entity and their immediate
predecessors. Each event includes its operations, nonce, timestamp and
author field. Its [identifier](#entity-and-event-ids) is a content hash.

## Infrastructure

### Node

A participant in the Ankurah network. Nodes can be servers, clients, or peers. Each node has:

- A storage backend
- A policy agent (for permissions)
- Connection handlers
- A reactor for subscriptions

### NodeId (0.10)

The public Ed25519 key identifying a Node to peers. The default constructors
persist its keypair in the storage engine, so reopening preserves identity.
Possession of the private key is proved during connection setup; authorization
remains the policy agent's responsibility. See [Node Identity and Reset](guides/node-lifecycle.md).

### NodeEpoch (0.10)

A process-local identity for one constructed Node's entities and catalog
bindings. Every new Node gets a fresh epoch, including one reopening the same
stored key. It prevents objects belonging to an old incarnation from being
used with a successor. It is not a network identity or storage cursor.

### ConnectionId (0.10)

A local identifier for one peer connection. Several connections may present the
same NodeId; connection-scoped work is released when its own connection ends.

### Storage Engine

A means of storing and retrieving state and events. The current repository ships four implementations:

- **Sled**: Embedded native key-value storage
- **SQLite**: Embedded relational storage
- **Postgres**: Client/server relational storage
- **IndexedDB**: Browser storage for WASM clients

Ankurah is beta software, so do not assume identical feature maturity across all four engines without checking the backend-specific tests.

### Storage Collection

Older releases grouped stored entities by collection. In 0.10, storage
tracks an entity's component memberships and uses property IDs for its fields.

## Digest Trees (0.10)

See [Digest Trees](digest-tree/index.md) for how Nodes maintain trees and
use them to synchronize query results.

### Member

One item an owner includes in a digest tree. It supplies a member ID, values
for the tree's key specification, and a payload. The generic crate does not
decide membership or require members to be Ankurah entities.

### Key and Address

A member's key encodes its ordered property values under a `KeySpec`. Its
address combines the key and member ID with framing. Addresses sort by key,
then by ID bytes, so equal keys do not make two members indistinguishable.

### Digest

A count and a group sum derived from a set of members' keys, IDs and payload
digest bytes. Matching digests let comparison skip a span, subject to the
chosen group's collision-resistance assumptions.

### Span

A range of encoded member addresses. A key range names bounds in property
values and is lowered into a span using the tree's key specification.

### Digest Tree View

A read-only handle to a tree restricted to some spans. `DigestTreeView` is
live, with a consistent state per read or stream batch. It is distinct from
a model's generated entity View and does not freeze a whole query snapshot.

### Page

An answer to a digest-tree comparison read: either span digests one level
down or the members within the requested span. A page is built from tree
records when requested; it is not a persistent storage page.

### Tree Record

One key/value item kept by a digest tree's Store. The Rust type is `Row`:
metadata, a tree node's digest and branching information, or a member's
payload and digest element. It is not the canonical record of an entity.

### Tree Node

A branching point or terminal bucket in the digest tree's trie. It describes
members beneath it. An Ankurah Node, by contrast, is a network participant.

### Selection

A predicate together with optional ordering and limit. A resolved Selection
identifies properties by their resolved IDs. TreeManager currently looks up
exact Selections and maintains their result membership, including `LIMIT`.
A limited tree holds the selected prefix; incremental maintenance checks
changed IDs and queries a strict suffix only when it needs to refill a gap.

### TreeManager

The Node-owned component that opens and retains trees for exact Selections
and reconciles their membership with canonical entity state. Its bounded
strong LRU retains recent trees; its weak registry also finds trees kept
alive by callers, views or streams.

### State Cursor

An opaque, storage-local token describing a validated canonical-state read
boundary. A tree persists its cursor with its derived records so it can
recover changes after restart. It is not a causal clock or peer inventory,
and its bytes must not be compared as sequence numbers.

### Write-behind

Deferred persistence of maintained tree records. Canonical entity state is
already durable; the tree's records, member lookup, generation log and cursor
flush atomically later. The default is 1,024 changed entities or 250 ms after
a maintained batch. See [Node Lifecycle](digest-tree/node-lifecycle.md).

### KnownState

The digest of a requester's authorized, locally known query members. Fetch
and subscription requests send it with a key specification instead of a full
`known_matches` inventory. Matching target digests skip comparison and repair.

### Capture

A fixed, authorized tree version retained for one query comparison. Ordinary
managed trees remain live; a capture reads its older version through short
storage snapshots and retained before-images. It has a bounded lifetime and
can require a restart when its history is no longer available.

### Before-image

A tree record's value immediately before a write, including a marker for an
absent record. The adapter saves bounded before-images atomically with tree
generations so captures can reconstruct their durable base. These are derived
tree records, not copies of entity history.

### Comparison Target

The peer's captured query answer, identified by a comparison ID, key
specification and digest. It defines which entity heads the requester must
cover; the peer may have advanced since it captured this answer.

### Repair

State or causal events delivered to reconcile an entity discovered during
comparison. Node sends bounded repairs through the existing peer update
channel. A comparison page identifies work; it does not itself contain a
complete entity state.

### Coverage

Having a captured entity head, or a causal descendant of that head, in local
canonical state. A newer descendant already includes the captured changes;
a concurrent head needs event repair. Query comparison finishes when it
covers the target, without discarding extra local state. See
[Query Synchronization](digest-tree/query-sync.md).

### Directional Replication Interest

A receiver's instruction to maintain one Selection from a particular durable
source, under its current credentials. The reverse direction is configured
independently and may select different entities. A `Replication` handle keeps
the interest active; accepted history remains after the last handle is dropped.

### CaughtUp

The `ReplicationState` reporting that a completed source capture is covered
by event history committed through the local StorageEngine. It permits extra
local entities and newer descendants, and does not cover later source changes. See
[Durable Replication](digest-tree/durable-replication.md#caught-up-to-which-version).

## Operations

### Transaction

A local unit of work that groups creates and edits. Each entity has a
working copy in the transaction. [Writing Data and Transactions](transactions.md)
covers commit, rollback and errors.

### Subscription

A registration for future changes. An application can subscribe to a
[live query or an entity](reactivity/index.md). Keep the returned guard
alive to continue receiving callbacks.

## Event Sourcing Terms

### Entity and event IDs

An `EventId` is a 256-bit content hash. In 0.10, an entity's `EntityId`
equals the ID of its genesis event. The creating node supplies a fresh
nonce, so two creations with identical fields have different IDs. Later
updates have their own event IDs and preserve the original entity ID.

### ULID

A 128-bit identifier used for entity IDs before 0.10. Its embedded
timestamp allowed lexicographic sorting by creation time. See
[Upgrading to 0.10](guides/upgrading.md) if your application depended on
that representation.

### DAG (Directed Acyclic Graph)

The structure formed by events and their precursor relationships. The DAG enables:

- Per-entity causal comparison and merge ordering
- Conflict detection
- Efficient synchronization

### Lineage

The causal event history that led to an entity's current state, including branches and merges. Used for:

- Audit trails
- Conflict resolution
- Replication

### Head

The most recent event or concurrent events in an entity's DAG. Nodes track the head as a set because concurrent branches may produce more than one tip.

## Reactivity

### Signal

An observable value that notifies subscribers when it changes. Ankurah's signal system is inspired by SolidJS and enables reactive UIs.

### Reactor

A per-node component that matches applied entity changes against registered query predicates and updates live-query result sets. The signal/observer layer, rather than the reactor itself, tracks component dependencies and derived values.

### Live Query

A query that automatically updates when the underlying data changes. Implemented using subscriptions and the reactor.

## Policy & Security

### Policy Agent

A component that authenticates peer requests and controls access to reads and writes. Agents decide:

- Can a node read an entity?
- Can a node modify an entity?
- Can a node subscribe to a collection?

### Context

A wrapper around a Node that includes user/session information (ContextData). Operations performed through a Context are subject to policy checks.

```rust,ignore
let context = node.context(user_data)?;
let trx = context.begin();
let album = trx.create(&Album { /* ... */ }).await?;
trx.commit().await?;
```

## Additional Resources

- See [What is Ankurah?](what-is-ankurah.md) for a high-level overview
- Check [Architecture](architecture.md) for how these concepts fit together
- Visit [Examples](examples.md) for practical usage
