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

    let black_sabbath =
        writer.insert(Artist { name: "Black Sabbath".into(), origin: "Birmingham".into() }).await?;
    let paranoid = writer
        .insert((
            Title { title: "Paranoid".into() },
            Release { artist: black_sabbath.r(), year: 1970, label: "Vertigo".into() },
        ))
        .await?;
    writer
        .insert_entry_point((
            Title { title: "Iron Man".into() },
            Track { album: paranoid.r(), number: 4 },
        ))
        .await?;

    Ok(writer.finish().await?)
}

/// Start at the entry point and follow the references to the album and its artist.
async fn read(bytes: &[u8]) -> anyhow::Result<()> {
    let reader = Reader::new(bytes).with_required_signer(&sender_key().verifying_key())?;

    let iron_man = reader.entry_point::<Track>().await?;
    println!("  track: {}", iron_man.cast::<Title>()?.title()?);

    let album = iron_man.album()?.await?;
    println!("  album: {}, {}", album.cast::<Title>()?.title()?, album.year()?);

    let artist = album.artist()?.await?;
    println!("  artist: {}", artist.name()?);

    Ok(())
}
