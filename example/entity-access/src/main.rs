//! Inspect an entity and edit two of its fields using only their property IDs.
use std::sync::Arc;

use ankurah::{
    policy::DEFAULT_CONTEXT, selection, BuiltinActiveValue, Component, Context, EntityId,
    EntityView, LWWValue, Mutable, Node, PermissiveAgent, PropertyId, Ref, Value, View,
};
use ankurah_storage_sled::SledStorageEngine;
use anyhow::{bail, Context as _, Result};

#[derive(Component, Debug)]
pub struct Person {
    name: String,
}

#[derive(Component, Debug)]
pub struct Task {
    title: String,
    #[active_type(LWW)]
    status: String,
    note: String,
}

#[derive(Component, Debug)]
pub struct Assignment {
    assignee: Ref<Person>,
    note: String,
}

async fn seed(ctx: &Context) -> Result<EntityId> {
    let trx = ctx.begin();
    let ada = trx.create(&Person { name: "Ada".into() }).await?.id();
    let task = Task {
        title: "Print posters".into(),
        status: "open".into(),
        note: "Use recycled paper".into(),
    };
    let assignment = Assignment {
        assignee: ada.into(),
        note: "Before noon".into(),
    };
    let (task, _) = trx.create(&(task, assignment)).await?;
    let id = task.id();
    trx.commit().await?;
    Ok(id)
}

// Simulate picking a row by its component and field in the fully loaded example catalog.
fn pick(entity: &EntityView, label: &str, name: &str) -> Result<PropertyId> {
    for group in entity.properties_by_component()? {
        if group.label()? == label {
            for field in group.properties {
                if field.name()? == name {
                    return Ok(field.id);
                }
            }
        }
    }
    bail!("missing {label}::{name}")
}

async fn inspect(ctx: &Context, id: EntityId) -> Result<EntityView> {
    // liaison id=inspect-entity
    let entity = ctx.get::<EntityView>(id).await?;
    for field in entity.properties()? {
        let label = field.name().unwrap_or_else(|_| "(unknown)".into());
        println!("{label} [{}] = {:?}", field.id, field.value);
    }
    // liaison end
    assert_eq!(entity.memberships().len(), 2);
    assert_eq!(entity.values()?.len(), 5);
    assert_ne!(
        pick(&entity, "task", "note")?,
        pick(&entity, "assignment", "note")?
    );

    // liaison id=inspect-groups
    for group in entity.properties_by_component()? {
        println!("Component {}", group.id);
        for field in group.properties {
            println!("  {} = {:?}", field.id, field.value);
        }
    }
    // liaison end

    let assignee = pick(&entity, "assignment", "assignee")?;
    // liaison id=follow-assignee
    if let Some(person) = entity.reference(&assignee)? {
        let person_id = person.id()?;
        let target = person.await?;
        assert_eq!(target.id(), person_id);
    }
    // liaison end
    Ok(entity)
}

async fn edit(
    ctx: &Context,
    entity: &EntityView,
    title: PropertyId,
    status: PropertyId,
) -> Result<()> {
    // liaison id=edit-entity
    let before = entity.to_model()?;
    let trx = ctx.begin();
    let edit = entity.edit(&trx)?;
    let pending = edit.read()?;

    match edit.get(title)? {
        BuiltinActiveValue::YrsString(text) => text.insert(6, "50 ")?,
        _ => bail!("expected collaborative text"),
    }
    match edit.get(status)? {
        BuiltinActiveValue::LWW(LWWValue::String(field)) => field.set(&"done".into())?,
        _ => bail!("expected a required string"),
    }
    // liaison end
    // liaison id=commit-entity
    let done = Some(Value::String("done".into()));
    assert_eq!(pending.property_value(&status)?, done);
    assert_eq!(entity.to_model()?, before);
    trx.commit().await?;
    assert_eq!(entity.property_value(&status)?, done);
    assert_eq!(
        before.properties[&status],
        Some(Value::String("open".into()))
    );
    // liaison end
    Ok(())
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
    let entity = inspect(&ctx, id).await?;
    let title = pick(&entity, "task", "title")?;
    let status = pick(&entity, "task", "status")?;

    // liaison id=query-entity
    let open = selection!("{} = 'open'", status);
    let matches = ctx.fetch::<EntityView>(open.clone()).await?;
    let live = ctx.query_wait::<EntityView>(open).await?;
    // liaison end
    assert_eq!(matches.first().context("no open task")?.id(), id);
    assert_eq!(live.ids(), [id]);

    // liaison id=query-membership
    let tasks = ctx
        .fetch::<EntityView>("MEMBEROF('task') AND status = 'open' ORDER BY title")
        .await?;
    // liaison end
    assert_eq!(tasks, matches);

    // liaison id=typed-and-dynamic
    let (task, whole) = ctx.get::<(TaskView, EntityView)>(id).await?;
    assert_eq!(task.id(), whole.id());
    assert_eq!(task.title()?, "Print posters");
    // liaison end

    edit(&ctx, &entity, title, status).await?;
    assert_eq!(task.title()?, "Print 50 posters");
    assert_eq!(task.status()?, "done");
    println!("Committed {} ({})", task.title()?, task.status()?);
    Ok(())
}
