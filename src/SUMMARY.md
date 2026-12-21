# Summary

[What is Ankurah?](what-is-ankurah.md)

# Get Started

- [Quick Start](getting-started/quick-start.md)
- [Basic Usage](getting-started/first-app.md)

# Working with Data

- [Querying Data](queries/index.md)
- [Writing Data and Transactions](transactions.md)
- [Defining Components](models.md)
- [Choosing a Merge Strategy](models/merge-strategy.md)
- [Ankurah Commons](commons.md)

# Reactivity and UI

- [Observing Changes](reactivity/index.md)
- [React Bindings](reactivity/react.md)
- [Leptos Bindings](reactivity/leptos.md)

# Ankurah Signals

- [Signals and Observers](signals.md)

# Ankurah Streams

- [Streaming Graphs over the Wire](guides/streams.md)

# Sync and Deployment

- [Connecting Nodes](guides/connecting.md)
- [Testing Your App](guides/testing.md)
- [Node Identity and Reset](guides/node-lifecycle.md)
- [Authentication & Policy](guides/auth.md)
- [Deployment & Operations](guides/deployment.md)
- [Upgrading to 0.10](guides/upgrading.md)

# How It Works

- [Architecture](architecture.md)
- [Concurrency](concurrency/index.md)
- [Conflict Resolution & Guarantees](concurrency/guarantees.md)

# Reference

- [AnkQL Syntax](queries/syntax.md)
- [API and Crates](reference/api.md)
- [Runnable Examples](examples.md)
  - [Server and Browser](getting-started/manual.md)
  - [App Templates](getting-started/template.md)
- [Glossary](glossary.md)

# Contributors

- [Design Goals](design-goals.md)
- [Anatomy of the Engine](concurrency/factorization.md)
- [Entity Lifecycle](internals/entity-lifecycle.md)
- [Event DAG](internals/event-dag.md)
  - [Frontiers and Meets](concurrency/causal-comparison.md)
  - [The Compare-Apply Cycle](internals/compare-apply-cycle.md)
  - [Event Retrieval and Staging](internals/retrieval.md)
- [Node Architecture and Replication](internals/node-architecture.md)
- [Storage Engines](internals/storage-engines.md)
- [Property Backends](internals/property-backends.md)
  - [Earlier LWW Merge Algorithm](internals/lww-merge.md)
- [Digest Trees](digest-tree/index.md)
  - [Keys, Spans, and Views](digest-tree/keys-and-views.md)
  - [Pages and Comparison](digest-tree/comparison.md)
  - [Storage and Transactions](digest-tree/storage.md)
  - [Tree Management](digest-tree/management.md)
  - [Node-Owned Tree Maintenance](digest-tree/node-lifecycle.md)
  - [Query Synchronization](digest-tree/query-sync.md)
  - [Durable Replication](digest-tree/durable-replication.md)
- [Testing Strategy](internals/testing.md)
