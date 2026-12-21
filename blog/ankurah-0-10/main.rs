//! Fetch three components together and follow a reference over a signed stream.
//! These are local example definitions, including a simplified Assignment.
use ankurah::{
    Component, Node, PermissiveAgent, Ref,
    policy::DEFAULT_CONTEXT,
    stream::{Reader, SigningKey, Writer},
};
use ankurah_storage_sled::SledStorageEngine;
use std::{sync::Arc, time::SystemTime};

#[derive(Component, Debug)]
pub struct Outcome {
    summary: String,
}

#[derive(Component, Debug)]
#[component(mint = "assignment.evpack")]
pub struct Assignment {
    assignee: Ref<Person>,
}

#[derive(Component, Debug)]
pub struct Deadline {
    deadline: i64,
}

#[derive(Component, Debug)]
#[component(mint = "person.evpack")]
pub struct Person {
    #[active_type(LWW)]
    name: String,
}

#[tokio::main(flavor = "current_thread")]
async fn main() -> anyhow::Result<()> {
    let storage = SledStorageEngine::new_test()?;
    let node = Node::new_durable(Arc::new(storage), PermissiveAgent::new());
    node.wait_ready().await?;
    let ctx = node.context_async(DEFAULT_CONTEXT).await?;

    // Deadlines are Unix timestamps in seconds. Use midnight UTC as the cutoff.
    let now = SystemTime::now().duration_since(SystemTime::UNIX_EPOCH)?.as_secs() as i64;
    let tomorrow = (now / 86_400 + 1) * 86_400;
    let four_pm = tomorrow - 8 * 3_600;

    let trx = ctx.begin();
    let alice = trx.create(&Person { name: "Alice".into() }).await?.id();
    trx.create(&(
        Outcome { summary: "200 name badges ready for check-in".into() },
        Assignment { assignee: alice.into() },
        Deadline { deadline: four_pm },
    )).await?;
    trx.commit().await?;

    let items = ctx.fetch::<(Outcome, Assignment, Deadline)>(("assignee = ? AND deadline < ?", alice, tomorrow)).await?;

    println!("{} by {}", items[0].0.summary()?, items[0].2.deadline()?);

    // Follow the reference from the assignment to Alice over a signed stream.
    let assignment = &items[0].1;
    let person = ctx.get::<Person>(alice).await?;
    let signer = SigningKey::from_bytes(&[42; 32]); // Test key for this example only.
    let writer = Writer::in_memory(&signer);
    writer.insert_entry_point(assignment).await?;
    writer.insert(&person).await?;
    let bytes = writer.finish().await?;

    let response = bytes.as_slice();
    let reader = Reader::new(response);
    let assignment = reader.entry_point::<Assignment>().await?;
    let person = assignment.assignee()?.await?;
    assert_eq!(person.name()?, "Alice");
    Ok(())
}
