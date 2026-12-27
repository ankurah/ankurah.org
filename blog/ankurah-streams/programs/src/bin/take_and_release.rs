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
    let paranoid = writer.reserve().await?;
    let black_sabbath = writer.reserve().await?;

    writer
        .insert_entry_point((
            Title { title: "Iron Man".into() },
            Track { album: paranoid.r(), number: 4 },
        ))
        .await?;
    writer
        .fill(
            paranoid,
            (
                Title { title: "Paranoid".into() },
                Release { artist: black_sabbath.r(), year: 1970, label: "Vertigo".into() },
            ),
        )
        .await?;
    writer
        .fill(black_sabbath, Artist { name: "Black Sabbath".into(), origin: "Birmingham".into() })
        .await?;

    Ok(writer.finish().await?)
}

async fn keep(bytes: &[u8]) -> anyhow::Result<()> {
    let reader = Reader::new(bytes);

    let track = reader.entry_point::<Track>().await?;
    show(&track.cast::<Title>()?.title()?, &reader);

    let album = track.album()?.await?;
    show(&album.cast::<Title>()?.title()?, &reader);

    let artist = album.artist()?.await?;
    show(&artist.name()?, &reader);
    Ok(())
}

/// `take` marks an entity for release. It leaves memory when the last view of it is dropped.
async fn take(bytes: &[u8]) -> anyhow::Result<()> {
    let reader = Reader::new(bytes);

    let track = reader.entry_point::<Track>().await?.take();
    show(&track.cast::<Title>()?.title()?, &reader);
    let album = track.album()?;
    drop(track);

    let album = album.await?.take();
    show(&album.cast::<Title>()?.title()?, &reader);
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
