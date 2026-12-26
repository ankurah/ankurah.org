# Artist, album, track: the programs

Two small Rust programs behind the post at <https://ankurah.org/blog/entity-component-graphs/>, for
Ankurah 0.10.2. They model the same records in two ways: Black Sabbath, the album *Paranoid* and its
track "Iron Man". The second program adds the track "War Pigs". Each program starts one durable node
in its own process with temporary storage.

| Program | What it shows |
| --- | --- |
| `one_component_each` | One component for each kind of thing. The titles of albums and tracks are two properties, so a query for both must name each kind. |
| `built_of_components` | Kinds of thing built of components. The album and its tracks share `Title`, so one query finds them all. "Iron Man" becomes a single when it gets a `Release` of its own. |

The two are separate programs because components with the same label on one node share one
definition, and both models have an `Artist` and a `Track`. A component's label is by default its
struct's name in lower case. Queries use it too, as in `album::title`.

The programs were built with Rust 1.100.0. The locked dependencies need at least 1.89, which `uuid`
1.30.0 declares. Run either program from this folder:

```sh
cargo run --bin one_component_each
cargo run --bin built_of_components
```

`output/` holds the output of one run of each. The programs print the first six characters of each
ID. IDs differ from run to run. The programs sort the lines of a query's result, because the library
promises no order. They also sort an entity's components and properties.

The policy here permits everything and authenticates no one. Don't copy it into an application.
