//! Send "Bohemian Rhapsody" with all three of its components, then without its `Track`.
//!
//! Run with: cargo run --bin choose_components
use ankurah::stream::{Reader, Writer};
use catalog_streams::{Artist, Release, Title, Track, sender_key};

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    println!("2. Send some components and not others");

    println!("  sent with Title, Track and Release:");
    describe(&with_track().await?).await?;

    println!("  sent with Title and Release:");
    describe(&without_track().await?).await
}

async fn with_track() -> anyhow::Result<Vec<u8>> {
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
            Release { artist: queen.r(), year: 1975, label: "EMI".into() },
        ))
        .await?;
    Ok(writer.finish().await?)
}

async fn without_track() -> anyhow::Result<Vec<u8>> {
    let writer = Writer::in_memory(&sender_key());
    let queen = writer.insert(Artist { name: "Queen".into(), origin: "London".into() }).await?;

    writer
        .insert_entry_point((
            Title { name: "Bohemian Rhapsody".into() },
            Release { artist: queen.r(), year: 1975, label: "EMI".into() },
        ))
        .await?;
    Ok(writer.finish().await?)
}

/// Read the stream to its end, then look at each component of the entry point.
async fn describe(bytes: &[u8]) -> anyhow::Result<()> {
    let (graph, _) = Reader::new(bytes).read_all().await?;
    graph.require_final_signature(&sender_key().verifying_key())?;
    let bohemian_rhapsody = graph.entry_point()?;

    let title = bohemian_rhapsody.cast::<Title>()?;
    println!("    Title: {}", title.name()?);

    println!("    has Track: {}", bohemian_rhapsody.has::<Track>()?);
    match bohemian_rhapsody.cast::<Track>() {
        Ok(track) => println!("    Track: number {}", track.number()?),
        Err(error) => println!("    Track: error: {error}"),
    }

    let release = bohemian_rhapsody.cast::<Release>()?;
    println!("    Release: {}, {}", release.year()?, release.label()?);
    Ok(())
}
