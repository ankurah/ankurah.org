# Streaming Graphs over the Wire

Ankurah Streams lets you send a graph of related entities without running
an Ankurah node or opening a database. Think of a stream as a message
envelope you can start reading before the sender finishes writing.

A stream can close after a single RPC response, or stay open as the sender
adds entities and updates earlier ones. In either case, you can mix
**anonymous entities**, whose identities are local to the stream, with
**identified entities** that keep their existing IDs.

You choose how much of the graph to send. The reader can collect the
whole graph, or process each entity as it arrives and release it.

An **entry point** is an optional starting entity. A tree might start at
its root. A list of independent entities needs no entry point.

## Explore stream shapes

The numbers show the stream order. With **Leaves first**, D, C and B
arrive while the reader waits for A. When A arrives, the reader visits it
in the same step. Switch to **Root first** to see A resolve immediately.

<iframe class="digest-figure" src="stream/traversal.html" title="Compare the stream order and memory use of a tree, diamond and list" style="width:100%;height:700px;border:0"></iframe>

[Open the diagrams](stream/traversal.html) ·
[Try it in Rust](#send-the-album-first) ·
[Choose what to keep](#choose-what-to-keep) ·
[Use Core views](#use-core-views)

The orange ring marks the target of the lookup in bold. A check mark beside
the line means the lookup succeeded. Green nodes are in memory. `Foo` is an
example component on A.

Turn on **Take and drop each entity** to release each view after its visit.
The count shows how many entities are in memory before the view drops.
The code omits saving references and dropping views between visits.

- **Tree.** Save each parent's child references before releasing it.
  Matching stream order to visit order lets you process one entity at a time.
- **Diamond.** B and C share D. The entry point A can arrive first or last.
  Keep D until you have followed both paths.
  If you release it early, a second lookup needs another write for D.
- **List.** Drain one item at a time. No item needs any other item to be present.

These examples assume one consumer, no other live views or pending deliveries,
and writes that become visible individually.

## How much of the graph is in memory?

**How far does the reader read?** If the entity you await is already in
memory, the reader returns it immediately. Otherwise it reads until it
finds the entity or reaches the end, accumulating everything along the way.

**What stays in memory?** By default the reader keeps every entity and
relationship it reads. Taking is optional. Call `take()` on a view to mark
its entity for release. Once the last view and pending delivery are gone,
the graph releases the entity. A saved reference alone keeps no entity alive.

With **Take and drop each entity** enabled, the reader visits A, B, C, D
in both versions of the tree. Only the stream order changes.

| Stream order | In memory at the first visit to A | Peak |
| --- | --- | --- |
| Root first · A B C D | A | 1 |
| Leaves first · D C B A | A, B, C and D | 4 |

## How the pieces fit together

The **writer** chooses which components to send. Writing a reference
sends the target’s identity. The sender decides whether to include the
target itself.

The **reader** pulls records from one logical stream and merges their fields
into a **graph**. The graph holds the current values of the entities in
memory. Asking the graph a question never reads more bytes. Asking the reader
for a missing entity can advance the stream.

A **view** gives you typed access to one component. If another write changes
the artist's name, the same view reflects that name once the reader processes
the write. Use `artist.materialize()?` to keep a copy of the values at that
moment.

One reader and its clones share a position and a graph. If your transport
carries several concurrent messages, give each message its own reader.

## Send the album first

Send the album *Absolution* before its artist, Muse. The reader can read
the title immediately and follow the artist reference when it needs the name.

To use Streams on its own, add the following to `Cargo.toml`.

```toml
[dependencies]
ankurah = { version = "0.10", default-features = false, features = ["derive", "stream"] }
```

The example uses
two component definitions. A mint file gives the sender and receiver the
same IDs for a component and its properties. Save
[artist.evpack](stream/artist.evpack) and [album.evpack](stream/album.evpack)
beside the Rust source file.

```rust,ignore
use ankurah::{Component, Ref};
use ankurah::stream::{Error, Reader, SigningKey, Writer};

#[derive(Component)]
#[component(mint = "artist.evpack")]
struct Artist {
    name: String,
}

#[derive(Component)]
#[component(mint = "album.evpack")]
struct Album {
    name: String,
    artist: Ref<Artist>,
}
```

Reserve an anonymous slot for the artist. The reservation gives you a
reference to put on the album without sending any artist data. Fill the
slot when the artist is ready. If the artist already has an entity ID,
you can use `Ref::new(id)` and send `(id, artist)` instead.

```rust,ignore
async fn send(signer: &SigningKey) -> Result<Vec<u8>, Box<dyn std::error::Error>> {
    let writer = Writer::in_memory(signer);
    let slot = writer.reserve().await?;
    let album = Album { name: "Absolution".into(), artist: slot.r() };
    writer.insert_entry_point(album).await?;
    writer.fill(slot, Artist { name: "Muse".into() }).await?;
    Ok(writer.finish().await?)
}
```

The bytes contain both entities. The reader stops at the entry point,
so the graph initially contains only the album. The first `get()` checks
that graph. Awaiting the same relationship pulls the artist into memory.

```rust,ignore
async fn receive(bytes: &[u8]) -> Result<(), Box<dyn std::error::Error>> {
    let reader = Reader::new(bytes);
    let album = reader.entry_point::<Album>().await?;
    assert_eq!(album.name()?, "Absolution");
    assert!(matches!(album.artist()?.get(), Err(Error::MissingEntity)));

    let artist = album.artist()?.await?;
    assert_eq!(artist.name()?, "Muse");
    assert_eq!(album.artist()?.get()?.name()?, "Muse");
    Ok(())
}
```

The same lookups work on a live input. An awaited lookup for an absent
entity can wait indefinitely while the stream is open. If the stream ends
first, the lookup returns `Error::MissingEntity`.

## Choose what to keep

| What you need | How to read |
| --- | --- |
| A small graph with shared references | Use `reader.entry_point::<Album>().await?` and follow relationships normally. |
| The complete graph | Call `let (graph, source) = reader.read_all().await?;` to read through the end and recover the input. |
| A live view for each subsequent write | Iterate `reader.observe()`. Each observer has its own position. |
| The exact fields in each write | Iterate `reader.events()` from the start. Other reads can advance past events. |
| A long list, processed once | Iterate `reader.drain()` and drop each item after processing it. |

Two albums can share Muse. Ordinary traversal lets both lookups succeed.
If you know that only one path needs the artist, take the view.

```rust,ignore
let artist = album.artist()?.await?.take();
let name = artist.name()?;
drop(artist);
```

After release, `album.artist()?.get()` returns `Error::MissingEntity` immediately.
Awaiting the relationship waits for a new write or the end of the stream.
A later write for that identity starts with just the fields it supplies.
Reading to the end cannot recover fields you already released.

For a large tree, send parents before children in the order you intend to
visit them. Take each parent, keep the child references and drop the parent
before awaiting a child. Waiting for a distant child can bring intervening
entities into memory. A slow observer can also keep deliveries alive.

## Verify a message

A writer signs the stream at the end. For a live source, use
`SigningSchedule::EACH` to sign and flush each write. Configure the
reader with `with_required_signer(&trusted_key)` to hold each batch until
that key signs it. With only a final signature, this buffers the whole message.

A checkpoint covers the preceding records. If your application requires
the sender to approve the complete message, verify the final signature
before acting on the data.

```rust,ignore
let reader = Reader::new(bytes).with_required_signer(&trusted_key)?;
let (graph, _) = reader.read_all().await?;
graph.require_final_signature(&trusted_key)?;
```

## Use Core views

With the `core` feature enabled, `writer.insert(&artist).await?` copies the
selected Core component and preserves its entity ID. If the artist also
has a label, select both to send them on the same entity.

```rust,ignore
let views = artist.cast::<(ArtistView, LabelView)>()?;
writer.insert(&views).await?;
```

Import `ankurah::core::stream::StreamEntityExt` to call
`artist.save(&trx).await?` on a stream view. Saving an anonymous artist
creates a Core entity. For an identified artist, Core returns its existing
view and leaves the stored values intact. Use `save_with` to edit an
existing entity and commit the transaction yourself.

Saving an album does not save its artist. If the album refers to an anonymous
slot, Core can store that reference but cannot follow it. To make the
relationship traversable in Core, save the artist first and use its Core ID
when constructing the album.

Once the entity is in Core, you can [read its properties by ID](../queries/index.md#choose-the-views-for-each-result)
even if your application has no Rust struct for the album.
