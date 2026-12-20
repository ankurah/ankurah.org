# Dynamic entity access

From the documentation repository root, run this isolated 0.10 example with stable Rust.

```sh
cargo run --locked --manifest-path example/entity-access/Cargo.toml
```

The example creates a temporary Sled node, gives a task an assignment, and
hands just the entity ID to an inspector. The inspector reads the five
properties, follows the assignee reference and distinguishes two fields named
`note`. It queries by status and compares a pending edit with a snapshot
before committing. No running server or persistent database is required.
The permissive policy is for this local example.

The dependency revision in `Cargo.toml` pins the example independently of
the older application workspace. After editing the Rust source, refresh the
book excerpts and verify their contents.

```sh
liaison src/guides/dynamic-entities.md src/guides/editing-entities.md
liaison --check src/guides/dynamic-entities.md src/guides/editing-entities.md
```
