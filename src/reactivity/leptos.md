# Leptos Bindings

A Leptos component can read a live query in a reactive closure. When an
album enters or leaves the results, Leptos updates the count. The query
owns the list throughout.

## Connect the two reactive systems

Use Leptos 0.8 with `ankurah-signals = "0.10"`. The default features include
`reactive-graph`. In a browser app, install the bridge once on the UI thread
before mounting the app.

```rust,ignore
use ankurah_signals::{CurrentObserver, ReactiveGraphObserver};

CurrentObserver::set(ReactiveGraphObserver::new());
```

The bridge connects reads of Ankurah signals to Leptos's dependency tracking.
It is independent of [starting the browser node](../guides/connecting.md#connect-a-browser).
Wait for that node's context before constructing queries.

## Pass a live query to a component

Use the `Album` component from [Quick Start](../getting-started/quick-start.md).
Create the query once in the code that owns the screen. If you need to
distinguish loading from zero matches, await initialization there.

```rust,ignore
let albums = ctx.query::<Album>("artist = 'Prince'")?;
albums.wait_initialized().await?;
```

Render `view! { <AlbumCount albums=albums /> }` when the query is ready.

```rust,ignore
use ankurah::LiveQuery;
use ankurah_signals::Get as _;
use leptos::prelude::*;

#[component]
fn AlbumCount(albums: LiveQuery<AlbumView>) -> impl IntoView {
    view! {
        <p>"Matching albums: " {move || albums.get().len()}</p>
    }
}
```

The placement of `get()` matters. Inside the closure, Leptos tracks it
and reruns the count when the query changes. If you compute the length
once before `view!`, the component displays a fixed number.

**Check the behavior.** With *Purple Rain* in the result, the count is one.
Add *Parade* by Prince and it becomes two. Changing *Parade*'s year keeps
it at two because the query filters by artist.

The bridge is experimental. For the underlying observer model, see
[Ankurah Signals](../signals.md). For a two-client check, see
[Testing Your App](../guides/testing.md).
