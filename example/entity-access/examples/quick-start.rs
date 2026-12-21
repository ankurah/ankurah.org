// liaison id=program
use ankurah::{policy::DEFAULT_CONTEXT, Component, Node, PermissiveAgent};
use ankurah_storage_sled::SledStorageEngine;
use std::sync::Arc;

#[derive(Component, Debug)]
pub struct Album {
    name: String,
    artist: String,
    year: i32,
}

#[tokio::main(flavor = "current_thread")]
async fn main() -> anyhow::Result<()> {
    let storage = SledStorageEngine::new_test()?;
    let node = Node::new_durable(Arc::new(storage), PermissiveAgent::new());
    node.wait_ready().await?;
    let ctx = node.context_async(DEFAULT_CONTEXT).await?;

    let trx = ctx.begin();
    trx.create(&Album {
        name: "Purple Rain".into(),
        artist: "Prince".into(),
        year: 1983, // We'll correct this below.
    })
    .await?;
    trx.commit().await?;

    let albums = ctx.fetch::<Album>("artist = 'Prince'").await?;
    let album = &albums[0];
    println!("{} ({})", album.name()?, album.year()?);

    let releases = ctx.query::<Album>("year = 1984")?;
    releases.wait_initialized().await?;
    println!("1984 releases before edit: {}", releases.ids().len());

    let trx = ctx.begin();
    album.edit(&trx)?.year()?.set(&1984)?;
    trx.commit().await?;

    println!("1984 releases after edit: {}", releases.ids().len());
    println!("{} ({})", album.name()?, album.year()?);
    Ok(())
}
// liaison end
