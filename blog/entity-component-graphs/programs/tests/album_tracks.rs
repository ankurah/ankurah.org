//! Component membership in the Ankurah 0.10 announcement.
use ankurah::{Component, Ref};
use artist_album_track::start_node;

#[derive(Component)]
#[component(mint = "title.evpack")]
pub struct Title {
    pub name: String,
}

#[derive(Component)]
pub struct Album {
    pub year: i32,
}

#[derive(Component)]
pub struct Track {
    pub album: Ref<Album>,
    pub number: i32,
}

#[derive(Component)]
pub struct Duration {
    pub seconds: i32,
}

#[tokio::test]
async fn fetch_the_tracks_on_one_album() -> anyhow::Result<()> {
    let ctx = start_node().await?;
    let trx = ctx.begin();
    let album =
        trx.create(&(Title { name: "Greatest Hits".into() }, Album { year: 1981 })).await?.0.id();
    let other = trx.create(&(Title { name: "Second".into() }, Album { year: 2026 })).await?.0.id();

    for (id, number, title, seconds) in [
        (album, 2, "Another One Bites the Dust", 215),
        (album, 3, "Killer Queen", 181),
        (other, 1, "Overture", 120),
    ] {
        trx.create(&(
            Track { album: Ref::new(id), number },
            Title { name: title.into() },
            Duration { seconds },
        ))
        .await?;
    }
    // Same album, but the recording length hasn't been added yet.
    let bohemian_rhapsody = trx
        .create(&(
            Track { album: Ref::new(album), number: 1 },
            Title { name: "Bohemian Rhapsody".into() },
        ))
        .await?
        .0
        .id();
    trx.commit().await?;

    let titles = ctx.query::<Title>("true")?;
    titles.wait_initialized().await?;
    assert_eq!(titles.ids().len(), 6); // Both albums and all four tracks.
    let first = ctx.get::<Title>(bohemian_rhapsody).await?;
    assert_eq!(first.name()?, "Bohemian Rhapsody");
    assert_eq!(ctx.get::<Title>(album).await?.name()?, "Greatest Hits");
    assert_eq!(ctx.fetch::<(Track, Title)>(("album = ?", album)).await?.len(), 3);

    let tracks = ctx.fetch::<(Track, Title, Duration)>(("album = ?", album)).await?;
    let live = ctx.query::<(Track, Title, Duration)>(("album = ?", album))?;
    live.wait_initialized().await?;
    let mut ids = Vec::new();
    let mut results = Vec::new();
    for (track, title, duration) in tracks {
        ids.push(track.id());
        assert_eq!(track.id(), title.id());
        assert_eq!(track.id(), duration.id());
        results.push((track.number()?, title.name()?, duration.seconds()?));
    }
    results.sort();
    assert_eq!(
        results,
        [(2, "Another One Bites the Dust".into(), 215), (3, "Killer Queen".into(), 181)]
    );
    ids.sort();
    let mut live_ids = live.ids();
    live_ids.sort();
    assert_eq!(live_ids, ids);

    // Writing out the three membership checks shouldn't change the result.
    let expanded = ctx
        .fetch::<(Track, Title, Duration)>((
            "album = ?
             AND MEMBEROF(?)
             AND MEMBEROF(?)
             AND MEMBEROF(?)",
            album,
            Track,
            Title,
            Duration,
        ))
        .await?;
    let mut expanded_ids: Vec<_> = expanded.into_iter().map(|(track, _, _)| track.id()).collect();
    expanded_ids.sort();
    assert_eq!(expanded_ids, ids);

    // Optional duration keeps the track whose duration we haven't entered yet.
    let tracks = ctx.fetch::<(Track, Title, Option<Duration>)>(("album = ?", album)).await?;
    let mut durations = Vec::new();
    for (track, title, duration) in tracks {
        let seconds = duration.map(|d| d.seconds()).transpose()?;
        durations.push((track.number()?, title.name()?, seconds));
    }
    durations.sort();
    assert_eq!(
        durations,
        [
            (1, "Bohemian Rhapsody".into(), None),
            (2, "Another One Bites the Dust".into(), Some(215)),
            (3, "Killer Queen".into(), Some(181)),
        ]
    );

    // Require Duration without fetching its view.
    let tracks =
        ctx.fetch::<(Track, Title)>(("album = ? AND MEMBEROF(?)", album, Duration)).await?;
    let mut filtered = Vec::new();
    for (track, title) in tracks {
        assert_eq!(track.id(), title.id());
        filtered.push(track.id());
    }
    filtered.sort();
    assert_eq!(filtered, ids);

    let trx = ctx.begin();
    let track = trx.get::<Track>(&bohemian_rhapsody).await?;
    track.add_components(Duration { seconds: 356 }).await?;
    trx.commit().await?;
    assert_eq!(live.ids().len(), 3);
    assert!(live.ids().contains(&bohemian_rhapsody));
    Ok(())
}
