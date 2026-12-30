//! Send and receive a single Title with the same definition used in storage.
use ankurah::stream::{Reader, Writer};
use catalog_streams::{Title, sender_key};

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    let signer = sender_key();
    let title = Title { name: "Bohemian Rhapsody".into() };
    let writer = Writer::in_memory(&signer);
    writer.insert_entry_point(title).await?;
    let bytes = writer.finish().await?;

    let reader = Reader::new(bytes.as_slice());
    let title = reader.entry_point::<Title>().await?;
    assert_eq!(title.name()?, "Bohemian Rhapsody");
    println!("{}", title.name()?);
    Ok(())
}
