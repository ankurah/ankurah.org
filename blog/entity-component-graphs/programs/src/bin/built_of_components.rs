//! The same artist and album with two of its tracks, as kinds of thing built of components.
//!
//! Run with: cargo run --bin built_of_components
use ankurah::{Component, Entity, Ref};
use artist_album_track::{print_entity, property_named, short_id, start_node};

/// On the album and on each track.
#[derive(Component)]
#[component(mint = "../../tests/title.evpack")]
pub struct Title {
    pub name: String,
}

/// On the album. Added to "Bohemian Rhapsody" later.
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
    let queen = trx.create(&Artist { name: "Queen".into(), origin: "London".into() }).await?.id();

    let (title, _) = trx
        .create(&(
            Title { name: "Greatest Hits".into() },
            Release { artist: Ref::new(queen), year: 1981, label: "EMI".into() },
        ))
        .await?;
    let greatest_hits = title.id();

    let (title, _) = trx
        .create(&(
            Title { name: "Another One Bites the Dust".into() },
            Track { album: Ref::new(greatest_hits), number: 2 },
        ))
        .await?;
    let another_one = title.id();

    let (title, _) = trx
        .create(&(
            Title { name: "Bohemian Rhapsody".into() },
            Track { album: Ref::new(greatest_hits), number: 1 },
        ))
        .await?;
    let bohemian_rhapsody = title.id();

    trx.commit().await?;

    for id in [queen, greatest_hits, another_one, bohemian_rhapsody] {
        print_entity(&ctx, id).await?;
    }

    println!("\n2. One query for Title finds the album and both tracks");
    let mut titled = Vec::new();
    for title in ctx.fetch::<Title>("true").await? {
        let (property, _) = property_named(&ctx.get::<Entity>(title.id()).await?, "name")?;
        titled.push(format!("{}: Title.name is property {}", title.name()?, short_id(property)));
    }
    titled.sort();
    for line in titled {
        println!("  {line}");
    }

    let before = sorted_titles(&ctx).await?;
    assert_eq!(before, ["Another One Bites the Dust", "Bohemian Rhapsody", "Greatest Hits"]);

    println!("\n3. Bohemian Rhapsody gets a Release of its own, in a later transaction");
    println!("  before:");
    print_entity(&ctx, bohemian_rhapsody).await?;
    print_entity(&ctx, another_one).await?;

    let trx = ctx.begin();
    let single = Release { artist: Ref::new(queen), year: 1975, label: "EMI".into() };
    trx.get::<Track>(&bohemian_rhapsody).await?.add_components(single).await?;
    trx.commit().await?;

    assert_eq!(sorted_titles(&ctx).await?, before);
    println!("  after:");
    print_entity(&ctx, bohemian_rhapsody).await?;
    print_entity(&ctx, another_one).await?;

    println!("\n4. One query for Release finds an album and a single");
    let mut releases = Vec::new();
    for release in ctx.fetch::<Release>("true").await? {
        let title = ctx.get::<Title>(release.id()).await?;
        releases.push(format!("{}, {}, {}", title.name()?, release.year()?, release.label()?));
    }
    releases.sort();
    for line in releases {
        println!("  {line}");
    }

    println!("\n5. Following references from Bohemian Rhapsody");
    let track = ctx.get::<Track>(bohemian_rhapsody).await?;
    let album = track.album()?.await?;
    println!("  Track.album, then its Title: {}", album.cast::<TitleView>()?.name()?);
    let artist = album.artist()?.await?;
    println!("  that album's Release.artist: {}", artist.name()?);

    Ok(())
}

async fn sorted_titles(ctx: &ankurah::Context) -> anyhow::Result<Vec<String>> {
    let titles = ctx.fetch::<Title>("true").await?;
    let mut names = Vec::new();
    for title in titles {
        names.push(title.name()?);
    }
    names.sort();
    Ok(names)
}
