# Ankurah Commons

[Ankurah Commons](https://github.com/ankurah/commons) provides components
and property types that applications can share. Use it when two applications
need to agree on the meaning of a record. For example, an editor and a
review tool can both use `Principal` for the person who wrote a review.

```rust,ignore
use ankurah_commons::identity::Principal;

let author = ctx.get::<Principal>(id).await?;
println!("{}", author.display_name()?);
```

A Commons component works with the same [query methods](queries/index.md)
as one you define yourself. For example, if you know a person's handle
instead of their ID, you can fetch all matching principals. Handles need
not be unique.

```rust,ignore
let people = ctx.fetch::<Principal>("handle = 'ada'").await?;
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

> **Version compatibility.** The [Commons revision used here](https://github.com/ankurah/commons/tree/0732e34541c92c75e4de57b12e08daff29c9cfd4)
> depends on [Ankurah 0.10.2](https://github.com/ankurah/ankurah/tree/ankurah-v0.10.2).
> If you use another Ankurah release, choose a Commons revision whose
> definitions have been validated with that release.
