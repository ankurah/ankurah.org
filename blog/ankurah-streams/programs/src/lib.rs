//! What the programs share: the four components, the example keys, a whole catalog as one stream,
//! and starting a node.
use ankurah::{
    Component, Context, Node, PermissiveAgent, Ref,
    policy::DEFAULT_CONTEXT,
    stream::{SigningKey, Writer},
};
use ankurah_storage_sled::SledStorageEngine;
use std::sync::Arc;

// Each file in `minted/` fixes the IDs of one component and its properties, so that whoever
// declares the component with that file means the same component.

/// On an album and on a track.
#[derive(Component)]
#[component(mint = "../minted/title.evpack")]
pub struct Title {
    pub name: String,
}

/// On an album, and on a track that was also released on its own.
#[derive(Component)]
#[component(mint = "../minted/release.evpack")]
pub struct Release {
    pub artist: Ref<Artist>,
    pub year: i32,
    pub label: String,
}

/// On a track.
#[derive(Component)]
#[component(mint = "../minted/track.evpack")]
pub struct Track {
    pub album: Ref<Release>,
    pub number: i32,
}

/// On an artist.
#[derive(Component)]
#[component(mint = "../minted/artist.evpack")]
pub struct Artist {
    pub name: String,
    pub origin: String,
}

/// The sender's key. It is written out here for the example only: never use it for anything else.
pub fn sender_key() -> SigningKey {
    SigningKey::from_bytes(&[42; 32])
}

/// A key that the sender does not hold. Also for the example only.
pub fn another_key() -> SigningKey {
    SigningKey::from_bytes(&[7; 32])
}

/// The artist, the album and both tracks in one stream, with "Bohemian Rhapsody" as the entry point.
pub async fn catalog_stream() -> anyhow::Result<Vec<u8>> {
    let writer = Writer::in_memory(&sender_key());

    let queen = writer.insert(Artist { name: "Queen".into(), origin: "London".into() }).await?;
    let greatest_hits = writer
        .insert((
            Title { name: "Greatest Hits".into() },
            Release { artist: queen.r(), year: 1981, label: "EMI".into() },
        ))
        .await?;
    writer
        .insert((
            Title { name: "Another One Bites the Dust".into() },
            Track { album: greatest_hits.r(), number: 2 },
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

/// Start a durable node with temporary storage and return a context on it. Its policy permits
/// everything: do not use it where access matters.
pub async fn start_node() -> anyhow::Result<Context> {
    let node = Node::new_durable(Arc::new(SledStorageEngine::new_test()?), PermissiveAgent::new());

    Ok(node.context_async(DEFAULT_CONTEXT).await?)
}
