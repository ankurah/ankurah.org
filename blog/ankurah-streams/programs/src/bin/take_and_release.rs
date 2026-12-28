//! Walk from the track to the artist twice: keeping each entity, then letting each one go.
//!
//! Run with: cargo run --bin take_and_release
use ankurah::stream::{Reader, Writer};
use catalog_streams::{Artist, Release, Title, Track, sender_key};

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    println!("7. What the reader keeps in memory");
    let bytes = track_first().await?;

    println!("  keeping each entity:");
    keep(&bytes).await?;

    println!("  taking each entity:");
    take(&bytes).await
}

/// Send each entity before the one it points to, in the order in which the reader visits them.
async fn track_first() -> anyhow::Result<Vec<u8>> {
    let writer = Writer::in_memory(&sender_key());
    let greatest_hits = writer.reserve().await?;
    let queen = writer.reserve().await?;

    writer
        .insert_entry_point((
            Title { name: "Bohemian Rhapsody".into() },
            Track { album: greatest_hits.r(), number: 1 },
        ))
        .await?;
    writer
        .fill(
            greatest_hits,
            (
                Title { name: "Greatest Hits".into() },
                Release { artist: queen.r(), year: 1981, label: "EMI".into() },
            ),
        )
        .await?;
    writer.fill(queen, Artist { name: "Queen".into(), origin: "London".into() }).await?;

    Ok(writer.finish().await?)
}

async fn keep(bytes: &[u8]) -> anyhow::Result<()> {
    let reader = Reader::new(bytes);

    let track = reader.entry_point::<Track>().await?;
    show(&track.cast::<Title>()?.name()?, &reader);

    let album = track.album()?.await?;
    show(&album.cast::<Title>()?.name()?, &reader);

    let artist = album.artist()?.await?;
    show(&artist.name()?, &reader);
    Ok(())
}

/// `take` marks an entity for release. It leaves memory when the last view of it is dropped.
async fn take(bytes: &[u8]) -> anyhow::Result<()> {
    let reader = Reader::new(bytes);

    let track = reader.entry_point::<Track>().await?.take();
    show(&track.cast::<Title>()?.name()?, &reader);
    let album = track.album()?;
    drop(track);

    let album = album.await?.take();
    show(&album.cast::<Title>()?.name()?, &reader);
    let artist = album.artist()?;
    drop(album);

    let artist = artist.await?.take();
    show(&artist.name()?, &reader);
    drop(artist);
    println!("    after the last view: {} in memory", reader.graph().entities().len());

    // The track was let go and is not sent again, so this reads to the end and finds nothing.
    if let Err(error) = reader.entry_point::<Track>().await {
        println!("    asking for the track again: error: {error}");
    }
    Ok(())
}

fn show(name: &str, reader: &Reader<'_, &[u8]>) {
    println!("    {name}: {} in memory", reader.graph().entities().len());
}
