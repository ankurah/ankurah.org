//! Send "Iron Man" with all three of its components, then without its `Track`.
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
            Release { artist: black_sabbath.r(), year: 1971, label: "Warner Bros.".into() },
        ))
        .await?;
    Ok(writer.finish().await?)
}

async fn without_track() -> anyhow::Result<Vec<u8>> {
    let writer = Writer::in_memory(&sender_key());
    let black_sabbath =
        writer.insert(Artist { name: "Black Sabbath".into(), origin: "Birmingham".into() }).await?;

    writer
        .insert_entry_point((
            Title { title: "Iron Man".into() },
            Release { artist: black_sabbath.r(), year: 1971, label: "Warner Bros.".into() },
        ))
        .await?;
    Ok(writer.finish().await?)
}

/// Read the stream to its end, then look at each component of the entry point.
async fn describe(bytes: &[u8]) -> anyhow::Result<()> {
    let (graph, _) = Reader::new(bytes).read_all().await?;
    graph.require_final_signature(&sender_key().verifying_key())?;
    let iron_man = graph.entry_point()?;

    let title = iron_man.cast::<Title>()?;
    println!("    Title: {}", title.title()?);

    println!("    has Track: {}", iron_man.has::<Track>()?);
    match iron_man.cast::<Track>() {
        Ok(track) => println!("    Track: number {}", track.number()?),
        Err(error) => println!("    Track: error: {error}"),
    }

    let release = iron_man.cast::<Release>()?;
    println!("    Release: {}, {}", release.year()?, release.label()?);
    Ok(())
}
