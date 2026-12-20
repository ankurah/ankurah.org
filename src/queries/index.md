# Querying Data

In Rust, the view type you ask for determines **which components an entity
must have** and **what you can read** from each match. The [AnkQL
expression](syntax.md) filters those entities further.

## Fetch one component

Suppose you have two Prince albums, *Purple Rain* and *Parade*. Both have an
`Album` component. Only *Purple Rain* has a `Review` component.

<pre><code class="language-rust ignore" transclude="example/entity-access/src/main.rs#single">let albums = ctx.fetch::&lt;AlbumView&gt;(&quot;artist = &#39;Prince&#39;&quot;).await?;
for album in &amp;albums {
    println!(&quot;{} ({})&quot;, album.name()?, album.year()?);
}</code></pre>

Both albums match. Each `AlbumView` gives you the getters generated from
[`Album`](../models.md), so `album.year()?` returns an `i32`. The same
entity can have other components that this view doesn't expose.

## Fetch several components

Keep the filter and ask for a tuple of views.

<pre><code class="language-rust ignore" transclude="example/entity-access/src/main.rs#pair">let pairs = ctx
    .fetch::&lt;(AlbumView, ReviewView)&gt;(&quot;artist = &#39;Prince&#39;&quot;)
    .await?;
for (album, review) in &amp;pairs {
    assert_eq!(album.id(), review.id());
    println!(&quot;{} · {}&quot;, album.name()?, review.status()?);
}</code></pre>

Now the only line printed is **Purple Rain · draft**. The tuple requires
both components on **one entity**. The two views have the same `EntityId`.
*Parade* drops out because it has no review. If a review lives on a separate
entity, follow a [reference](../models.md#entity-references) to reach it.

See [Creating Entities](../models.md#creating-entities) for how to create one
entity with both components.

## Choose the views for each result

`get`, `fetch` and `query` all take a result type that implements `Views`.
In Rust you can combine up to twelve views in a tuple and nest tuples.

| Requested type | Required components | What you can read |
| --- | --- | --- |
| `AlbumView` | Album | Typed album fields |
| `(AlbumView, ReviewView)` | Album and Review | Typed fields from both |
| `EntityView` | None | Memberships and properties across the entity |
| `(AlbumView, EntityView)` | Album | Typed album fields and any other recorded properties |

Use `EntityView` when you discover fields at runtime. `entity.properties()?`
lists recorded IDs and values, and `entity.properties_by_component()?` groups
declarations available in the local catalog. If you already have a
`PropertyId`, read it directly, even without a local definition. Here
`year_id` identifies the same field as the typed getter. An absent value
returns `None`.

<pre><code class="language-rust ignore" transclude="example/entity-access/src/main.rs#entity">let (album, entity) = ctx.get::&lt;(AlbumView, EntityView)&gt;(id).await?;
let value = entity.property_value(&amp;year_id)?;
assert_eq!(value, Some(Value::I32(album.year()?)));</code></pre>

## Retrieve by ID or reuse a view

When you know the entity's ID and need both views, ask for them together.

<pre><code class="language-rust ignore" transclude="example/entity-access/src/main.rs#get-pair">let (album, review) = ctx.get::&lt;(AlbumView, ReviewView)&gt;(id).await?;</code></pre>

If you already have one view, `cast` checks the required memberships locally
and reuses the entity. Here the cast succeeds for *Purple Rain* and would
return an error for *Parade*.

<pre><code class="language-rust ignore" transclude="example/entity-access/src/main.rs#by-id">let album = ctx.get::&lt;AlbumView&gt;(id).await?;
let year: i32 = album.year()?;
let review = album.cast::&lt;ReviewView&gt;()?;</code></pre>

## Follow a changing set of matches

`fetch` returns a `Vec` with the matches at the time of the call. The views
inside it keep reading current values. Use `query` to keep the set of
matches and their order up to date as well.

<pre><code class="language-rust ignore" transclude="example/entity-access/src/main.rs#live">let drafts = ctx.query::&lt;(AlbumView, ReviewView)&gt;(&quot;status = &#39;draft&#39; ORDER BY year&quot;)?;
drafts.wait_initialized().await?;</code></pre>

Here `status` comes from `Review` and `year` from `Album`. When the review
is published, *Purple Rain* leaves `drafts`. The pair fetched earlier is
still in the vector, and its `review.status()?` now reads `"published"`.

See [AnkQL syntax](syntax.md#properties-and-membership) for qualified names,
membership tests and property IDs, or [Reactivity & Signals](../reactivity/index.md)
to subscribe to changes.

## Run the example

The [complete Rust example](https://github.com/ankurah/ankurah.org/tree/main/example/entity-access)
creates both albums in a temporary database and checks the results above.
Run it from the root of the documentation repository.

```sh
cargo run --locked --manifest-path example/entity-access/Cargo.toml
```
