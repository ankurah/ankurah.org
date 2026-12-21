# Observing Changes

An editor displaying draft reviews needs to know two things. Which albums
belong in the list? What title should each row show? A **live query** tracks
the list. A **view** lets a row read its entity's current fields.

Ankurah updates these reads when a change applies on your node, whether
someone edited locally or a peer sent an update.

## Subscribe to the result set

Here is the editor's [query for drafts](../queries/index.md#follow-a-changing-set-of-matches).
It returns two views of each matching entity.

<pre><code class="language-rust ignore" transclude="example/entity-access/src/main.rs#live">let drafts = ctx.query::&lt;(Album, Review)&gt;(&quot;status = &#39;draft&#39; ORDER BY year&quot;)?;
drafts.wait_initialized().await?;</code></pre>

Keep the subscription guard alive while you want notifications.

<pre><code class="language-rust ignore" transclude="example/entity-access/src/main.rs#subscribe">use ankurah::{changes::ChangeSet, signals::Subscribe};
let _guard = drafts.subscribe(|changes: ChangeSet&lt;(AlbumView, ReviewView)&gt;| {
    for change in &amp;changes.changes {
        let (album, _) = change.entity();
        println!(&quot;{:?} {}&quot;, change.kind(), album.name().unwrap_or_default());
    }
});</code></pre>

Change the status of the only draft to `published`. The callback prints
`Remove Purple Rain`. The album still exists, but it left the result set.

| Change | What happened |
| --- | --- |
| `Initial` | The entity matched when the query first loaded. |
| `Add` | The entity entered the results. |
| `Update` | It changed while remaining in the results. |
| `Remove` | It left the results. |

The code above waits for initialization before subscribing, so it sees
later changes. To receive the initial changes too, attach your listener
before the query finishes loading.

## Subscribe to one entity

If you already have a view, subscribe to that view to follow the entity
even after it stops matching the filter.

```rust,ignore
let _guard = album.subscribe(|album: AlbumView| {
    println!("Album changed: {:?}", album.name());
});
```

Use a committed view for this. A field handle from a mutable belongs to
the [transaction's pending edit](../transactions.md#check-a-pending-edit).

## Subscribe or observe?

Use **subscribe** when your code needs the change itself, for example to log
which albums left the list. Dropping the guard ends the subscription.
Listeners run inline when a change applies. Hand off expensive work.
Editing several fields of an entity in one transaction produces a single
notification for that entity when the commit applies.

Use **observation** when you need to show the current values. During a
render, the observer records which signals you read. When one of them
changes, the framework can rerun the code that used it. There is no need
to keep a second copy of the query results in UI state.

- [React Bindings](react.md) tracks reads such as `albums.items` inside an observed component.
- [Leptos Bindings](leptos.md) tracks `albums.get()` inside a reactive closure.
- [Ankurah Signals](../signals.md) shows how to observe your own in-memory values.

## How it connects underneath

The node's reactor matches applied changes against active queries, updates
their result sets and emits change sets. See [Entity Lifecycle](../internals/entity-lifecycle.md)
and [Conflict Resolution & Guarantees](../concurrency/guarantees.md).
