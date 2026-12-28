//! Write three records into bytes, then read them back by following references.
//!
//! Run with: cargo run --bin write_and_read
use ankurah::stream::{Reader, Writer};
use catalog_streams::{Artist, Release, Title, Track, sender_key};

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    println!("1. Write a stream and read it");
    let bytes = write().await?;
    println!("  the stream is {} bytes", bytes.len());

    read(&bytes).await
}

/// The artist and the album go first, then the track to start from.
async fn write() -> anyhow::Result<Vec<u8>> {
    let writer = Writer::in_memory(&sender_key());

    let queen = writer.insert(Artist { name: "Queen".into(), origin: "London".into() }).await?;
    let greatest_hits = writer
        .insert((
            Title { name: "Greatest Hits".into() },
            Release { artist: queen.r(), year: 1981, label: "EMI".into() },
        ))
        .await?;
    writer
        .insert_entry_point((
            Title { name: "Bohemian Rhapsody".into() },
            Track { album: greatest_hits.r(), number: 1 },
        ))
        .await?;

    Ok(writer.finish().await?)
}

/// Start at the entry point and follow the references to the album and its artist.
async fn read(bytes: &[u8]) -> anyhow::Result<()> {
    let reader = Reader::new(bytes).with_required_signer(&sender_key().verifying_key())?;

    let track = reader.entry_point::<Track>().await?;
    let title = track.cast::<Title>()?;
    println!("  track: {}", title.name()?);

    let album = track.album()?.await?;
    let title = album.cast::<Title>()?;
    let year = album.year()?;
    println!("  album: {}, {}", title.name()?, year);

    let artist = album.artist()?.await?;
    println!("  artist: {}", artist.name()?);

    Ok(())
}
