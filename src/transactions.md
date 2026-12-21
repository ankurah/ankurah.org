# Writing Data and Transactions

A transaction groups the changes you intend to commit together. Start one
from the same context you used for the read. Use `create` for a new entity
or `edit` for an entity you already have.

## Create an album

<pre><code class="language-rust ignore" transclude="example/entity-access/src/main.rs#create-album">let trx = ctx.begin();
let album = trx
    .create(&amp;Album {
        name: &quot;Parade&quot;.into(),
        artist: &quot;Prince&quot;.into(),
        year: 1986,
    })
    .await?;
let album_id = album.id();
trx.commit().await?;</code></pre>

`create` returns a mutable. You can keep the new entity's ID before
committing. To put multiple components on one entity, pass a
[tuple to create](models.md#creating-entities).

## Check a pending edit

In the [query example](queries/index.md), *Purple Rain* has a release
year of 1984. Suppose you enter the year of the deluxe edition by mistake.
Read the pending value through the mutable, then discard the edit.

<pre><code class="language-rust ignore" transclude="example/entity-access/src/main.rs#rollback">let trx = ctx.begin();
use ankurah::Mutable;
let edit = album.edit(&amp;trx)?;
edit.year()?.set(&amp;2017)?;
assert_eq!(edit.read()?.year()?, 2017);
assert_eq!(album.year()?, 1984);
trx.rollback();
assert_eq!(album.year()?, 1984);</code></pre>

The transaction's view shows 2017 while the original view still shows 1984.
`rollback()` discards the pending change. Dropping an uncommitted transaction
also discards it. If all you have is an ID, `trx.get::<Album>(&id).await?`
opens the mutable directly.

## Commit a change

For the review of *Purple Rain*, the editor has a live query named `drafts`
that selects reviews with status `draft`. Publishing the review takes one
field change.

<pre><code class="language-rust ignore" transclude="example/entity-access/src/main.rs#publish">let trx = ctx.begin();
review.edit(&amp;trx)?.status()?.set(&amp;&quot;published&quot;.to_owned())?;
trx.commit().await?;
assert!(drafts.ids().is_empty());</code></pre>

The album still exists. Its review no longer matches the filter.
A successful commit updates the node. A remote reader sees the edit when
its own node applies the change. See [Connecting Nodes](guides/connecting.md)
for what that means across a network.

## Handle a failed write

Creating an entity, opening it for editing, changing a field and committing
can each fail. The `?` operators above return the error to the caller.
Keep any user input you need for a retry and only report success after
`commit().await` succeeds. A commit consumes the transaction. If you retry,
read the current state and start a new transaction.

[Defining Components](models.md) explains why a status is replaced as a
whole while a text field can also be edited character by character.
