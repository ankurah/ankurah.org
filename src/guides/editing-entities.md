# Editing by property ID

The print shop calls. Your **50 posters** are ready. Update the title
to record the quantity and mark the task done.

The [inspector](dynamic-entities.md) already has the task's `EntityView`
and the two property IDs. Both fields contain strings. You can insert
text at a position in the title, while the status takes a replacement value.

## Try an edit

Insert the quantity and mark the job done. Watch which values change
before you commit. Try discarding the edits, then repeat and commit them.

<iframe class="digest-figure" src="entity-access/edit.html" title="Compare a saved snapshot, a committed entity and a pending transaction while editing title and status" style="width:100%;height:605px;border:0"></iframe>

[Open the transaction example](entity-access/edit.html) ·
[Run the Rust example](dynamic-entities.md#run-the-example)

## Get the active value

In the **0.10 preview**, `entity.edit(&trx)?` checks out the entity for
the transaction. Its `get(property_id)` returns an **active value**, a
handle for editing that field. Match on the handle to find out what
operations the backend offers.

The code below uses `title` and `status` from the selected rows. The
[example](dynamic-entities.md#run-the-example) imports `View` for
`to_model()`, `Mutable` for `read()`, and the two enums
`BuiltinActiveValue` and `LWWValue` from `ankurah`.

<pre><code class="language-rust ignore" transclude="example/entity-access/src/main.rs#edit-entity">let before = entity.to_model()?;
let trx = ctx.begin();
let edit = entity.edit(&amp;trx)?;
let pending = edit.read()?;

match edit.get(title)? {
    BuiltinActiveValue::YrsString(text) =&gt; text.insert(6, &quot;50 &quot;)?,
    _ =&gt; bail!(&quot;expected collaborative text&quot;),
}
match edit.get(status)? {
    BuiltinActiveValue::LWW(LWWValue::String(field)) =&gt; field.set(&amp;&quot;done&quot;.into())?,
    _ =&gt; bail!(&quot;expected a required string&quot;),
}</code></pre>

- **Title.** The Yrs text accessor inserts `"50 "` after `"Print "`.
  Other edits to the text can merge with that insertion.
- **Status.** The last-write-wins (LWW) accessor sets one string.
  The inner enum identifies the stored type and whether the field is optional.

A general editor can choose a control for each variant it understands and
leave other fields read-only. The example checks the two variants it
expects so that a schema change is visible.

## Preview, then commit

`edit.read()?` returns an entity view of the transaction's pending state.
You can take that view **before** editing. It follows the edits as you
make them. A component mutable checked out for the same entity in the
same transaction sees the same pending values.

<pre><code class="language-rust ignore" transclude="example/entity-access/src/main.rs#commit-entity">let done = Some(Value::String(&quot;done&quot;.into()));
assert_eq!(pending.property_value(&amp;status)?, done);
assert_eq!(entity.to_model()?, before);
trx.commit().await?;
assert_eq!(entity.property_value(&amp;status)?, done);
assert_eq!(
    before.properties[&amp;status],
    Some(Value::String(&quot;open&quot;.into()))
);</code></pre>

The original view sees the committed changes. The snapshot keeps its
earlier values. Dropping the transaction without committing leaves
the original entity untouched. Get fresh editing handles for the next
transaction.

## What can be edited?

Reading by ID works with an incomplete catalog. Opening an editor needs
a local property definition and a declaration on a component in scope.
The definition identifies the backend and value type. The declaration
says whether the component requires the property.

Suppose a task and an assignment share a single project ID. The task
requires it, while the assignment allows it to be unset. By default,
`get` considers all current memberships. A required declaration gives
you a required LWW accessor. When the catalog is still loading, the
built-in accessor also withholds clearing.

Use `get_with` to choose which components to consider. Here `assignment`
is the component ID and `project` is the shared property ID. Only the
assignment's declaration counts for this lookup.

```rust,ignore
let scope = [assignment];
let field = edit.get_with::<BuiltinActiveValue>(project, Some(&scope))?;
```

The slice **replaces** the membership list for this lookup. Passing
`None` uses all current memberships. The accessor keeps the choice made at
lookup time. Clearing through a narrower scope can leave another component
without a required value. Prefer `get` unless your application owns that
decision. The transaction's write checks still apply.

## Add an editor for another backend

For the built-in backends, `get` needs no setup. If the node already
supports another backend, implement `ActiveValues::open` for your
application's result type. Then `edit.get_with::<AppValue>(id, None)?`
can return your own variants. The ID still chooses the field at runtime.

An `ActiveValueRegistry` is optional. Applications that use one can
register their own factories and use `open_or_else` to delegate unknown
backends to `BuiltinActiveValue::open`. A registered factory's error still
reaches the caller. Registering an editor alone does not install a
storage backend.
