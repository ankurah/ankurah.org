//! The short example in the 0.10 announcement. The catalog models an album as a Release.
use ankurah::{
    Ref,
    stream::{Reader, Writer},
};
use catalog_streams::{Artist, Release as Album, Track, sender_key, start_node};

#[tokio::test]
async fn stream_a_stored_track_and_its_album() -> anyhow::Result<()> {
    let ctx = start_node().await?;
    let trx = ctx.begin();
    let artist = trx.create(&Artist { name: "Band".into(), origin: "London".into() }).await?;
    let album = trx
        .create(&Album { artist: Ref::new(artist.id()), year: 2026, label: "Test".into() })
        .await?;
    let track = trx.create(&Track { album: Ref::new(album.id()), number: 2 }).await?;
    let (track_id, album_id) = (track.id(), album.id());
    trx.commit().await?;
    let track = ctx.get::<Track>(track_id).await?;
    let album = ctx.get::<Album>(album_id).await?;
    let key = sender_key();

    let writer = Writer::in_memory(&key);
    writer.insert_entry_point(&track).await?;
    writer.insert(&album).await?;
    let bytes = writer.finish().await?;

    let reader = Reader::new(bytes.as_slice());
    let track = reader.entry_point::<Track>().await?;
    let album = track.album()?.await?;

    assert_eq!(track.number()?, 2);
    assert_eq!(album.year()?, 2026);
    assert_eq!(album.entity_id(), Some(album_id));
    Ok(())
}
