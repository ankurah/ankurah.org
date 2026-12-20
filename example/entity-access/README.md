# Querying one entity through several views

Run from the root of the documentation repository with stable Rust.

```sh
cargo run --locked --manifest-path example/entity-access/Cargo.toml
```

The example creates two albums on a temporary Sled node. Only one has a
review. It checks membership filtering, casts, property IDs and a live
query as the review changes from draft to published. The permissive policy
is for this local example.

After changing the Rust source, refresh and check the book excerpts.

```sh
liaison src/queries/index.md src/queries/syntax.md src/models.md src/glossary.md
liaison --check src/queries/index.md src/queries/syntax.md src/models.md src/glossary.md
```
