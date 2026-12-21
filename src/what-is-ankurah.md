# What is Ankurah?

Ankurah is a Rust framework for building apps that share data across devices.
Your app reads and writes through a local **node**. You can ask for the data
you need once, or keep a query open and let Ankurah update its results as
the data changes.

Imagine two editors looking at a list of draft album reviews. One publishes
a review. It leaves their draft list. When the change reaches the other
editor's node, it leaves that list too. Both screens follow the same rule.

<pre><code class="language-rust ignore" transclude="example/entity-access/src/main.rs#live">let drafts = ctx.query::&lt;(Album, Review)&gt;(&quot;status = &#39;draft&#39; ORDER BY year&quot;)?;
drafts.wait_initialized().await?;</code></pre>

The query says which data belongs on screen. The UI can read the results
and [react when they change](reactivity/index.md). The same code handles a
local edit and an update received from a peer.

## How data fits together

An album has a name, an artist and a release year. Some albums also have a
review. In Ankurah the album is one **entity** with a stable identity.
Each **component** describes one aspect of it. Code that plays music can
ask for just the album. The editors' query asks for both the album and its
review.

You can share those Rust definitions between a server, a native client
and a browser app compiled to WebAssembly. Each node chooses its own
[storage engine](guides/deployment.md).

## What happens when people edit together?

A committed edit becomes part of the entity's history. Connected nodes
exchange changes. If two people edit the same field independently, the
[field's merge strategy](models/merge-strategy.md) determines what they
see once both changes arrive. Two insertions in a review can coexist.
A publication status needs a single value.

Start with one node. The [Quick Start](getting-started/quick-start.md)
runs a live query in a single Rust program. [Basic Usage](getting-started/first-app.md)
explains what changes as you read and edit the same album.
[Connecting Nodes](guides/connecting.md) takes that model across a network.

## Standalone libraries

- [Ankurah Signals](signals.md) lets you track dependencies between values
  in memory, including UI state that never belongs in a database.
- [Ankurah Streams](guides/streams.md) lets you exchange graphs of related
  entities, from a single RPC response to a long-running feed.

Ankurah is beta software, dual-licensed under MIT or Apache-2.0.
[Read the release announcement](/blog/ankurah-0-10/), explore the
[ecosystem map](/ecosystem/), browse the [GitHub repository](https://github.com/ankurah/ankurah) or join the
[community on Discord](https://discord.gg/XMUUxsbT5S).
