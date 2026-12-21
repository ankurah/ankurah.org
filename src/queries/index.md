# Querying Data

Ask for a component, a tuple, or the whole entity. You get a **view** of each match.
For example, `ctx.fetch::<Album>(filter).await?` returns a `Vec<AlbumView>`.
Every result has the `Album` component and passes the [AnkQL filter](syntax.md).

## Fetch one component

Start with the corrected *Purple Rain* from [Basic Usage](../getting-started/first-app.md)
and add another Prince album, *Parade*. Both have an
`Album` component. Only *Purple Rain* has a `Review` component.

<pre><code class="language-rust ignore" transclude="example/entity-access/src/main.rs#single">let albums = ctx.fetch::&lt;Album&gt;(&quot;artist = &#39;Prince&#39;&quot;).await?;
for album in &amp;albums {
    println!(&quot;{} ({})&quot;, album.name()?, album.year()?);
}</code></pre>

Both albums match. Each `AlbumView` gives you the getters generated from
[`Album`](../models.md), so `album.year()?` returns an `i32`. The same
entity can have other components that this view doesn't expose.

## Fetch several components

Keep the same filter and name both components in a tuple.

<pre><code class="language-rust ignore" transclude="example/entity-access/src/main.rs#pair">let pairs = ctx
    .fetch::&lt;(Album, Review)&gt;(&quot;artist = &#39;Prince&#39;&quot;)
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

The type you pass to `get`, `fetch` or `query` is called a **projection**.
It determines which components each entity must have and which views you
receive. A tuple requires every component in it. You can nest tuples and
use up to twelve members per tuple.

| Pass to the method | View per match | Which entities qualify? |
| --- | --- | --- |
| `Album` | `AlbumView` | Albums, with or without a review |
| `(Album, Review)` | `(AlbumView, ReviewView)` | Albums that also have a review |
| `Entity` | `EntityView` | Any entity that passes the filter |
| `(Album, Entity)` | `(AlbumView, EntityView)` | Albums, with access to every recorded field |

`Entity` selects the whole entity without adding a membership requirement.
The `EntityView` reads current values. To keep an owned copy, import
`ankurah::View` and call `entity.to_model()?` to get an `EntitySnapshot`.

Use `EntityView` when you discover fields at runtime. `entity.properties()?`
lists recorded IDs and values, and `entity.properties_by_component()?` groups
declarations available in the local catalog. If you already have a
`PropertyId`, read it directly, even without a local definition. Here
`year_id` identifies the same field as the typed getter. An absent value
returns `None`.

<pre><code class="language-rust ignore" transclude="example/entity-access/src/main.rs#entity">let (album, entity) = ctx.get::&lt;(Album, Entity)&gt;(id).await?;
let value = entity.property_value(&amp;year_id)?;
assert_eq!(value, Some(Value::I32(album.year()?)));</code></pre>

## Retrieve by ID or reuse a view

When you know the entity’s ID, pass both components to `get` to receive both views.

<pre><code class="language-rust ignore" transclude="example/entity-access/src/main.rs#get-pair">let (album, review) = ctx.get::&lt;(Album, Review)&gt;(id).await?;</code></pre>

If you already have a view, `cast` takes the **destination view type**.
It checks membership locally and reuses the entity. Here the cast succeeds for *Purple Rain* and would
return an error for *Parade*.

<pre><code class="language-rust ignore" transclude="example/entity-access/src/main.rs#by-id">let album = ctx.get::&lt;Album&gt;(id).await?;
let year: i32 = album.year()?;
let review = album.cast::&lt;ReviewView&gt;()?;</code></pre>

## Follow a changing set of matches

`fetch` returns a `Vec` with the matches at the time of the call. The views
inside it keep reading current values. Use `query` to keep the set of
matches and their order up to date as well.

<pre><code class="language-rust ignore" transclude="example/entity-access/src/main.rs#live">let drafts = ctx.query::&lt;(Album, Review)&gt;(&quot;status = &#39;draft&#39; ORDER BY year&quot;)?;
drafts.wait_initialized().await?;</code></pre>

Here `status` comes from `Review` and `year` from `Album`. When the review
is published, *Purple Rain* leaves `drafts`. The pair fetched earlier is
still in the vector, and its `review.status()?` now reads `"published"`.

See [AnkQL syntax](syntax.md#properties-and-membership) for qualified names,
membership tests and property IDs, or [Observing Changes](../reactivity/index.md)
to subscribe to changes.

## Run the example

The [complete Rust example](https://github.com/ankurah/ankurah.org/tree/main/example/entity-access)
creates both albums in a temporary database and checks the results above.
Run it from the root of the documentation repository.

```sh
cargo run --locked --manifest-path example/entity-access/Cargo.toml
```
