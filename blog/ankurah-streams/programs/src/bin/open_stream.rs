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

    let queen = writer.insert(Artist { name: "Queen".into(), origin: "London".into() }).await?;
    let greatest_hits = writer
        .insert((
            Title { name: "Greatest Hits".into() },
            Release { artist: queen.r(), year: 1981, label: "EMI".into() },
        ))
        .await?;
    let sent = writer
        .insert_entry_point((
            Title { name: "Bohemian Rhapsody".into() },
            Track { album: greatest_hits.r(), number: 1 },
        ))
        .await?;

    let bohemian_rhapsody = reader.entry_point::<Title>().await?;
    println!(
        "  {} has a Release: {}",
        bohemian_rhapsody.name()?,
        bohemian_rhapsody.has::<Release>()?
    );

    // The reader starts to wait first, and the sender adds the release while it waits.
    let single = Release { artist: queen.r(), year: 1975, label: "EMI".into() };
    let (release, added) =
        tokio::join!(reader.wait_for::<Release>(&bohemian_rhapsody), sent.add_components(single));
    added?;
    let release = release?;
    println!("  its Release arrived: {}, {}", release.year()?, release.label()?);
    println!(
        "  {} has a Release: {}",
        bohemian_rhapsody.name()?,
        bohemian_rhapsody.has::<Release>()?
    );
    println!("  the reader is at the end: {}", reader.is_complete());

    writer.finish().await?;
    let (graph, _) = reader.read_all().await?;
    println!("  after the sender finished: {}", graph.completion().is_some());
    println!("  signatures: {}", graph.signatures().len());
    Ok(())
}
