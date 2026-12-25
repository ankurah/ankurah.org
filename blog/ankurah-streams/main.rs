//! Foo Corp runs a conference and Bar Corp prints the badges. Foo Corp sends an
//! assignment and the person it points to in one signed stream, and Bar Corp reads it.
use ankurah::{
    core::stream::StreamEntityExt,
    policy::DEFAULT_CONTEXT,
    stream::{
        Reader, SigningKey, SigningSchedule, VerifyingKey, Writer,
    },
    Component, Node, PermissiveAgent, Ref,
};
use ankurah_storage_sled::SledStorageEngine;
use std::sync::Arc;
use tokio_util::compat::{
    TokioAsyncReadCompatExt, TokioAsyncWriteCompatExt,
};

#[derive(Component)]
#[component(mint = "person.evpack")]
pub struct Person {
    #[active_type(LWW)]
    name: String,
}

#[derive(Component)]
#[component(mint = "assignment.evpack")]
pub struct Assignment {
    assignee: Ref<Person>,
}

#[derive(Component)]
#[component(mint = "deadline.evpack")]
pub struct Deadline {
    deadline: i64,
}

#[tokio::main(flavor = "current_thread")]
async fn main() -> anyhow::Result<()> {
    // Fixed signing keys, for this example only. Never use them in production.
    let foo_corp = &SigningKey::from_bytes(&[42; 32]);

    // Bar Corp got this key from Foo Corp ahead of time.
    let foo_corp_key = &foo_corp.verifying_key();
    let another_key = &SigningKey::from_bytes(&[7; 32]).verifying_key();

    let bytes = send_assignment(foo_corp).await?;
    follow_the_reference(&bytes, foo_corp_key).await?;
    require_another_key(&bytes, another_key).await?;
    read_an_open_stream(foo_corp, foo_corp_key).await?;
    check_the_final_signature(&bytes, foo_corp_key).await?;
    save_to_a_node(foo_corp, foo_corp_key).await?;
    Ok(())
}

/// Foo Corp writes the person, then the assignment that points to her.
async fn send_assignment(
    foo_corp: &SigningKey,
) -> anyhow::Result<Vec<u8>> {
    let writer = Writer::in_memory(foo_corp);
    let alice = writer.insert(Person { name: "Alice".into() }).await?;
    writer
        .insert_entry_point(Assignment { assignee: alice.r() })
        .await?;
    let bytes = writer.finish().await?;

    println!(
        "Foo Corp sent an assignment and a person in {} bytes",
        bytes.len()
    );
    Ok(bytes)
}

/// Bar Corp requires Foo Corp's signature and starts at the assignment.
async fn follow_the_reference(
    bytes: &[u8],
    foo_corp_key: &VerifyingKey,
) -> anyhow::Result<()> {
    let reader =
        Reader::new(bytes).with_required_signer(foo_corp_key)?;
    let assignment = reader.entry_point::<Assignment>().await?;
    let person = assignment.assignee()?.await?;
    println!("{} is responsible for the badges", person.name()?);
    Ok(())
}

/// The same bytes, read by someone who trusts a different key.
async fn require_another_key(
    bytes: &[u8],
    another_key: &VerifyingKey,
) -> anyhow::Result<()> {
    let reader =
        Reader::new(bytes).with_required_signer(another_key)?;
    match reader.entry_point::<Assignment>().await {
        Ok(_) => anyhow::bail!(
            "the reader accepted a stream that this key never signed"
        ),
        Err(error) => println!("With another key: {error}"),
    }
    Ok(())
}

/// Foo Corp adds the deadline after Bar Corp has started reading.
async fn read_an_open_stream(
    foo_corp: &SigningKey,
    foo_corp_key: &VerifyingKey,
) -> anyhow::Result<()> {
    // Stand in for a network connection with a pipe inside this process.
    let (sink, source) = tokio::io::duplex(4096);
    let writer = Writer::new(
        sink.compat_write(),
        foo_corp,
        SigningSchedule::EACH,
    );
    let reader = Reader::new(source.compat())
        .with_required_signer(foo_corp_key)?;

    let alice = writer.insert(Person { name: "Alice".into() }).await?;
    let sent = writer
        .insert_entry_point(Assignment { assignee: alice.r() })
        .await?;
    let assignment = reader.entry_point::<Assignment>().await?;
    println!(
        "Open stream: has a deadline yet? {}",
        assignment.has::<Deadline>()?
    );

    // 4 p.m. UTC on December 24, 2026, as a Unix timestamp in seconds.
    sent.add_components(Deadline { deadline: 1_798_128_000 }).await?;
    let deadline = reader.wait_for::<Deadline>(&assignment).await?;
    println!(
        "Open stream: due at {}, still open? {}",
        deadline.deadline()?,
        !reader.is_complete()
    );

    writer.finish().await?;
    Ok(())
}

/// Bar Corp reads to the end, then checks who signed the complete message.
async fn check_the_final_signature(
    bytes: &[u8],
    foo_corp_key: &VerifyingKey,
) -> anyhow::Result<()> {
    let (graph, _) = Reader::new(bytes).read_all().await?;
    graph.require_final_signature(foo_corp_key)?;

    let assignment = graph.entry_point()?.cast::<Assignment>()?;
    println!(
        "Complete message signed by Foo Corp, assigned to {}",
        assignment.assignee()?.get()?.name()?
    );
    Ok(())
}

/// Bar Corp's node already has Alice. Foo Corp sends a new name under the same entity ID.
async fn save_to_a_node(
    foo_corp: &SigningKey,
    foo_corp_key: &VerifyingKey,
) -> anyhow::Result<()> {
    let node = Node::new_durable(
        Arc::new(SledStorageEngine::new_test()?),
        PermissiveAgent::new(),
    );
    node.wait_ready().await?;
    let ctx = node.context_async(DEFAULT_CONTEXT).await?;
    let trx = ctx.begin();
    let alice =
        trx.create(&Person { name: "Alice".into() }).await?.id();
    trx.commit().await?;

    let writer = Writer::in_memory(foo_corp);
    writer
        .insert_entry_point((
            alice,
            Person { name: "Alice Chen".into() },
        ))
        .await?;
    let bytes = writer.finish().await?;

    let reader = Reader::new(bytes.as_slice())
        .with_required_signer(foo_corp_key)?;
    let person = reader.entry_point::<Person>().await?;

    let trx = ctx.begin();
    let name = person.name()?;
    person
        .save_with::<Person>(&trx, |stored| {
            stored.edit(&trx)?.name()?.set(&name)?;
            Ok(())
        })
        .await?;
    trx.commit().await?;

    println!(
        "Bar Corp's node now has {}",
        ctx.get::<Person>(alice).await?.name()?
    );
    Ok(())
}
