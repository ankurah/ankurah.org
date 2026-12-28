//! Follow references from one entry point in the same catalog that list_titles reads.
//! Run with cargo run --bin write_and_read, or pass -- --stdin to reuse captured bytes.
use ankurah::stream::Reader;
use catalog_streams::{Title, Track, catalog_stream, sender_key};
use std::io::Read;

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    let bytes = match std::env::args().nth(1).as_deref() {
        None => catalog_stream().await?,
        Some("--stdin") => {
            let mut bytes = Vec::new();
            std::io::stdin().read_to_end(&mut bytes)?;
            bytes
        }
        Some(_) => anyhow::bail!("usage: write_and_read [--stdin]"),
    };
    println!("1. Follow references in the catalog");
    println!("  the stream is {} bytes", bytes.len());
    read(&bytes).await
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
