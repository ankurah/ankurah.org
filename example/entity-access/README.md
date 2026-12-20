# Dynamic entity access

Run this example from the documentation repository root with stable Rust.

```sh
cargo run --locked --manifest-path example/entity-access/Cargo.toml
```

The example creates a temporary Sled node and a task with an assignment.
`read_row` reads a saved list of property IDs in column order. The example
also lists available fields, follows the assignee reference, filters rows
by status and commits an edit. The permissive policy is for local use.

The manifest pins the example independently of the other workspaces. After
changing the Rust source, refresh and check the excerpts in the book.

```sh
liaison src/guides/dynamic-entities.md src/guides/editing-entities.md
liaison --check src/guides/dynamic-entities.md src/guides/editing-entities.md
```
