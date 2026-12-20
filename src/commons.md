# Ankurah Commons

[Ankurah Commons](https://github.com/ankurah/commons) provides components
and property types that applications can share. Use it when two applications
need to agree on the meaning of a record. For example, an editor and a
review tool can both use `Principal` for the person who wrote a review.

```rust,ignore
use ankurah_commons::identity::PrincipalView;

let author = ctx.get::<PrincipalView>(id).await?;
println!("{}", author.display_name()?);
```

A Commons component works with the same [query methods](queries/index.md)
as one you define yourself. For example, if you know a person's handle
instead of their ID, you can fetch all matching principals. Handles need
not be unique.

```rust,ignore
let people = ctx.fetch::<PrincipalView>("handle = 'ada'").await?;
```

## What the applications share

Two structs can have identical field names and still refer to different
properties. Each Commons component ships with a `.evpack` file containing
the original events that define its component and property IDs. Both
applications use those same IDs. Ankurah reads the file at compile time
and installs the definitions on a node when the component is first used.

The applications still decide how to exchange records and
[who can read or edit them](guides/auth.md). A shared ownership or grant
record only has the effect that the application's policy gives it.

## Choose a compatible revision

Commons is distributed [from Git](https://github.com/ankurah/commons).
Check its [Cargo manifest](https://github.com/ankurah/commons/blob/main/Cargo.toml)
before adding it. The `identity` feature is enabled by default. Enable other
namespaces such as `work` or `messaging` as needed.

> **Version compatibility.** The [Commons revision used here](https://github.com/ankurah/commons/tree/e8f86e6fda39e10e4b52ac07f2a4e99a7a66f204)
> requires [its pinned Ankurah revision](https://github.com/ankurah/ankurah/tree/98627f862e0f913711ad2431077bcb8836bcbb00).
> Ankurah 0.10.0 rejects the bundled definition IDs in that revision.
> For an application using 0.10.0, choose a Commons revision whose
> definitions have been validated with that release.
