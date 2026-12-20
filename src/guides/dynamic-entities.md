# Dynamic entity access

In a saved report, each row has an `EntityId` and each column has a
`PropertyId`. With `EntityView`, one Rust function can read any set of
columns the user chooses, without importing the application's component types.

<pre><code class="language-rust ignore" transclude="example/entity-access/src/main.rs#read-row">async fn read_row(
    ctx: &amp;Context,
    id: EntityId,
    columns: &amp;[PropertyId],
) -&gt; Result&lt;Vec&lt;Option&lt;Value&gt;&gt;&gt; {
    let entity = ctx.get::&lt;EntityView&gt;(id).await?;
    let mut row = Vec::with_capacity(columns.len());
    for column in columns {
        row.push(entity.property_value(column)?);
    }
    Ok(row)
}</code></pre>

`ctx.get` loads the entity once. Each `property_value` call reads the
current value synchronously. A missing value gives you `None`, so the
remaining cells stay in their columns.

Suppose the user chose **title**, **status** and **deadline**. These
variables hold the saved property IDs.

<pre><code class="language-rust ignore" transclude="example/entity-access/src/main.rs#report">let columns = [title, status, deadline];
let row = read_row(&amp;ctx, id, &amp;columns).await?;
println!(&quot;{row:?}&quot;);</code></pre>

The [runnable example](#run-the-example) produces this row for a task
with no deadline.

```text
[Some(String("Print posters")), Some(String("open")), None]
```

If the columns are fixed at compile time, a typed view such as
`TaskView` gives you named methods like `task.title()?`. Use `EntityView`
when the caller chooses the fields at runtime. Both use the same read policy.

## Where do the column IDs come from?

Load a row with `let entity = ctx.get::<EntityView>(id).await?;`.
This entity belongs to two components. `Task` declares the title and status.
`Assignment` declares the assignee and deadline.

### Offer columns by component

Use `properties_by_component()` to build a column picker. You get one
group per component membership. Each group lists the properties that
the local catalog says the component declares, including unset fields.

<pre><code class="language-rust ignore" transclude="example/entity-access/src/main.rs#declared">for group in entity.properties_by_component()? {
    let component = group.label()?;
    for field in group.properties {
        println!(&quot;{component}::{} [{}]&quot;, field.name()?, field.id);
    }
}</code></pre>

With the definitions loaded, the example prints these choices. IDs here
and below are shortened for readability.

```text
task::title           [pEIL…]
task::status          [JKwb…]
assignment::assignee  [4APf…]
assignment::deadline  [EKor…]
```

Display the label and name. **Save `field.id`** when the user picks a
column. Different properties can have the same name. If two components
declare the same ID, both groups refer to one stored value.

### Export each recorded field once

Use `properties()` to enumerate what the entity actually holds. It returns
one record per property ID, with its value and an optional definition
from the local catalog.

<pre><code class="language-rust ignore" transclude="example/entity-access/src/main.rs#recorded">for field in entity.properties()? {
    let label = field.name().unwrap_or_else(|_| &quot;(unknown)&quot;.into());
    println!(&quot;{label} [{}] = {:?}&quot;, field.id, field.value);
}</code></pre>

The same entity produces these records. The example records an explicit
`None` for the deadline.

```text
title     [pEIL…] = Some(String("Print posters"))
status    [JKwb…] = Some(String("open"))
assignee  [4APf…] = Some(Ref(0rrh…))
deadline  [EKor…] = None
```

Neither listing guarantees an order. That's why `read_row` iterates over
the saved column IDs. For just the ID and value pairs, `entity.values()?`
skips the catalog entirely.

### When the catalog is incomplete

Suppose the assignment's declarations haven't reached this node yet.
`properties_by_component()` still returns the assignment group, but it can
be empty. `properties()` still returns the assignee and deadline records.
You can read either by its saved ID.

Both listings are synchronous. A record captures the value at read time.
Its `definition`, when available, is a live view. Calling `field.name()?`
on a registered property requires that definition.

To request a missing definition explicitly, call
`field.load_definition(&ctx).await?` on a mutable `EntityProperty`.
A component group has the same method. A successful lookup stores the
definition on that record. Lookup errors propagate to the caller.
Built-in IDs have no catalog row and return `None`.

## Follow a reference

The report can show the person assigned to the task. Here `assignee`
is a **property ID**. Call `id()` on the reference to get the person's
**entity ID** immediately. Await the reference to load their `EntityView`
through the same context.

<pre><code class="language-rust ignore" transclude="example/entity-access/src/main.rs#follow-assignee">if let Some(person) = entity.reference(&amp;assignee)? {
    let person_id = person.id()?;
    let target = person.await?;
    assert_eq!(target.id(), person_id);
}</code></pre>

An unset field returns `None`. A field holding a non-reference value
returns an error. Loading the person requires permission to read that entity.

## Filter rows by a saved column

Pass the status column's `PropertyId` to `selection!`. This selects every
entity whose value for that ID is `"open"`.

<pre><code class="language-rust ignore" transclude="example/entity-access/src/main.rs#query-entity">let open = selection!(&quot;{} = &#39;open&#39;&quot;, status);
let matches = ctx.fetch::&lt;EntityView&gt;(open.clone()).await?;
let live = ctx.query_wait::&lt;EntityView&gt;(open).await?;</code></pre>

`fetch` returns the matches once. `query_wait` returns a live query after
the initial results arrive. Use `query` to subscribe immediately.

The `selection!` macro comes from `ankurah` and requires a direct dependency
on `ankql`. A property ID works in a predicate or as a whole-property sort key even
when the catalog has no entry for it. The resolver converts comparison
literals when it knows the type. Otherwise it passes them through unchanged.
Supply the stored type when you know it.

If the report should include **only tasks**, require that membership
explicitly. The resolver can now identify `status` and `title` by name.

<pre><code class="language-rust ignore" transclude="example/entity-access/src/main.rs#query-membership">let tasks = ctx
    .fetch::&lt;EntityView&gt;(&quot;MEMBEROF(&#39;task&#39;) AND status = &#39;open&#39; ORDER BY title&quot;)
    .await?;</code></pre>

A qualified name such as `task::status` identifies which property to
compare. `MEMBEROF('task')` restricts which entities can match.

## Mix typed and dynamic views

A task list might have a fixed title column alongside user-selected
columns. Request both views of the same entity in one call.

<pre><code class="language-rust ignore" transclude="example/entity-access/src/main.rs#typed-and-dynamic">let (task, whole) = ctx.get::&lt;(TaskView, EntityView)&gt;(id).await?;
assert_eq!(task.id(), whole.id());
assert_eq!(task.title()?, &quot;Print posters&quot;);</code></pre>

`TaskView` requires task membership. `EntityView` adds no membership
requirement. If you already have the entity view, `entity.cast::<TaskView>()?`
checks membership and reuses the same entity.

## Run the example

The [complete example](https://github.com/ankurah/ankurah.org/tree/docs/0.10/example/entity-access)
uses a temporary Sled database and `anyhow::Result`. Run it from the
documentation repository root.

```sh
cargo run --locked --manifest-path example/entity-access/Cargo.toml
```

The sample creates the task, reads the saved columns, follows the assignee
reference and updates two fields. The IDs and listing order vary by run.
The last line reads `Committed Print 50 posters (done)`.

Next, [edit two columns by property ID](editing-entities.md).
