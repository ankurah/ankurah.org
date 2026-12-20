# Dynamic entity access

You're building an inspector. Someone clicks a task and all you get is
an `EntityId`. How do you show the task, its assignment and the person
responsible if you don't have the application's Rust component types?

In the **0.10 preview**, ask your `Context` for an `EntityView`. It gives
you the entity's current values and the IDs of the components it belongs to.
If you know a component's type, you can also use its named accessors.
Both views follow changes to the same entity under the same read policy.

## Start with an ID

The following Rust snippets come from [one runnable example](#run-the-example).
Here `ctx` is your application's context and `id` is the entity ID from the click.

<pre><code class="language-rust ignore" transclude="example/entity-access/src/main.rs#inspect-entity">let entity = ctx.get::&lt;EntityView&gt;(id).await?;
for field in entity.properties()? {
    let label = field.name().unwrap_or_else(|_| &quot;(unknown)&quot;.into());
    println!(&quot;{label} [{}] = {:?}&quot;, field.id, field.value);
}</code></pre>

**Keep the property ID with each row.** Both `Task` and `Assignment` have a
property called `note`. One specifies the paper to use. The other gives the
deadline. An editor keyed by name alone could overwrite the wrong note.

<iframe class="digest-figure" src="entity-access/inspect.html" title="Inspect five values by property ID or by component, with and without local catalog information" style="width:100%;height:625px;border:0"></iframe>

[Open the inspector](entity-access/inspect.html) ·
[Query by ID](#query-without-a-component-struct) ·
[Edit the task](editing-entities.md)

Select either note, then switch between **By component** and **All values**.
The selected ID stays the same. Change the catalog to **Unavailable**.
The entity still has five values and two memberships, even when the
inspector can't tell you which component declares which property.

## Choose what to read

| You need | Call | What you get |
| --- | --- | --- |
| One recorded value | `entity.property_value(&id)?` | An `Option<Value>` |
| All recorded values | `entity.values()?` | ID and value pairs, without a catalog lookup |
| Labels where available | `entity.properties()?` | The same records with optional live definitions |
| Fields grouped by component | `entity.properties_by_component()?` | One group per membership, using locally known declarations |
| A copy to keep | `entity.to_model()?` | An owned `EntitySnapshot` of memberships and values |

These reads are synchronous. Import `ankurah::View` for `to_model()`.
The snapshot keeps its values even as the live view changes.
Use `entity.memberships()` for the full set of component IDs, or
`entity.has_membership(&component_id)` to check one.

**Two components can also share a property ID.** In that case
there is one recorded value. The flat list shows it once, and the grouped
list shows it under each declaring component. Sort the lists yourself if
your display needs a stable order.

<pre><code class="language-rust ignore" transclude="example/entity-access/src/main.rs#inspect-groups">for group in entity.properties_by_component()? {
    println!(&quot;Component {}&quot;, group.id);
    for field in group.properties {
        println!(&quot;  {} = {:?}&quot;, field.id, field.value);
    }
}</code></pre>

A group may include a declared field whose value is `None`. A group can
also be empty when declarations haven't arrived. Use the flat list when
you need every recorded property.

### When the catalog is incomplete

An entity can reach a node before its definitions. **A missing definition
says nothing about whether the entity holds a value.** The listing never
waits for a peer. A field captures its value when you list it, while its
definition is a live view whose name can change.

If the user opens a row and needs more detail, call
`field.load_definition(&ctx).await?` on a mutable `EntityProperty`.
A component group has the same method. It uses the context you supply,
retains a successful lookup on that record, and returns an error if the
lookup fails. Built-in IDs have no catalog row and return `None`.
Listing again picks up any new local declarations.

## Follow a reference

The assignment's `assignee` field holds a reference to a person. Here
`assignee` is the **property ID** from the row. Read the **person's entity ID**
immediately, or await the reference to load another `EntityView` through
the original context.

<pre><code class="language-rust ignore" transclude="example/entity-access/src/main.rs#follow-assignee">if let Some(person) = entity.reference(&amp;assignee)? {
    let person_id = person.id()?;
    let target = person.await?;
    assert_eq!(target.id(), person_id);
}</code></pre>

An unset field returns `None`. A field holding a non-reference value returns
an error. Loading the person still requires permission to read that entity.

## Query without a component struct

Suppose the user selects the `status` row and asks for every open item.
Pass its `PropertyId` to the `selection!` macro as an expression.
The example depends directly on `ankql` and imports `ankurah::selection`.

<pre><code class="language-rust ignore" transclude="example/entity-access/src/main.rs#query-entity">let open = selection!(&quot;{} = &#39;open&#39;&quot;, status);
let matches = ctx.fetch::&lt;EntityView&gt;(open.clone()).await?;
let live = ctx.query_wait::&lt;EntityView&gt;(open).await?;</code></pre>

`fetch` returns the matches once. `query_wait` returns a live query after
the initial results arrive. You can also use `query` to subscribe immediately.

A property ID works in a predicate or as a whole-property sort key even
when the catalog has no entry for it. The resolver converts comparison
literals when it knows the type. Otherwise it passes the supplied value
through unchanged. Pass a value of the stored type when you know it.

**If you know the component label**, require that membership in AnkQL.
Now the resolver can find `status` and `title` by name. This query excludes
entities that have the status property but lack the task membership.

<pre><code class="language-rust ignore" transclude="example/entity-access/src/main.rs#query-membership">let tasks = ctx
    .fetch::&lt;EntityView&gt;(&quot;MEMBEROF(&#39;task&#39;) AND status = &#39;open&#39; ORDER BY title&quot;)
    .await?;</code></pre>

For a bare name, the resolver needs a component that the query returns or
that every match must have. Qualify a predicate as `task::note` to select
one of two notes. A qualifier selects a property. Only a membership
requirement such as `MEMBEROF('task')` restricts matches to tasks.

## Mix typed and dynamic views

A task screen might use a typed title and a generic inspector side by side.
Ask for both views in one call. The tuple describes **one entity**.
`TaskView` requires task membership. `EntityView` adds no membership requirement.

<pre><code class="language-rust ignore" transclude="example/entity-access/src/main.rs#typed-and-dynamic">let (task, whole) = ctx.get::&lt;(TaskView, EntityView)&gt;(id).await?;
assert_eq!(task.id(), whole.id());
assert_eq!(task.title()?, &quot;Print posters&quot;);</code></pre>

If you already have the entity view, `entity.cast::<TaskView>()?` checks
membership and reuses the same entity. The reverse cast works too.

## Run the example

From the [0.10 documentation checkout](https://github.com/ankurah/ankurah.org/tree/docs/0.10),
run the following command with stable Rust.

```sh
cargo run --locked --manifest-path example/entity-access/Cargo.toml
```

The sample creates a temporary database, prints the same five fields twice
in different groupings and commits an edit. IDs and row order vary. Look
for two distinct `note` IDs and the final line `Committed Print 50 posters (done)`.

Next, [edit the title and status by property ID](editing-entities.md).
