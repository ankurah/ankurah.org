//! Read and edit a saved report whose columns are identified at runtime.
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
}

#[derive(Component, Debug)]
pub struct Assignment {
    assignee: Ref<Person>,
    deadline: Option<String>,
}

async fn seed(ctx: &Context) -> Result<EntityId> {
    let trx = ctx.begin();
    let ada = trx.create(&Person { name: "Ada".into() }).await?.id();
    let task = Task {
        title: "Print posters".into(),
        status: "open".into(),
    };
    let assignment = Assignment {
        assignee: ada.into(),
        deadline: None,
    };
    let (task, _) = trx.create(&(task, assignment)).await?;
    let id = task.id();
    trx.commit().await?;
    Ok(id)
}

// Set up a saved column from a known label and name in the local example catalog.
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

// liaison id=read-row
async fn read_row(
    ctx: &Context,
    id: EntityId,
    columns: &[PropertyId],
) -> Result<Vec<Option<Value>>> {
    let entity = ctx.get::<EntityView>(id).await?;
    let mut row = Vec::with_capacity(columns.len());
    for column in columns {
        row.push(entity.property_value(column)?);
    }
    Ok(row)
}
// liaison end

fn list_columns(entity: &EntityView) -> Result<()> {
    // liaison id=recorded
    for field in entity.properties()? {
        let label = field.name().unwrap_or_else(|_| "(unknown)".into());
        println!("{label} [{}] = {:?}", field.id, field.value);
    }
    // liaison end

    // liaison id=declared
    for group in entity.properties_by_component()? {
        let component = group.label()?;
        for field in group.properties {
            println!("{component}::{} [{}]", field.name()?, field.id);
        }
    }
    // liaison end

    Ok(())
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
    let entity = ctx.get::<EntityView>(id).await?;
    let title = pick(&entity, "task", "title")?;
    let status = pick(&entity, "task", "status")?;
    let deadline = pick(&entity, "assignment", "deadline")?;
    // liaison id=report
    let columns = [title, status, deadline];
    let row = read_row(&ctx, id, &columns).await?;
    println!("{row:?}");
    // liaison end
    assert_eq!(
        row,
        [
            Some(Value::String("Print posters".into())),
            Some(Value::String("open".into())),
            None
        ]
    );
    list_columns(&entity)?;

    let assignee = pick(&entity, "assignment", "assignee")?;
    // liaison id=follow-assignee
    if let Some(person) = entity.reference(&assignee)? {
        let person_id = person.id()?;
        let target = person.await?;
        assert_eq!(target.id(), person_id);
    }
    // liaison end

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
