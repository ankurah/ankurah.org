//! Run the Tree and Diamond examples from the Stream guide with a two-track playlist.
use ankurah::{
    Component, Ref,
    stream::{Reader, Writer},
};
use catalog_streams::{Title, sender_key};

#[derive(Component)]
#[component(mint = "../../minted/playlist.evpack")]
pub struct Playlist {
    pub first: Ref<Title>,
    pub second: Ref<Title>,
}

#[derive(Component)]
#[component(mint = "../../minted/albumref.evpack")]
pub struct AlbumRef {
    pub album: Ref<Title>,
}

fn title(name: &str) -> Title {
    Title { name: name.into() }
}

// A is the playlist, B and C are tracks, and D is the album.
async fn leaves_first() -> anyhow::Result<Vec<u8>> {
    let writer = Writer::in_memory(&sender_key());
    let album = writer.insert(title("Greatest Hits")).await?;
    let second = writer.insert(title("Another One Bites the Dust")).await?;
    let first = writer.insert((title("Bohemian Rhapsody"), AlbumRef { album: album.r() })).await?;
    writer.insert_entry_point(Playlist { first: first.r(), second: second.r() }).await?;
    Ok(writer.finish().await?)
}

// Reserve the references so A can precede both tracks. In the diamond, both tracks point to D.
async fn root_first(shared_album: bool) -> anyhow::Result<Vec<u8>> {
    let writer = Writer::in_memory(&sender_key());
    let first = writer.reserve().await?;
    let second = writer.reserve().await?;
    let album = writer.reserve().await?;
    writer.insert_entry_point(Playlist { first: first.r(), second: second.r() }).await?;
    writer.fill(first, (title("Bohemian Rhapsody"), AlbumRef { album: album.r() })).await?;
    let song = title("Another One Bites the Dust");
    if shared_album {
        writer.fill(second, (song, AlbumRef { album: album.r() })).await?;
    } else {
        writer.fill(second, song).await?;
    }
    writer.fill(album, title("Greatest Hits")).await?;
    Ok(writer.finish().await?)
}

async fn read_reply(bytes: &[u8]) -> anyhow::Result<()> {
    let (graph, _) = Reader::new(bytes).read_all().await?;
    println!("Complete graph: {} entities", graph.entities().len());

    for entity in graph.entities() {
        if let Some(title) = entity.get_opt::<Title>()? {
            println!("  {}", title.name);
        }
    }

    // Start over with the same bytes. Stop as soon as the first title is available.
    let reader = Reader::new(bytes);
    let playlist = reader.entry_point::<Playlist>().await?;
    let first = playlist.first()?.await?;
    println!("First track: {} ({} entities in memory)", first.name()?, reader.graph().entities().len());
    Ok(())
}

// Save each reference before dropping the view that supplied it.
async fn tree(bytes: &[u8]) -> anyhow::Result<[usize; 4]> {
    let reader = Reader::new(bytes);
    let count = || reader.graph().entities().len();
    let playlist = reader.entry_point::<Playlist>().await?.take();
    let a = count();
    let first = playlist.first()?;
    let second = playlist.second()?;
    drop(playlist);

    let first = first.await?.take();
    let b = count();
    let album = first.cast::<AlbumRef>()?.album()?;
    drop(first);

    let second = second.await?.take();
    let c = count();
    drop(second);

    let album = album.await?.take();
    let d = count();
    drop(album);
    Ok([a, b, c, d])
}

async fn diamond(bytes: &[u8]) -> anyhow::Result<()> {
    let reader = Reader::new(bytes);
    let playlist = reader.entry_point::<Playlist>().await?;
    let first = playlist.first()?.await?;
    let second = playlist.second()?.await?;
    let via_first = first.cast::<AlbumRef>()?.album()?.await?;
    let via_second = second.cast::<AlbumRef>()?.album()?.await?;
    println!("Shared album: {} and {} both refer to {}", first.name()?, second.name()?, via_first.name()?);
    assert_eq!(via_first.name()?, via_second.name()?);
    assert_eq!(reader.graph().entities().len(), 4);
    Ok(())
}

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    let leaves = leaves_first().await?;
    let root = root_first(false).await?;
    for (order, bytes, expected) in [("Leaves first", &leaves, [4, 3, 2, 1]), ("Root first", &root, [1, 1, 1, 1])] {
        println!("{order}");
        read_reply(bytes).await?;
        let counts = tree(bytes).await?;
        println!("Entities in memory when taking A, B, C, D: {counts:?}");
        assert_eq!(counts, expected);
    }
    diamond(&root_first(true).await?).await
}

#[tokio::test]
async fn encoded_sizes() -> anyhow::Result<()> {
    for (value, expected) in [("Bohemian Rhapsody".to_owned(), 317), ("x".repeat(4096), 4396)] {
        let writer = Writer::in_memory(&sender_key());
        writer.insert_entry_point(title(&value)).await?;
        let bytes = writer.finish().await?;
        assert_eq!(bytes.len(), expected);
        let reader = Reader::new(bytes.as_slice());
        assert_eq!(reader.entry_point::<Title>().await?.name()?, value);
    }
    for (shared_album, expected) in [(false, 679), (true, 701)] {
        let bytes = root_first(shared_album).await?;
        assert_eq!(bytes.len(), expected);
        let (graph, _) = Reader::new(bytes.as_slice()).read_all().await?;
        let mut names = Vec::new();
        for entity in graph.entities() {
            if let Some(title) = entity.get_opt::<Title>()? {
                names.push(title.name);
            }
        }
        assert_eq!(names, ["Bohemian Rhapsody", "Another One Bites the Dust", "Greatest Hits"]);
    }
    Ok(())
}
