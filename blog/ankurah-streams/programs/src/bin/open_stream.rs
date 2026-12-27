//! Read from a stream while its sender is still adding to it.
//!
//! Run with: cargo run --bin open_stream
use ankurah::stream::{Reader, SigningSchedule, Writer};
use catalog_streams::{Artist, Release, Title, Track, sender_key};
use tokio_util::compat::{TokioAsyncReadCompatExt, TokioAsyncWriteCompatExt};

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    println!("5. An open stream");

    // A pipe inside this program stands in for a network connection.
    let (output, input) = tokio::io::duplex(4096);
    let sender = sender_key();
    let writer = Writer::new(output.compat_write(), &sender, SigningSchedule::EACH);
    let reader = Reader::new(input.compat()).with_required_signer(&sender.verifying_key())?;

    let black_sabbath =
        writer.insert(Artist { name: "Black Sabbath".into(), origin: "Birmingham".into() }).await?;
    let paranoid = writer
        .insert((
            Title { title: "Paranoid".into() },
            Release { artist: black_sabbath.r(), year: 1970, label: "Vertigo".into() },
        ))
        .await?;
    let sent = writer
        .insert_entry_point((
            Title { title: "Iron Man".into() },
            Track { album: paranoid.r(), number: 4 },
        ))
        .await?;

    let iron_man = reader.entry_point::<Title>().await?;
    println!("  {} has a Release: {}", iron_man.title()?, iron_man.has::<Release>()?);

    // The reader starts to wait first, and the sender adds the release while it waits.
    let single = Release { artist: black_sabbath.r(), year: 1971, label: "Warner Bros.".into() };
    let (release, added) =
        tokio::join!(reader.wait_for::<Release>(&iron_man), sent.add_components(single));
    added?;
    let release = release?;
    println!("  its Release arrived: {}, {}", release.year()?, release.label()?);
    println!("  {} has a Release: {}", iron_man.title()?, iron_man.has::<Release>()?);
    println!("  the reader is at the end: {}", reader.is_complete());

    writer.finish().await?;
    let (graph, _) = reader.read_all().await?;
    println!("  after the sender finished: {}", graph.completion().is_some());
    println!("  signatures: {}", graph.signatures().len());
    Ok(())
}
