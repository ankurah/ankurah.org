//! Run the same selection with one component view, a tuple, and a whole entity.
mod ankql;

use std::sync::Arc;

use ankurah::{
    policy::DEFAULT_CONTEXT, selection, Component, Context, Entity, EntityId, EntityView,
    Node, PermissiveAgent, Value,
};
use ankurah_storage_sled::SledStorageEngine;
use anyhow::Result;

// liaison id=album
#[derive(Component, Debug)]
pub struct Album {
    name: String,
    artist: String,
    year: i32,
}
// liaison end

// liaison id=review
#[derive(Component, Debug)]
pub struct Review {
    #[active_type(LWW)]
    status: String,
}
// liaison end

async fn seed(ctx: &Context) -> Result<EntityId> {
    let trx = ctx.begin();
    let album = Album {
        name: "Purple Rain".into(),
        artist: "Prince".into(),
        year: 1984,
    };
    let review = Review {
        status: "draft".into(),
    };
    // liaison id=create
    let (album, review) = trx.create(&(album, review)).await?;
    assert_eq!(album.id(), review.id());
    // liaison end
    let id = album.id();
    trx.commit().await?;

    // liaison id=create-album
    let trx = ctx.begin();
    let album = trx
        .create(&Album {
            name: "Parade".into(),
            artist: "Prince".into(),
            year: 1986,
        })
        .await?;
    let album_id = album.id();
    trx.commit().await?;
    // liaison end
    assert_ne!(id, album_id);
    Ok(id)
}

#[tokio::main(flavor = "current_thread")]
async fn main() -> Result<()> {
    let node = Node::new_durable(
        Arc::new(SledStorageEngine::new_test()?),
        PermissiveAgent::new(),
    );
    node.wait_ready().await?;
    let ctx = node.context_async(DEFAULT_CONTEXT).await?;
    let id = seed(&ctx).await?;
    ankql::examples(&ctx).await?;

    // liaison id=single
    let albums = ctx.fetch::<Album>("artist = 'Prince'").await?;
    for album in &albums {
        println!("{} ({})", album.name()?, album.year()?);
    }
    // liaison end
    assert_eq!(albums.len(), 2);

    // liaison id=pair
    let pairs = ctx
        .fetch::<(Album, Review)>("artist = 'Prince'")
        .await?;
    for (album, review) in &pairs {
        assert_eq!(album.id(), review.id());
        println!("{} · {}", album.name()?, review.status()?);
    }
    // liaison end
    assert_eq!(pairs.len(), 1);
    assert_eq!(pairs[0].0.id(), id);

    // liaison id=by-id
    let album = ctx.get::<Album>(id).await?;
    let year: i32 = album.year()?;
    let review = album.cast::<ReviewView>()?;
    // liaison end
    assert_eq!(year, 1984);
    assert_eq!(review.status()?, "draft");
    let parade = albums.iter().find(|a| a.id() != id).unwrap();
    assert!(parade.cast::<ReviewView>().is_err());

    // liaison id=get-pair
    let (album, review) = ctx.get::<(Album, Review)>(id).await?;
    // liaison end
    assert_eq!(review.id(), album.id());

    // liaison id=live
    let drafts = ctx.query::<(Album, Review)>("status = 'draft' ORDER BY year")?;
    drafts.wait_initialized().await?;
    // liaison end
    assert_eq!(drafts.ids(), vec![id]);

    // liaison id=rollback
    let trx = ctx.begin();
    use ankurah::Mutable;
    let edit = album.edit(&trx)?;
    edit.year()?.set(&2017)?;
    assert_eq!(edit.read()?.year()?, 2017);
    assert_eq!(album.year()?, 1984);
    trx.rollback();
    assert_eq!(album.year()?, 1984);
    // liaison end

    let entity = album.cast::<EntityView>()?;
    let year_id = entity
        .properties()?
        .into_iter()
        .find(|field| field.name().as_deref() == Ok("year"))
        .expect("the example has a local definition for year")
        .id;
    // liaison id=entity
    let (album, entity) = ctx.get::<(Album, Entity)>(id).await?;
    let value = entity.property_value(&year_id)?;
    assert_eq!(value, Some(Value::I32(album.year()?)));
    // liaison end

    // liaison id=property
    let rows = ctx
        .fetch::<Entity>(selection!("{} = 1984", year_id))
        .await?;
    // liaison end
    assert_eq!(rows, vec![entity.clone()]);
    let named = ctx
        .fetch::<Entity>("MEMBEROF('album') AND year = 1984")
        .await?;
    assert_eq!(named, rows);
    // liaison id=qualified
    let typed = ctx.fetch::<Album>("review::status = 'draft'").await?;
    // liaison end
    assert_eq!(typed.len(), 1);
    let unreviewed = ctx.fetch::<Album>("review::status IS NULL").await?;
    assert_eq!(unreviewed.len(), 1);
    assert_eq!(unreviewed[0].id(), parade.id());

    // liaison id=subscribe
    use ankurah::{changes::ChangeSet, signals::Subscribe};
    let _guard = drafts.subscribe(|changes: ChangeSet<(AlbumView, ReviewView)>| {
        for change in &changes.changes {
            let (album, _) = change.entity();
            println!("{:?} {}", change.kind(), album.name().unwrap_or_default());
        }
    });
    // liaison end
    // liaison id=publish
    let trx = ctx.begin();
    review.edit(&trx)?.status()?.set(&"published".to_owned())?;
    trx.commit().await?;
    assert!(drafts.ids().is_empty());
    // liaison end
    // liaison id=update-album
    let trx = ctx.begin();
    let edit = album.edit(&trx)?;
    edit.name()?.replace("Purple Rain (Deluxe)")?;
    edit.year()?.set(&2017)?;
    trx.commit().await?;
    // liaison end
    assert_eq!(album.name()?, "Purple Rain (Deluxe)");
    assert_eq!(pairs[0].1.status()?, "published");
    Ok(())
}
