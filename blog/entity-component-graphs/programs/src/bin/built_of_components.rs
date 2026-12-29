//! Give tracks, albums and podcast episodes a common Title, then query them together.
//!
//! Run with: cargo run --bin built_of_components
use ankurah::{Component, Context, Entity, EntityId, Ref, selection};
use artist_album_track::{print_entity, property_named, short_id, start_node};

/// Shared by albums, tracks and podcast episodes.
#[derive(Component)]
#[component(mint = "../../tests/title.evpack")]
pub struct Title {
    pub name: String,
}

/// Details specific to the album.
#[derive(Component)]
pub struct Album {
    pub artist: Ref<Artist>,
    pub year: i32,
    pub label: String,
}

/// On each track.
#[derive(Component)]
pub struct Track {
    pub album: Ref<Album>,
    pub number: i32,
}

/// On the artist.
#[derive(Component)]
pub struct Artist {
    pub name: String,
    pub origin: String,
}

/// A direct audio source, shared with the application that offers playback.
#[derive(Component)]
#[component(mint = "../../tests/playable.evpack")]
pub struct Playable {
    pub url: String,
}

/// Added to the catalog later. Neither search query needs this definition.
#[derive(Component)]
pub struct PodcastEpisode {
    pub number: i32,
}

/// This is all the search application needs to list titles.
async fn list_titles(ctx: &Context) -> anyhow::Result<Vec<TitleView>> {
    let titles = ctx.fetch::<Title>("true ORDER BY name").await?;
    for title in &titles {
        println!("{}", title.name()?);
    }
    Ok(titles)
}

fn check_titles(titles: &[TitleView], expected: &[(EntityId, &str)]) -> anyhow::Result<()> {
    assert_eq!(titles.len(), expected.len());
    for (title, (id, name)) in titles.iter().zip(expected) {
        assert_eq!(title.id(), *id);
        assert_eq!(title.name()?, *name);
    }
    Ok(())
}

/// The search list needs titles only. The playback queue also needs the URLs.
async fn check_search(
    ctx: &Context,
    all: &[(EntityId, &str)],
    playable: &[(EntityId, &str, &str)],
) -> anyhow::Result<()> {
    println!("All titles");
    check_titles(&list_titles(ctx).await?, all)?;
    let matches = ctx.fetch::<Title>(selection!(MEMBEROF({Playable}) ORDER BY name)).await?;
    let expected: Vec<_> = playable.iter().map(|&(id, name, _)| (id, name)).collect();
    check_titles(&matches, &expected)?;
    println!("Playable only");
    for title in matches {
        println!("{}", title.name()?);
    }

    let queue = ctx.fetch::<(Title, Playable)>("true ORDER BY name").await?;
    assert_eq!(queue.len(), playable.len());
    for ((title, source), &(id, name, url)) in queue.into_iter().zip(playable) {
        assert_eq!(title.id(), id);
        assert_eq!(source.id(), id);
        assert_eq!(title.name()?, name);
        assert_eq!(source.url()?, url);
    }
    Ok(())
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
            Album { artist: Ref::new(queen), year: 1981, label: "EMI".into() },
        ))
        .await?;
    let greatest_hits = title.id();

    let (title, _, _) = trx
        .create(&(
            Title { name: "Another One Bites the Dust".into() },
            Track { album: Ref::new(greatest_hits), number: 2 },
            Playable { url: "https://audio.example/another".into() },
        ))
        .await?;
    let another_one = title.id();

    let title = Title { name: "Bohemian Rhapsody".into() };
    let track = Track { album: Ref::new(greatest_hits), number: 1 };
    let (title, track) = trx.create(&(title, track)).await?;
    assert_eq!(title.id(), track.id());
    let bohemian_rhapsody = title.id();

    trx.commit().await?;

    for id in [queen, greatest_hits, another_one, bohemian_rhapsody] {
        print_entity(&ctx, id).await?;
    }

    println!("\n2. One query for Title finds the album and both tracks");
    let titles = list_titles(&ctx).await?;
    let expected = [
        (another_one, "Another One Bites the Dust"),
        (bohemian_rhapsody, "Bohemian Rhapsody"),
        (greatest_hits, "Greatest Hits"),
    ];
    check_titles(&titles, &expected)?;

    // Both Artist and Title declare a name. This fetch asks for Title, so qualifying
    // the sort key explicitly must give us the same entities in the same order.
    let qualified = ctx.fetch::<Title>("true ORDER BY Title::name").await?;
    check_titles(&qualified, &expected)?;
    for title in titles {
        let (property, _) = property_named(&ctx.get::<Entity>(title.id()).await?, "name")?;
        println!("  {}: Title.name is property {}", title.name()?, short_id(property));
    }

    let another = (another_one, "Another One Bites the Dust", "https://audio.example/another");
    println!("\n3. Only the second track has an audio source");
    check_search(&ctx, &expected, &[another]).await?;

    println!("\n4. Add an audio source to the existing first track");
    let audio = Playable { url: "https://audio.example/bohemian".into() };
    let trx = ctx.begin();
    let track = trx.get::<Track>(&bohemian_rhapsody).await?;
    track.add_components(audio).await?;
    trx.commit().await?;
    let track = ctx.get::<Track>(bohemian_rhapsody).await?;
    assert_eq!(track.album()?.await?.id(), greatest_hits);
    assert_eq!(track.number()?, 1);
    print_entity(&ctx, bohemian_rhapsody).await?;
    let bohemian = (bohemian_rhapsody, "Bohemian Rhapsody", "https://audio.example/bohemian");
    check_search(&ctx, &expected, &[another, bohemian]).await?;

    println!("\n5. Add a podcast episode to the catalog");
    let trx = ctx.begin();
    let (title, _, _) = trx
        .create(&(
            Title { name: "Backstage".into() },
            Playable { url: "https://audio.example/backstage".into() },
            PodcastEpisode { number: 7 },
        ))
        .await?;
    let episode = title.id();
    trx.commit().await?;
    print_entity(&ctx, episode).await?;
    let backstage = (episode, "Backstage", "https://audio.example/backstage");
    check_search(
        &ctx,
        &[expected[0], (episode, "Backstage"), expected[1], expected[2]],
        &[another, backstage, bohemian],
    )
    .await?;
    Ok(())
}
