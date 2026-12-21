use ankurah::{policy::DEFAULT_CONTEXT, property::Json, Component, Node, PermissiveAgent, Ref};
use ankurah_storage_sled::SledStorageEngine;
use std::sync::Arc;

// liaison id=types
#[derive(Component, Debug)]
pub struct Artist {
    name: String,
}

#[derive(Component, Debug)]
pub struct Song {
    title: String,
    artist: Ref<Artist>,
    metadata: Json,
}
// liaison end

#[tokio::main(flavor = "current_thread")]
async fn main() -> anyhow::Result<()> {
    let storage = SledStorageEngine::new_test()?;
    let node = Node::new_durable(Arc::new(storage), PermissiveAgent::new());
    node.wait_ready().await?;
    let ctx = node.context_async(DEFAULT_CONTEXT).await?;

    // liaison id=related
    let trx = ctx.begin();
    let artist = trx
        .create(&Artist {
            name: "Radiohead".into(),
        })
        .await?;
    let song = trx
        .create(&Song {
            title: "Paranoid Android".into(),
            artist: Ref::new(artist.id()),
            metadata: Json::new(serde_json::json!({
                "genre": "rock",
                "bpm": 120,
                "tags": ["guitar", "drums"]
            })),
        })
        .await?;
    let id = song.id();
    trx.commit().await?;
    // liaison end

    // liaison id=traverse
    let songs = ctx.fetch::<Song>("title = 'Paranoid Android'").await?;
    let artist = songs[0].artist()?.await?;
    println!("Artist: {}", artist.name()?);
    // liaison end
    assert_eq!(artist.name()?, "Radiohead");

    // liaison id=json
    let rock = ctx.fetch::<Song>("metadata.genre = 'rock'").await?;
    let fast = ctx.fetch::<Song>("metadata.bpm > 100").await?;
    // liaison end
    assert_eq!(rock[0].id(), id);
    assert_eq!(fast[0].id(), id);
    Ok(())
}
