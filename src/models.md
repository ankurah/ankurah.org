# Defining Components

A **component** defines one set of properties an entity can have. For
example, an album has a name, an artist and a release year. Some albums
also have a review. You can model those two parts independently.

<a id="basic-model-definition"></a>

## Basic Component Definition

Import `ankurah::Component` and derive it on each struct.

<pre><code class="language-rust ignore" transclude="example/entity-access/src/main.rs#album">#[derive(Component, Debug)]
pub struct Album {
    name: String,
    artist: String,
    year: i32,
}</code></pre>

<pre><code class="language-rust ignore" transclude="example/entity-access/src/main.rs#review">#[derive(Component, Debug)]
pub struct Review {
    #[active_type(LWW)]
    status: String,
}</code></pre>

| Rust type | Use it to |
| --- | --- |
| `Album` | Provide initial fields on creation and name the component on reads |
| `AlbumView` | Read the album's current fields |
| `AlbumMut` | Edit those fields in a transaction |

The derive generates the same pair of handles for `Review`. An entity
with both components has one ID. You can [query for either component or
both together](queries/index.md#fetch-several-components).

If two applications need to use the same definitions, see
[Ankurah Commons](commons.md).

## Field Types

### Basic Types

Current built-in projected types include:

- `String`
- `bool`
- Integers: `i16`, `i32`, `i64`
- Floating point: `f64`
- `Option<String>`, `Option<i32>`, `Option<i64>`, `Option<f64>`
- `Vec<u8>`, `Json`, `EntityId`, and typed `Ref<T>` references

Plain `String` fields infer the Yrs text backend. Other built-ins infer LWW;
use `#[active_type(LWW)]` when you explicitly want whole-value LWW semantics
for a `String`.

### CRDT Types

Choose a merge strategy per field. Here `Album.name` uses the default
collaborative text backend, while `#[active_type(LWW)]` on `Review.status`
makes each update replace the entire string. See [Choosing a Merge
Strategy](models/merge-strategy.md).

### Entity References

Use `Ref<T>` when the related record has its own identity. A song might
point to an artist shared by many songs.

```rust,ignore
use ankurah::{Component, Ref};

#[derive(Component, Debug)]
pub struct Artist {
    pub name: String,
}

#[derive(Component, Debug)]
pub struct Song {
    pub title: String,
    pub artist: Ref<Artist>,
}
```

### JSON Fields

Use a `Json` property for structured data whose fields aren't known in
advance. AnkQL can filter a nested field with `metadata.genre = 'rock'`.

## Creating Entities

Create an entity with one component by passing the struct to `create`.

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

To give a new entity several components, pass a tuple of structs in one
call. Here `album` and `review` are the initial values for *Purple Rain*.

<pre><code class="language-rust ignore" transclude="example/entity-access/src/main.rs#create">let (album, review) = trx.create(&amp;(album, review)).await?;
assert_eq!(album.id(), review.id());</code></pre>

## Reading Entities

Pass the component type to `get`. For example,
`ctx.get::<Album>(album_id).await?` returns an `AlbumView` for *Parade* and
`album.year()?` reads its year as an `i32`. See [Querying Data](queries/index.md)
for the same operation with several views.

## Updating Entities

Call `edit` on an `AlbumView` to get its mutable handle. The methods you
can call on each field depend on its merge strategy.

<pre><code class="language-rust ignore" transclude="example/entity-access/src/main.rs#update-album">let trx = ctx.begin();
let edit = album.edit(&amp;trx)?;
edit.name()?.replace(&quot;Purple Rain (Deluxe)&quot;)?;
edit.year()?.set(&amp;2017)?;
trx.commit().await?;</code></pre>

`name()?` returns a text handle that supports `insert`, `delete` and
`replace`. `year()?` returns an `LWW<i32>` with a `set` method. These
handles stop accepting writes when the transaction closes. See
[Views, Mutables, and Entities](internals/entity-lifecycle.md#views-mutables-and-entities)
for what a transaction view reads after commit or rollback. Try a
[pending edit](transactions.md#check-a-pending-edit) before committing.

If you have an `EntityView` and a property ID, `entity.edit(&trx)?.get(id)?`
returns a `BuiltinActiveValue`. Match on it to choose the operation.
Unlike a direct read by ID, opening an editor needs a local definition
and a declaration from a component on the entity.

## Generated TypeScript

Building the WASM bindings generates TypeScript classes. The [React guide](reactivity/react.md)
shows how to observe a view. Here are the calls for creating and renaming an album.

<pre><code transclude="example/react-app/src/App.tsx#react-create">export async function createAlbum(
  name: string,
  artist: string,
  year: number,
): Promise&lt;AlbumView&gt; {
  const transaction = ctx().begin();
  const album = await Album.create(transaction, { name, artist, year });
  await transaction.commit();
  return album;
}</code></pre>

<pre><code transclude="example/react-app/src/App.tsx#react-update">export async function renameAlbum(
  album: AlbumView,
  name: string,
): Promise&lt;void&gt; {
  const transaction = ctx().begin();
  album.edit(transaction).name.replace(name);
  await transaction.commit();
}</code></pre>

The generated surface includes the model's creation/query namespace
(`Album`), read-only `AlbumView`, transaction-bound `AlbumMut`, typed
`AlbumLiveQuery`, result/change-set wrappers, and typed reference wrappers.
View fields and live-query results are JavaScript getters (`album.name`,
`albums.items`); mutations go through the active field wrapper returned by
`album.edit(transaction)`.

## Next Steps

- [Querying Data](queries/index.md) - How to query and filter entities
- [Query Syntax](queries/syntax.md) - Full AnkQL syntax reference
