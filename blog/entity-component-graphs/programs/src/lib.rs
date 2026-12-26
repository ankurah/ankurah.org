//! What the two programs share: starting a node, and reading an entity without its Rust structs.
use ankurah::{
    Context, Entity, EntityId, EntityView, Node, PermissiveAgent, PropertyId, Value,
    policy::DEFAULT_CONTEXT,
};
use ankurah_storage_sled::SledStorageEngine;
use anyhow::Context as _;
use std::{fmt::Display, sync::Arc};

/// Start a durable node with temporary storage and return a context on it. Its policy permits
/// everything: do not use it where access matters.
pub async fn start_node() -> anyhow::Result<Context> {
    let node = Node::new_durable(Arc::new(SledStorageEngine::new_test()?), PermissiveAgent::new());

    Ok(node.context_async(DEFAULT_CONTEXT).await?)
}

/// The first six characters of an ID, enough to compare IDs by eye.
pub fn short_id(id: impl Display) -> String {
    id.to_string().chars().take(6).collect()
}

/// The ID and value of the entity's one property called `name`, whichever component declares it.
pub fn property_named(entity: &EntityView, name: &str) -> anyhow::Result<(PropertyId, Value)> {
    let mut found = None;
    for property in entity.properties()? {
        if property.name()? != name {
            continue;
        }

        let value = property.value.with_context(|| format!("{name} has no value"))?;
        if found.replace((property.id, value)).is_some() {
            anyhow::bail!("entity {} has two properties called {name}", short_id(entity.id()));
        }
    }

    found.with_context(|| format!("entity {} has no property called {name}", short_id(entity.id())))
}

/// Read an entity whole and print its components, each with its properties by name.
pub async fn print_entity(ctx: &Context, id: EntityId) -> anyhow::Result<()> {
    let entity = ctx.get::<Entity>(id).await?;
    println!("  entity {}", short_id(id));

    // Both are sorted because the library returns them in no particular order.
    let mut components = Vec::new();
    for component in entity.properties_by_component()? {
        let mut properties = Vec::new();
        for property in &component.properties {
            let name = property.name()?;
            let value = property.value.as_ref().with_context(|| format!("{name} has no value"))?;
            properties.push(match value {
                Value::Ref(target) => format!("{name}: entity {}", short_id(target)),
                other => format!("{name}: {other}"),
            });
        }
        properties.sort();

        components.push(format!("{} {{ {} }}", component.name()?, properties.join(", ")));
    }
    components.sort();

    for component in components {
        println!("    {component}");
    }
    Ok(())
}
