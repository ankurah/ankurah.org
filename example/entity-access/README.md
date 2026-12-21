# Querying one entity through several views

Run from the root of the documentation repository with stable Rust.

```sh
cargo run --locked --manifest-path example/entity-access/Cargo.toml --example quick-start
cargo run --locked --manifest-path example/entity-access/Cargo.toml
cargo run --locked --manifest-path example/entity-access/Cargo.toml --example related
```

The Quick Start corrects a release year and checks a live query. The related
example follows a reference and filters JSON. The main example creates two albums on a temporary Sled node. Only one has a
review. It checks membership filtering, casts, property IDs and a live
query as the review changes from draft to published. The permissive policy
is for this local example.

After changing the Rust source, refresh and check the book excerpts.

```sh
find "$PWD/src" -name '*.md' -print0 | xargs -0 liaison "$PWD/index.html"
find "$PWD/src" -name '*.md' -print0 | xargs -0 liaison --check "$PWD/index.html"
```
