# Runnable Examples

Start with the [Quick Start](getting-started/quick-start.md) to build a
single-node app from scratch. To run the book's examples, clone the
[documentation repository](https://github.com/ankurah/ankurah.org)
and run the commands below from its root.

```sh
git clone https://github.com/ankurah/ankurah.org
cd ankurah.org
```

| What you want to try | Where to start |
| --- | --- |
| Watch a live query gain its first match | `cargo run --locked --manifest-path example/entity-access/Cargo.toml --example quick-start` |
| Compare [component, tuple and entity views](queries/index.md) | `cargo run --locked --manifest-path example/entity-access/Cargo.toml` |
| Follow a reference and filter JSON | `cargo run --locked --manifest-path example/entity-access/Cargo.toml --example related` |
| Run a Rust server and a browser | [Server and Browser](getting-started/manual.md) |
| Explore a generated chat application | [App Templates](getting-started/template.md) |
| Stream a graph without a database | [Send the album first](guides/streams.md#send-the-album-first) |
| Reopen or reset a node | [Node Identity and Reset](guides/node-lifecycle.md#run-the-example) |

## Entity References

A song and its artist have separate identities. Define their relationship
with `Ref<Artist>`. This example imports `ankurah::Ref` and
`ankurah::property::Json`.

<pre><code class="language-rust ignore" transclude="example/entity-access/examples/related.rs#types">#[derive(Component, Debug)]
pub struct Artist {
    name: String,
}

#[derive(Component, Debug)]
pub struct Song {
    title: String,
    artist: Ref&lt;Artist&gt;,
    metadata: Json,
}</code></pre>

Create both entities in the same transaction. The new artist has an ID
immediately, so the song can reference it before commit.

<pre><code class="language-rust ignore" transclude="example/entity-access/examples/related.rs#related">let trx = ctx.begin();
let artist = trx
    .create(&amp;Artist {
        name: &quot;Radiohead&quot;.into(),
    })
    .await?;
let song = trx
    .create(&amp;Song {
        title: &quot;Paranoid Android&quot;.into(),
        artist: Ref::new(artist.id()),
        metadata: Json::new(serde_json::json!({
            &quot;genre&quot;: &quot;rock&quot;,
            &quot;bpm&quot;: 120,
            &quot;tags&quot;: [&quot;guitar&quot;, &quot;drums&quot;]
        })),
    })
    .await?;
let id = song.id();
trx.commit().await?;</code></pre>

The reference carries the view's context. Await it to load the related
artist and print `Artist: Radiohead`.

<pre><code class="language-rust ignore" transclude="example/entity-access/examples/related.rs#traverse">let songs = ctx.fetch::&lt;Song&gt;(&quot;title = &#39;Paranoid Android&#39;&quot;).await?;
let artist = songs[0].artist()?.await?;
println!(&quot;Artist: {}&quot;, artist.name()?);</code></pre>

## JSON Queries

Use the same song to try a nested string match and a numeric comparison.
Both queries return *Paranoid Android*.

<pre><code class="language-rust ignore" transclude="example/entity-access/examples/related.rs#json">let rock = ctx.fetch::&lt;Song&gt;(&quot;metadata.genre = &#39;rock&#39;&quot;).await?;
let fast = ctx.fetch::&lt;Song&gt;(&quot;metadata.bpm &gt; 100&quot;).await?;</code></pre>

## Storage Backends

### Postgres

<pre><code transclude="example/server/src/main.rs#storage-postgres">let storage = Postgres::open(uri).await?;</code></pre>

### SQLite

<pre><code transclude="example/server/src/main.rs#storage-sqlite">let storage = SqliteStorageEngine::open(&quot;ankurah.sqlite&quot;).await?;</code></pre>

### Sled (Embedded)

<pre><code transclude="example/server/src/main.rs#storage-sled">let storage = SledStorageEngine::new()?;</code></pre>

### IndexedDB (WASM)

<pre><code transclude="example/wasm-bindings/src/lib.rs#storage-indexeddb">let storage = IndexedDBStorageEngine::open(&quot;myapp&quot;).await?;</code></pre>

For complete startup code, see [Connecting Nodes](guides/connecting.md).
[Deployment & Operations](guides/deployment.md) compares the storage engines.
