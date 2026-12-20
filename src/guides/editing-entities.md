# Editing by property ID

To edit a cell in the [saved report](dynamic-entities.md), check out the
row's `EntityView` with `entity.edit(&trx)?`. Calling `edit.get(property_id)?`
returns an **active value**, a handle with the operations that field supports.

Here `title` and `status` are the two saved property IDs. Insert the
quantity into “Print posters” and mark the job done in one transaction.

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

Both cells contain strings. **The backend determines how to edit them.**
Yrs supports inserting `"50 "` after `"Print "`. Last-write-wins (LWW)
sets the whole status string. The inner `LWWValue` variant tells you
the value type and whether the field is optional.

The [Rust example](dynamic-entities.md#run-the-example) imports `View`,
`Mutable`, `BuiltinActiveValue` and `LWWValue` from `ankurah`. It returns
an error if either field changes type. A report editor could instead
make unfamiliar fields read-only.

## Read pending changes

`edit.read()?` returns an entity view of the transaction's pending state.
You can take that view **before** editing. It follows the edits as you
make them. A component mutable checked out for the same entity in the
same transaction sees the same pending values.

Select a statement to see the values just after it runs. Compare
`trx.commit().await?` with `drop(trx)` to see what happens to the original view.

<iframe class="digest-figure" src="entity-access/edit.html" title="Step through Rust edits and compare the snapshot, original view and pending view" style="width:100%;height:550px;border:0"></iframe>

[Open the walkthrough](entity-access/edit.html) ·
[Run the Rust example](dynamic-entities.md#run-the-example)

The following assertions check the status on either side of the commit.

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
