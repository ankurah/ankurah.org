# Signals and Observers

Ankurah Signals is a standalone Rust library for tracking which values a
piece of code reads. You can use it for UI state without a database, a node
or a UI framework.

Suppose a music app shows a heading for the selected artist. The selection
belongs to the person using the app. Changing it should update the heading
without writing anything to the shared catalog.

## Run an observer

Add `ankurah-signals = "0.10"` to your project's dependencies. Put this in
`src/main.rs` and run `cargo run`.

```rust,ignore
use ankurah_signals::{CallbackObserver, Get, Mut};
use std::sync::Arc;

fn main() {
    let artist = Mut::new("Prince");
    let selected = artist.read();

    let label = CallbackObserver::new(Arc::new(move || {
        println!("Albums by {}", selected.get());
    }));
    label.trigger();
    artist.set("Joni Mitchell");
}
```

```text
Albums by Prince
Albums by Joni Mitchell
```

`artist` can write the selection. `selected` is a read-only handle to the
same value. Calling `trigger()` runs the observer once. The call to
`selected.get()` during that run records a dependency. The next `set`
triggers a second run.

**Try it.** Replace `selected.get()` with `selected.peek()` and import
`Peek` in place of `Get`. The first line still prints. The second
disappears because `peek` reads without registering a dependency.

## Listen for changes directly

If you know exactly which value matters, attach a callback to it. Add
this before `artist.set(...)`. A subscription delivers subsequent changes.
Dropping its guard stops delivery.

```rust,ignore
use ankurah_signals::Subscribe;

let _guard = artist.subscribe(|name| println!("Selected {name}"));
```

## Choose a signal

| Type | Semantics |
|------|-----------|
| `Mut<T>` | Read/write cell. `set()` notifies dependents |
| `Read<T>` | Read-only handle sharing a `Mut`'s cell |
| `Map` | Transforms an upstream signal on every read (no cache) |
| `Memo` | Like `Map`, but caches until the upstream changes |
| `Calculated<T>` | Runs a closure, auto-tracks every signal it reads, recomputes on change |

Use a derived value for a calculation and an observer for an effect such
as rendering. When you also use the database, [a live query](reactivity/index.md)
can participate in the same observer as the local selection.

[Ankurah Signals API](https://docs.rs/ankurah-signals/0.10.0/ankurah_signals/)
