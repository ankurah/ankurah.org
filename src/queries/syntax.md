# AnkQL Syntax

AnkQL filters entities using SQL-like expressions. The examples use the
`Album` and `Review` components from [Querying Data](index.md).

## Basic Comparisons

```text
field = value       # Equality
field != value      # Not equal
field > value       # Greater than
field >= value      # Greater than or equal
field < value       # Less than
field <= value      # Less than or equal
```

### Examples

<pre><code class="language-rust ignore" transclude="example/entity-access/src/ankql.rs#syntax-string-eq">let albums = ctx.fetch::&lt;Album&gt;(&quot;name = &#39;Parade&#39;&quot;).await?;</code></pre>

<pre><code class="language-rust ignore" transclude="example/entity-access/src/ankql.rs#syntax-numeric">let albums = ctx.fetch::&lt;Album&gt;(&quot;year &gt; 1985&quot;).await?;</code></pre>

<pre><code class="language-rust ignore" transclude="example/entity-access/src/ankql.rs#syntax-not-eq">let albums = ctx.fetch::&lt;Album&gt;(&quot;artist != &#39;Unknown&#39;&quot;).await?;</code></pre>

## Properties and membership

In a query for `(Album, Review)`, you can use `year` from `Album`
and `status` from `Review` together. When a name refers to two different
property IDs, qualify it with the component name or label, as in
`review::status`. A shared property with the same ID needs no qualifier.

<pre><code class="language-rust ignore" transclude="example/entity-access/src/main.rs#qualified">let typed = ctx.fetch::&lt;Album&gt;(&quot;review::status = &#39;draft&#39;&quot;).await?;</code></pre>

This returns only an `AlbumView` for each match. The qualifier identifies
the property. To require membership in `Review`, request
[a tuple of components](index.md#fetch-several-components) or use
`MEMBEROF('review')`.

| Selection for `Album` | Which albums match? |
| --- | --- |
| `MEMBEROF('review')` | Every album with the Review component |
| `review::status IS NULL` | Albums without a status value, including albums without Review |
| `MEMBEROF('review') AND status = 'draft'` | Albums with Review whose status is draft |

`IS NULL` also matches a missing JSON path. Use `IS NOT NULL` to require a
value. A comparison against a missing value doesn't match, even under
`NOT`.

A query for `Entity` alone supplies no component for a bare name.
`MEMBEROF('album') AND year = 1984` supplies that context. If you know the
property ID, you can pass it to `selection!` directly. This works even when
the local catalog has no name for it.

<pre><code class="language-rust ignore" transclude="example/entity-access/src/main.rs#property">let rows = ctx
    .fetch::&lt;Entity&gt;(selection!(&quot;{} = 1984&quot;, year_id))
    .await?;</code></pre>

## Logical Operators

Combine conditions with `AND` and `OR`:

```text
condition1 AND condition2
condition1 OR condition2
```

Use parentheses for complex logic:

```text
(condition1 OR condition2) AND condition3
```

### Examples

<pre><code class="language-rust ignore" transclude="example/entity-access/src/ankql.rs#syntax-and">let albums = ctx.fetch::&lt;Album&gt;(&quot;year &gt; 1980 AND year &lt; 1990&quot;).await?;</code></pre>

<pre><code class="language-rust ignore" transclude="example/entity-access/src/ankql.rs#syntax-or">let albums = ctx.fetch::&lt;Album&gt;(&quot;artist = &#39;Prince&#39; OR artist = &#39;Madonna&#39;&quot;).await?;</code></pre>

<pre><code class="language-rust ignore" transclude="example/entity-access/src/ankql.rs#syntax-combined">let albums = ctx
    .fetch::&lt;Album&gt;(&quot;(artist = &#39;Prince&#39; OR artist = &#39;Madonna&#39;) AND year &gt; 1985&quot;)
    .await?;</code></pre>

## The IN Operator

Check if a value is in a list:

```text
field IN (value1, value2, value3)
```

### Example

<pre><code class="language-rust ignore" transclude="example/entity-access/src/ankql.rs#syntax-in">let albums = ctx.fetch::&lt;Album&gt;(&quot;year IN (1984, 1985, 1986)&quot;).await?;</code></pre>

## Ordering Results

Use `ORDER BY` to sort results:

```text
... ORDER BY field ASC
... ORDER BY field DESC
```

### Examples

<pre><code class="language-rust ignore" transclude="example/entity-access/src/ankql.rs#syntax-order-desc">let albums = ctx.fetch::&lt;Album&gt;(&quot;year &gt; 1980 ORDER BY year DESC&quot;).await?;</code></pre>

<pre><code class="language-rust ignore" transclude="example/entity-access/src/ankql.rs#syntax-order-asc">let albums = ctx.fetch::&lt;Album&gt;(&quot;true ORDER BY name ASC&quot;).await?;</code></pre>

## Selecting All Entities

Use `true` to match every entity with the requested component.

<pre><code class="language-rust ignore" transclude="example/entity-access/src/ankql.rs#syntax-all">let albums = ctx.fetch::&lt;Album&gt;(&quot;true&quot;).await?;</code></pre>

## String Values

String literals use single quotes:

<pre><code class="language-rust ignore" transclude="example/entity-access/src/ankql.rs#syntax-string-literal">let albums = ctx.fetch::&lt;Album&gt;(&quot;name = &#39;Purple Rain&#39;&quot;).await?;</code></pre>

For a value containing a single quote, use typed substitution. AnkQL does not
implement SQL's doubled-quote escape inside string literals:

<pre><code transclude="example/server/src/main.rs#syntax-escape-quote">let name = &quot;Rock &#39;n&#39; Roll&quot;;
let albums: Vec&lt;AlbumView&gt; = fetch!(ctx, &quot;name = {}&quot;, name).await?;</code></pre>

## Variable Interpolation

Use `selection!` to pass typed values to `ctx.fetch::<Album>` or
`ctx.query::<Album>`. The `fetch!` shorthand takes its view type from
the result annotation, such as `Vec<AlbumView>`.

### Unquoted Form

The unquoted form is the most concise. Variables expand to equality by default:

```rust,ignore
let artist = "Prince";
let albums: Vec<AlbumView> = fetch!(ctx, {artist}).await?;
```

Add comparison operators as prefixes:

<pre><code transclude="example/server/src/main.rs#syntax-interpolate-int">// Unquoted form: {&gt;year} expands to year &gt; {year}
let year = 1985;

let albums: Vec&lt;AlbumView&gt; = fetch!(ctx, {&gt;year}).await?;</code></pre>

All comparison operators work: `{>var}`, `{<var}`, `{>=var}`, `{<=var}`, `{!=var}`:

<pre><code transclude="example/server/src/main.rs#fetch-unquoted-comparisons">// All comparison operators work: &gt;, &lt;, &gt;=, &lt;=, !=
let year = 1985;

let _newer: Vec&lt;AlbumView&gt; = fetch!(ctx, {&gt;year}).await?;
let _older: Vec&lt;AlbumView&gt; = fetch!(ctx, {&lt;year}).await?;
let _gte: Vec&lt;AlbumView&gt; = fetch!(ctx, {&gt;=year}).await?;
let _lte: Vec&lt;AlbumView&gt; = fetch!(ctx, {&lt;=year}).await?;
let _not_eq: Vec&lt;AlbumView&gt; = fetch!(ctx, {!=year}).await?;</code></pre>

Combine conditions with AND/OR:

<pre><code transclude="example/server/src/main.rs#fetch-unquoted-combined">// Combine multiple conditions with AND/OR
let artist = &quot;Prince&quot;;
let year = 1985;

let albums: Vec&lt;AlbumView&gt; = fetch!(ctx, {artist} AND {&gt;year}).await?;</code></pre>

Mix unquoted variables with explicit comparisons:

<pre><code transclude="example/server/src/main.rs#fetch-unquoted-mixed">// Mix unquoted variables with explicit comparisons
let artist = &quot;Prince&quot;;
let year = 1985;

let albums: Vec&lt;AlbumView&gt; = fetch!(ctx, {artist} AND year &gt; {year}).await?;</code></pre>

### Quoted Form

Use quoted form for string literals and positional arguments:

Placeholders are typed values. Do **not** wrap `{}` in AnkQL quotes, even
when the argument is a string; quotes are only for string literals written
directly in the query.

<pre><code transclude="example/server/src/main.rs#syntax-interpolate-str">// String positional arguments are typed; do not quote `{}` placeholders.
let artist = &quot;Prince&quot;;

let albums: Vec&lt;AlbumView&gt; = fetch!(ctx, &quot;artist = {}&quot;, artist).await?;</code></pre>

Multiple variables:

<pre><code transclude="example/server/src/main.rs#syntax-interpolate-multi">// Multiple variables with quoted form
let min_year = 1980;
let max_year = 1990;

let albums: Vec&lt;AlbumView&gt; = fetch!(ctx, &quot;year &gt;= {} AND year &lt;= {}&quot;, min_year, max_year).await?;</code></pre>

Pure string literals (no variables):

<pre><code transclude="example/server/src/main.rs#fetch-quoted-literal">// Quoted form for pure string literals
let albums: Vec&lt;AlbumView&gt; = fetch!(ctx, &quot;artist = &#39;Prince&#39; AND year &gt; 1985&quot;).await?;</code></pre>

### Parameters in a live query

Use `selection!` to build the same parameterized expression for `query`.

<pre><code class="language-rust ignore" transclude="example/entity-access/src/ankql.rs#query-quoted-literal">let artist = &quot;Prince&quot;;
let live = ctx.query::&lt;Album&gt;(selection!(&quot;artist = {} AND year &gt; 1985&quot;, artist))?;</code></pre>

## Common Patterns

### Check if entity exists

<pre><code transclude="example/server/src/main.rs#syntax-exists">// Check if any entities match the query
let album_name = &quot;Purple Rain&quot;;
let matching_albums: Vec&lt;AlbumView&gt; = fetch!(ctx, &quot;name = {}&quot;, album_name).await?;
let exists = matching_albums.len() &gt; 0;</code></pre>

### Get the first match

`fetch_one` returns `Some(view)` for the first match or `None` for an empty result.

<pre><code class="language-rust ignore" transclude="example/entity-access/src/ankql.rs#syntax-first">let album = ctx.fetch_one::&lt;Album&gt;(&quot;name = &#39;Purple Rain&#39;&quot;).await?;</code></pre>

### Count matches

<pre><code class="language-rust ignore" transclude="example/entity-access/src/ankql.rs#syntax-count">let count = ctx.fetch::&lt;Album&gt;(&quot;year &gt; 1985&quot;).await?.len();</code></pre>

## Next Steps

- [Querying Data](index.md) explains how a projection determines the views you get back.
- [React Bindings](../reactivity/react.md) - Using queries in React components
