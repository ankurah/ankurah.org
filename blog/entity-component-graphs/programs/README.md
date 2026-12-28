# Artist, album, track: the programs

Two small Rust programs behind the post at <https://ankurah.org/blog/entity-component-graphs/>, for
Ankurah 0.10.2. They model the same records in two ways: Queen, the album *Greatest Hits* and its
track "Bohemian Rhapsody". The second program adds the track "Another One Bites the Dust". Each program starts one durable node
in its own process with temporary storage.

| Program | What it shows |
| --- | --- |
| `one_component_each` | One component for each kind of thing. The titles of albums and tracks are two properties, so a query for both must name each kind. |
| `built_of_components` | Kinds of thing built of components. The album and its tracks share `Title`, so one query finds them all. "Bohemian Rhapsody" becomes a single when it gets a `Release` of its own. |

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
`Track`, `Title`, and `Duration`. Run `cargo test --test album_tracks` to compare a fetch, a live
query and an explicit `MEMBEROF('duration')` condition. All three leave out the track with no
duration. The explicit condition lets the caller request just the `Track` and `Title` views.
When the test adds the duration to that track, the live query picks up its original entity ID.

The announcement uses `tests/title.evpack` to define `Title` with a single `name` property.
The test reads the track and album names using that definition. The three schema IDs in the diagram
are the component, property and link IDs in this file. Use the supplied file to keep those IDs.
The original mint command was `evpack mint --label title --name Title --property name:yrs:string --out title.evpack`.

`output/` holds the output of one run of each. The programs print the first six characters of each
ID. Entity IDs vary between runs. The shared Title definition keeps the same IDs as the stream example. The programs sort the lines of a query's result, because the library
promises no order. They also sort an entity's components and properties.

The policy here permits everything and authenticates no one. Don't copy it into an application.
