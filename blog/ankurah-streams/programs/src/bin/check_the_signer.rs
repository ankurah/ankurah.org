//! Read the same bytes with one key required, with another, and with none; then alter them.
//!
//! Run with: cargo run --bin check_the_signer
use ankurah::stream::{Error, Reader};
use anyhow::Context as _;
use catalog_streams::{Title, another_key, catalog_stream, sender_key};

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    let sender = sender_key().verifying_key();
    let another = another_key().verifying_key();
    let bytes = catalog_stream().await?;

    println!("4. Whose signature");
    println!("  the first title, with a key required:");
    let reader = Reader::new(bytes.as_slice()).with_required_signer(&sender)?;
    report("the sender's key", first_title(&reader).await);
    let reader = Reader::new(bytes.as_slice()).with_required_signer(&another)?;
    report("another key", first_title(&reader).await);

    println!("  who signed the complete stream:");
    let (graph, _) = Reader::new(bytes.as_slice()).read_all().await?;
    let signed = graph.require_final_signature(&sender);
    report(
        "the sender's key",
        signed.map(|s| format!("final signature: {}", s.boundary().finality)),
    );
    let signed = graph.require_final_signature(&another);
    report("another key", signed.map(|s| format!("final signature: {}", s.boundary().finality)));

    println!("  one letter altered on the way:");
    let altered = alter(bytes)?;
    let reader = Reader::new(altered.as_slice()).with_required_signer(&sender)?;
    report("the sender's key required", first_title(&reader).await);
    let reader = Reader::new(altered.as_slice());
    report("no key required, first title", first_title(&reader).await);
    let end = reader.read_all().await;
    report("no key required, to the end", end.map(|(graph, _)| format!("{graph:?}")));

    Ok(())
}

/// The title of the entry point.
async fn first_title(reader: &Reader<'_, &[u8]>) -> Result<String, Error> {
    reader.entry_point::<Title>().await?.name()
}

fn report(what: &str, result: Result<String, Error>) {
    match result {
        Ok(found) => println!("    {what}: {found}"),
        Err(error) => println!("    {what}: error: {error}"),
    }
}

/// Turn "Bohemian Rhapsody" into "Bohemian RhapsodY". The values in a stream are signed, not encrypted.
fn alter(mut bytes: Vec<u8>) -> anyhow::Result<Vec<u8>> {
    let title = b"Bohemian Rhapsody";
    let start = bytes.windows(title.len()).position(|w| w == title).context("no such title")?;

    bytes[start + title.len() - 1] = b'Y';
    Ok(bytes)
}
