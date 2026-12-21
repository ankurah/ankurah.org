# Quick Start

*Purple Rain* came out in 1984. We'll save it with the wrong year, start a
live query for 1984 releases, then correct the record. Watch what happens
to the query you already have open.

## Create a project

With [stable Rust](https://rustup.rs/) installed, run these commands.
The program uses a temporary local database. You don't need a server.

```sh
cargo new records
cd records
cargo add ankurah@0.10 ankurah-storage-sled@0.10 anyhow@1
cargo add tokio@1 --features macros,rt
```

## Run one live query

Replace `src/main.rs` with this program.

<pre><code class="language-rust ignore" transclude="example/entity-access/examples/quick-start.rs#program">use ankurah::{policy::DEFAULT_CONTEXT, Component, Node, PermissiveAgent};
use ankurah_storage_sled::SledStorageEngine;
use std::sync::Arc;

#[derive(Component, Debug)]
pub struct Album {
    name: String,
    artist: String,
    year: i32,
}

#[tokio::main(flavor = &quot;current_thread&quot;)]
async fn main() -&gt; anyhow::Result&lt;()&gt; {
    let storage = SledStorageEngine::new_test()?;
    let node = Node::new_durable(Arc::new(storage), PermissiveAgent::new());
    node.wait_ready().await?;
    let ctx = node.context_async(DEFAULT_CONTEXT).await?;

    let trx = ctx.begin();
    trx.create(&amp;Album {
        name: &quot;Purple Rain&quot;.into(),
        artist: &quot;Prince&quot;.into(),
        year: 1983, // We&#39;ll correct this below.
    })
    .await?;
    trx.commit().await?;

    let albums = ctx.fetch::&lt;Album&gt;(&quot;artist = &#39;Prince&#39;&quot;).await?;
    let album = &amp;albums[0];
    println!(&quot;{} ({})&quot;, album.name()?, album.year()?);

    let releases = ctx.query::&lt;Album&gt;(&quot;year = 1984&quot;)?;
    releases.wait_initialized().await?;
    println!(&quot;1984 releases before edit: {}&quot;, releases.ids().len());

    let trx = ctx.begin();
    album.edit(&amp;trx)?.year()?.set(&amp;1984)?;
    trx.commit().await?;

    println!(&quot;1984 releases after edit: {}&quot;, releases.ids().len());
    println!(&quot;{} ({})&quot;, album.name()?, album.year()?);
    Ok(())
}</code></pre>

Run `cargo run`. Each run starts with an empty store.

```text
Purple Rain (1983)
1984 releases before edit: 0
1984 releases after edit: 1
Purple Rain (1984)
```

The code that changed the year never touched the list of 1984 releases.
The list gained a match when the edit committed. The original album view
also reads the corrected year.

**Try it.** Change the query to `"year = 1983"` and adjust the two labels.
Run it again. This time the count goes from one to zero.

[Basic Usage](first-app.md) explains how the view and the list stay current.
