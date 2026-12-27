//! Two nodes with no connection between them: streams of bytes are all that passes.
//!
//! Run with: cargo run --bin nodes_and_bytes
use ankurah::{
    Context, EntityId, Ref, View,
    core::stream::StreamEntityExt,
    stream::{Reader, Writer},
};
use catalog_streams::{
    Artist, Release, Title, TitleView, Track, TrackView, another_key, sender_key, start_node,
};

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    let first = start_node().await?;
    let second = start_node().await?;
    let (war_pigs, iron_man) = create_records(&first).await?;

    println!("6. From a node into a stream, and from a stream into a node");

    println!("  a. the first node exports Iron Man with Title and Track");
    let bytes = export(&first, iron_man).await?;
    read_export(&bytes, iron_man).await?;

    println!("  b. the second node tries to save it");
    refuse_unknown_entity(&second, &bytes).await?;

    println!("  c. the same values, sent without the entity's ID");
    let bytes = export_values(&first, iron_man).await?;
    save_as_new_entity(&second, &bytes, iron_man).await?;

    println!("  d. new values for an entity that the second node already has");
    let trx = second.begin();
    let known = trx.create(&Title { title: "War pigs".into() }).await?.id();
    trx.commit().await?;
    let request = ask_about(&second, known).await?;
    let answer = answer(&first, &request, war_pigs).await?;
    save_into_known_entity(&second, &answer, known).await
}

/// The first node's records. Returns the IDs of the two tracks.
async fn create_records(first: &Context) -> anyhow::Result<(EntityId, EntityId)> {
    let trx = first.begin();
    let artist = Artist { name: "Black Sabbath".into(), origin: "Birmingham".into() };
    let black_sabbath = trx.create(&artist).await?.id();

    let (title, _) = trx
        .create(&(
            Title { title: "Paranoid".into() },
            Release { artist: Ref::new(black_sabbath), year: 1970, label: "Vertigo".into() },
        ))
        .await?;
    let paranoid = title.id();

    let (title, _) = trx
        .create(&(
            Title { title: "War Pigs".into() },
            Track { album: Ref::new(paranoid), number: 1 },
        ))
        .await?;
    let war_pigs = title.id();

    let (title, _) = trx
        .create(&(
            Title { title: "Iron Man".into() },
            Track { album: Ref::new(paranoid), number: 4 },
        ))
        .await?;
    let iron_man = title.id();
    title
        .add_components(Release {
            artist: Ref::new(black_sabbath),
            year: 1971,
            label: "Warner Bros.".into(),
        })
        .await?;
    trx.commit().await?;

    Ok((war_pigs, iron_man))
}

/// Copy the entity's current `Title` and `Track`, and its ID, into a stream.
async fn export(first: &Context, id: EntityId) -> anyhow::Result<Vec<u8>> {
    let views = first.get::<Title>(id).await?.cast::<(TitleView, TrackView)>()?;

    let writer = Writer::in_memory(&sender_key());
    writer.insert_entry_point(&views).await?;
    Ok(writer.finish().await?)
}

async fn read_export(bytes: &[u8], sent: EntityId) -> anyhow::Result<()> {
    let reader = Reader::new(bytes).with_required_signer(&sender_key().verifying_key())?;
    let track = reader.entry_point::<Track>().await?;

    println!("    read: {}, track {}", track.cast::<Title>()?.title()?, track.number()?);
    println!("    same ID as in the first node: {}", track.entity_id() == Some(sent));
    println!("    has Release: {}", track.has::<Release>()?);

    // The reference to the album is in the stream. The album itself was not sent.
    if let Err(error) = track.album()?.await {
        println!("    its album: error: {error}");
    }
    Ok(())
}

async fn refuse_unknown_entity(second: &Context, bytes: &[u8]) -> anyhow::Result<()> {
    let reader = Reader::new(bytes).with_required_signer(&sender_key().verifying_key())?;
    let track = reader.entry_point::<Track>().await?;

    let trx = second.begin();
    match track.save_components::<(Title, Track)>(&trx).await {
        Ok((title, _)) => anyhow::bail!("saved {}", title.title()?),
        Err(error) => println!("    error: {error}"),
    }
    trx.commit().await?;

    println!("    titles in the second node: {}", second.fetch::<Title>("true").await?.len());
    Ok(())
}

/// Send plain copies of the components. Without an ID the entity is anonymous in the stream.
async fn export_values(first: &Context, id: EntityId) -> anyhow::Result<Vec<u8>> {
    let title = first.get::<Title>(id).await?.to_model()?;
    let track = first.get::<Track>(id).await?.to_model()?;

    let writer = Writer::in_memory(&sender_key());
    writer.insert_entry_point((title, track)).await?;
    Ok(writer.finish().await?)
}

async fn save_as_new_entity(
    second: &Context,
    bytes: &[u8],
    original: EntityId,
) -> anyhow::Result<()> {
    let reader = Reader::new(bytes).with_required_signer(&sender_key().verifying_key())?;
    let incoming = reader.entry_point::<Track>().await?;
    println!("    has an ID in the stream: {}", incoming.entity_id().is_some());

    let trx = second.begin();
    let (title, _) = incoming.save_components::<(Title, Track)>(&trx).await?;
    let id = title.id();
    trx.commit().await?;

    let track = second.get::<Track>(id).await?;
    let title = track.cast::<TitleView>()?.title()?;
    println!("    saved in the second node: {title}, track {}", track.number()?);
    println!("    same ID as in the first node: {}", id == original);

    // Its reference still names the album in the first node, which the second does not have.
    if let Err(error) = track.album()?.await {
        println!("    its album: error: {error}");
    }
    Ok(())
}

/// The second node sends its own record, signed with a key of its own.
async fn ask_about(second: &Context, id: EntityId) -> anyhow::Result<Vec<u8>> {
    let writer = Writer::in_memory(&another_key());
    writer.insert_entry_point(&second.get::<Title>(id).await?).await?;
    Ok(writer.finish().await?)
}

/// Answer with the first node's `Title` and `Track` of `source`, under the ID that was asked about.
async fn answer(first: &Context, request: &[u8], source: EntityId) -> anyhow::Result<Vec<u8>> {
    let reader = Reader::new(request).with_required_signer(&another_key().verifying_key())?;
    let asked = reader.entry_point::<Title>().await?;
    let id = asked.entity_id().ok_or_else(|| anyhow::anyhow!("the request names no entity"))?;

    let title = first.get::<Title>(source).await?.to_model()?;
    let track = first.get::<Track>(source).await?.to_model()?;
    let writer = Writer::in_memory(&sender_key());
    writer.insert_entry_point((id, (title, track))).await?;
    Ok(writer.finish().await?)
}

// The library's conversion error is large, and its callback must return it.
#[allow(clippy::result_large_err)]
async fn save_into_known_entity(
    second: &Context,
    answer: &[u8],
    known: EntityId,
) -> anyhow::Result<()> {
    let reader = Reader::new(answer).with_required_signer(&sender_key().verifying_key())?;
    let incoming = reader.entry_point::<Title>().await?;
    let title = incoming.title()?;
    println!("    stored: {}, incoming: {title}", second.get::<Title>(known).await?.title()?);

    let trx = second.begin();
    incoming.save(&trx).await?;
    trx.commit().await?;
    println!("    after save: {}", second.get::<Title>(known).await?.title()?);

    let trx = second.begin();
    incoming
        .save_with::<Title>(&trx, |stored| Ok(stored.edit(&trx)?.title()?.replace(&title)?))
        .await?;
    trx.commit().await?;
    println!("    after save_with: {}", second.get::<Title>(known).await?.title()?);

    // `save` does not add a component either, though the stream brought one.
    println!("    the stream brought a Track: {}", incoming.has::<Track>()?);
    let trx = second.begin();
    if let Err(error) = incoming.save_components::<(Title, Track)>(&trx).await {
        println!("    saving Title and Track: error: {error}");
    }
    trx.commit().await?;
    Ok(())
}
