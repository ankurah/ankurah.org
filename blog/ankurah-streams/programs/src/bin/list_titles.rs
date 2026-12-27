//! List every title in a stream. This program declares `Title` and no other component, and uses
//! nothing from the library that the other programs share.
//!
//! Run with: cargo run --bin send_catalog | cargo run --bin list_titles
use ankurah::{
    Component,
    stream::{ReadEntity, Reader},
};
use std::io::Read;

#[derive(Component)]
#[component(mint = "../../minted/title.evpack")]
pub struct Title {
    pub title: String,
}

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    let mut bytes = Vec::new();
    std::io::stdin().read_to_end(&mut bytes)?;
    let (graph, _) = Reader::new(bytes.as_slice()).read_all().await?;

    println!("3. A reader that knows only Title");
    println!("  {} entities in the stream", graph.entities().len());

    // The graph lists its entities in the order in which they arrived.
    println!("  titles:");
    for entity in graph.entities() {
        if let Some(title) = entity.get_opt::<Title>()? {
            println!("    {}", title.title);
        }
    }

    // Components without a struct here still arrive, as IDs and values without names.
    println!("  without a Title:");
    for entity in graph.entities() {
        if entity.has::<Title>()? {
            continue;
        }

        let mut values: Vec<String> =
            entity.with_entity(|e| e.properties().values().map(ToString::to_string).collect());
        values.sort();
        println!("    an entity with the values {}", values.join(", "));
    }
    Ok(())
}
