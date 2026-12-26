//! The same artist and album with two of its tracks, as kinds of thing built of components.
//!
//! Run with: cargo run --bin built_of_components
use ankurah::{Component, Entity, Ref};
use artist_album_track::{print_entity, property_named, short_id, start_node};

/// On the album and on each track.
#[derive(Component)]
pub struct Title {
    pub title: String,
}

/// On the album. Added to "Iron Man" later.
#[derive(Component)]
pub struct Release {
    pub artist: Ref<Artist>,
    pub year: i32,
    pub label: String,
}

/// On each track.
#[derive(Component)]
pub struct Track {
    pub album: Ref<Release>,
    pub number: i32,
}

/// On the artist.
#[derive(Component)]
pub struct Artist {
    pub name: String,
    pub origin: String,
}

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    let ctx = start_node().await?;

    println!("1. Four entities, each created with its components");
    let trx = ctx.begin();
    let black_sabbath = trx
        .create(&Artist { name: "Black Sabbath".into(), origin: "Birmingham".into() })
        .await?
        .id();

    let (title, _) = trx
        .create(&(
            Title { title: "Paranoid".into() },
            Release { artist: Ref::new(black_sabbath), year: 1970, label: "Vertigo".into() },
        ))
        .await?;
    let paranoid = title.id();

    let (title, _) = trx
        .create(&(
            Title { title: "War Pigs".into() },
            Track { album: Ref::new(paranoid), number: 1 },
        ))
        .await?;
    let war_pigs = title.id();

    let (title, _) = trx
        .create(&(
            Title { title: "Iron Man".into() },
            Track { album: Ref::new(paranoid), number: 4 },
        ))
        .await?;
    let iron_man = title.id();

    trx.commit().await?;

    for id in [black_sabbath, paranoid, war_pigs, iron_man] {
        print_entity(&ctx, id).await?;
    }

    println!("\n2. One query for Title finds the album and both tracks");
    let mut titled = Vec::new();
    for title in ctx.fetch::<Title>("true").await? {
        let (property, _) = property_named(&ctx.get::<Entity>(title.id()).await?, "title")?;
        titled.push(format!("{}: title is property {}", title.title()?, short_id(property)));
    }
    titled.sort();
    for line in titled {
        println!("  {line}");
    }

    println!("\n3. Iron Man gets a Release of its own, in a later transaction");
    println!("  before:");
    print_entity(&ctx, iron_man).await?;
    print_entity(&ctx, war_pigs).await?;

    let trx = ctx.begin();
    let single =
        Release { artist: Ref::new(black_sabbath), year: 1971, label: "Warner Bros.".into() };
    trx.get::<Track>(&iron_man).await?.add_components(single).await?;
    trx.commit().await?;

    println!("  after:");
    print_entity(&ctx, iron_man).await?;
    print_entity(&ctx, war_pigs).await?;

    println!("\n4. One query for Release finds an album and a single");
    let mut releases = Vec::new();
    for release in ctx.fetch::<Release>("true").await? {
        let title = ctx.get::<Title>(release.id()).await?;
        releases.push(format!("{}, {}, {}", title.title()?, release.year()?, release.label()?));
    }
    releases.sort();
    for line in releases {
        println!("  {line}");
    }

    println!("\n5. Following references from Iron Man");
    let track = ctx.get::<Track>(iron_man).await?;
    let album = track.album()?.await?;
    println!("  Track.album, then its Title: {}", album.cast::<TitleView>()?.title()?);
    let artist = album.artist()?.await?;
    println!("  that album's Release.artist: {}", artist.name()?);

    Ok(())
}
