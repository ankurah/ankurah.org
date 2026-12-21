//! AnkQL examples from the syntax guide, using the two albums seeded in main.
use super::Album;
use ankurah::{selection, Context};

pub async fn examples(ctx: &Context) -> anyhow::Result<()> {
    // liaison id=syntax-string-eq
    let albums = ctx.fetch::<Album>("name = 'Parade'").await?;
    // liaison end
    assert_eq!(albums.len(), 1);

    // liaison id=syntax-numeric
    let albums = ctx.fetch::<Album>("year > 1985").await?;
    // liaison end
    assert_eq!(albums[0].name()?, "Parade");

    // liaison id=syntax-not-eq
    let albums = ctx.fetch::<Album>("artist != 'Unknown'").await?;
    // liaison end
    assert_eq!(albums.len(), 2);

    // liaison id=syntax-and
    let albums = ctx.fetch::<Album>("year > 1980 AND year < 1990").await?;
    // liaison end
    assert_eq!(albums.len(), 2);

    // liaison id=syntax-or
    let albums = ctx.fetch::<Album>("artist = 'Prince' OR artist = 'Madonna'").await?;
    // liaison end
    assert_eq!(albums.len(), 2);

    // liaison id=syntax-combined
    let albums = ctx
        .fetch::<Album>("(artist = 'Prince' OR artist = 'Madonna') AND year > 1985")
        .await?;
    // liaison end
    assert_eq!(albums.len(), 1);

    // liaison id=syntax-in
    let albums = ctx.fetch::<Album>("year IN (1984, 1985, 1986)").await?;
    // liaison end
    assert_eq!(albums.len(), 2);

    // liaison id=syntax-order-desc
    let albums = ctx.fetch::<Album>("year > 1980 ORDER BY year DESC").await?;
    // liaison end
    assert_eq!(albums[0].year()?, 1986);

    // liaison id=syntax-order-asc
    let albums = ctx.fetch::<Album>("true ORDER BY name ASC").await?;
    // liaison end
    assert_eq!(albums[0].name()?, "Parade");

    // liaison id=syntax-all
    let albums = ctx.fetch::<Album>("true").await?;
    // liaison end
    assert_eq!(albums.len(), 2);

    // liaison id=syntax-string-literal
    let albums = ctx.fetch::<Album>("name = 'Purple Rain'").await?;
    // liaison end
    assert_eq!(albums[0].year()?, 1984);

    // liaison id=livequery-rust
    let albums = ctx.query::<Album>("year > 1985")?;
    // liaison end
    albums.wait_initialized().await?;
    assert_eq!(albums.ids().len(), 1);

    // liaison id=query-quoted-literal
    let artist = "Prince";
    let live = ctx.query::<Album>(selection!("artist = {} AND year > 1985", artist))?;
    // liaison end
    live.wait_initialized().await?;
    assert_eq!(live.ids(), albums.ids());

    // liaison id=syntax-first
    let album = ctx.fetch_one::<Album>("name = 'Purple Rain'").await?;
    // liaison end
    assert_eq!(album.unwrap().year()?, 1984);

    // liaison id=syntax-count
    let count = ctx.fetch::<Album>("year > 1985").await?.len();
    // liaison end
    assert_eq!(count, 1);

    Ok(())
}
