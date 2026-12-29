# Artist, album, track: the programs

Two small Rust programs behind the post at <https://ankurah.org/blog/entity-component-graphs/>, for
Ankurah 0.10.3. They model the same records in two ways: Queen, the album *Greatest Hits* and its
track "Bohemian Rhapsody". The second adds another track and a fictional podcast episode. Each program starts one durable node
in its own process with temporary storage.

| Program | What it shows |
| --- | --- |
| `one_component_each` | One component for each kind of thing. The titles of albums and tracks are two properties, so a query for both must name each kind. |
| `built_of_components` | The album and its tracks share `Title`. An explicit membership check finds playable titles. Adding audio to an existing track changes the filtered list. A podcast episode then appears in both lists. |

The two are separate programs because components with the same label on one node share one
definition, and both models have an `Artist` and a `Track`. A component's label is by default its
struct's name in lower case. Queries use it too, as in `album::title`.

The programs were built with Rust 1.100.0. The locked dependencies need at least 1.89, which `uuid`
1.30.0 declares. Run either program from this folder:

```sh
cargo run --bin one_component_each
cargo run --bin built_of_components
```

The [0.10 announcement](https://ankurah.org/blog/ankurah-0-10/) models each track with
`Track`, `Title`, and `Duration`. Run `cargo test --test album_tracks` to compare three ways
to fetch tracks on the same album.

| Views requested | Filter and arguments | Result |
| --- | --- | --- |
| `(Track, Title, Duration)` | `("album = ?", album)` | Tracks 2 and 3, with their durations |
| `(Track, Title, Option<Duration>)` | `("album = ?", album)` | All three tracks, with `None` for “Bohemian Rhapsody” |
| `(Track, Title)` | `("album = ? AND MEMBEROF(?)", album, Duration)` | Tracks 2 and 3, with just their track and title views |

The test then adds the missing duration. The live query that requires `Duration` now includes
“Bohemian Rhapsody” under its original entity ID.

The announcement uses `tests/title.evpack` to define `Title` with a single `name` property.
The test reads the track and album names using that definition. The three schema IDs in the diagram
are the component, property and link IDs in this file. Use the supplied file to keep those IDs.
The original mint command was `evpack mint --label title --name Title --property name:yrs:string --out title.evpack`.

In `built_of_components`, `list_titles` asks Ankurah to sort the results. Both `Artist` and
`Title` declare a property called `name`. The query requests `Title`, so `ORDER BY name`
and `ORDER BY Title::name` resolve to the same property. The program checks the order and
identity of the results.

The catalog and audio player also share `tests/playable.evpack`. The original command was
`evpack mint --label playable --name Playable --property url:yrs:string --out playable.evpack`.
The URLs are example data. The program makes no audio requests.

At each step, `check_search` compares three fetches.

- `Title` lists every title in alphabetical order.
- `Title` with `selection!(MEMBEROF({Playable}) ORDER BY name)` returns just the titles that have an audio source.
- `(Title, Playable)` finds the same entities as the filtered query and returns both views.
  The test checks the IDs, titles and audio URLs.

The macro needs `ankql` in `Cargo.toml` and `use ankurah::selection;` in the program.
The positional form of the same filter is `("MEMBEROF(?) ORDER BY name", Playable)`.
You can also pass a component ID. Quoted labels such as `MEMBEROF('playable')` are deprecated
in 0.10.3 and scheduled for removal in 0.11.

`output/` holds one run of each program. The programs print the first six characters of each
ID. Entity IDs vary between runs. The shared Title definition keeps the same IDs as the stream
example. Both programs sort the fields of an individual entity for display.

The policy here permits everything and authenticates no one. Don't copy it into an application.
