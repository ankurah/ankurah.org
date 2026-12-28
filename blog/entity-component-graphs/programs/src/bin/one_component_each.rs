//! An artist, an album and a track, with one component for each kind of thing.
//!
//! Run with: cargo run --bin one_component_each
use ankurah::{Component, Entity, Ref};
use artist_album_track::{print_entity, property_named, short_id, start_node};

#[derive(Component)]
pub struct Artist {
    pub name: String,
    pub origin: String,
}

#[derive(Component)]
pub struct Album {
    pub title: String,
    pub artist: Ref<Artist>,
    pub year: i32,
    pub label: String,
}

#[derive(Component)]
pub struct Track {
    pub title: String,
    pub album: Ref<Album>,
    pub number: i32,
}

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    let ctx = start_node().await?;

    println!("1. Three entities, each with one component");
    let trx = ctx.begin();
    let queen = trx.create(&Artist { name: "Queen".into(), origin: "London".into() }).await?.id();
    let greatest_hits = trx
        .create(&Album {
            title: "Greatest Hits".into(),
            artist: Ref::new(queen),
            year: 1981,
            label: "EMI".into(),
        })
        .await?
        .id();
    let bohemian_rhapsody = trx
        .create(&Track {
            title: "Bohemian Rhapsody".into(),
            album: Ref::new(greatest_hits),
            number: 1,
        })
        .await?
        .id();
    trx.commit().await?;

    for id in [queen, greatest_hits, bohemian_rhapsody] {
        print_entity(&ctx, id).await?;
    }

    println!("\n2. Album.title and Track.title are two different properties");
    let (album_title, _) = property_named(&ctx.get::<Entity>(greatest_hits).await?, "title")?;
    let (track_title, _) = property_named(&ctx.get::<Entity>(bohemian_rhapsody).await?, "title")?;
    println!("  Album.title: property {}", short_id(album_title));
    println!("  Track.title: property {}", short_id(track_title));
    println!("  same property: {}", album_title == track_title);

    println!("\n3. A query for everything with a title must name each kind");
    for query in [
        "album::title IS NOT NULL",
        "track::title IS NOT NULL",
        "album::title IS NOT NULL OR track::title IS NOT NULL",
    ] {
        let mut titles = Vec::new();
        for entity in ctx.fetch::<Entity>(query).await? {
            let (_, title) = property_named(&entity, "title")?;
            titles.push(title.to_string());
        }
        titles.sort();

        println!("  {query}");
        println!("    found {}: {}", titles.len(), titles.join(", "));
    }

    Ok(())
}
