# Upgrading to 0.10

Treat the move from 0.9 to 0.10 as a coordinated change to your app,
its data and its peers. Start on a copy with separate storage. Keep the
original binaries and [a consistent backup](deployment.md#backups)
until you've verified the result.

## Update your application

| In a 0.9 app | In 0.10 |
| --- | --- |
| `#[derive(Model)]` on a Rust struct | Use `#[derive(Component)]`. An entity can carry several components. |
| A single model determines how you query | Request [a component, a tuple, or the whole entity](../queries/index.md). Each match returns the corresponding views. |
| Startup code creates or waits for a System | [Wait for the node](node-lifecycle.md) with `node.wait_ready().await?`. Connect an ephemeral client first. |
| Entity IDs stored as ULIDs | Use `EntityId` and its current encoding. Review database columns, links and external references that assumed the old size or sort order. |

Update Ankurah, the relevant [connector and storage crates](../reference/api.md)
and your shared component definitions together. Rebuild generated bindings.
If you share minted definitions, verify that their IDs load with the
release before distributing them to clients.

### Updating reads from 0.10.0

Starting with 0.10.1, specify a projection on `ctx.get`, `ctx.fetch` and
`ctx.query`. Replace `ctx.fetch::<AlbumView>(filter)` with
`ctx.fetch::<Album>(filter)`. For a tuple, change each member. Use
`Entity` wherever you requested a whole entity with `EntityView`.
If you previously wrote `let albums: Vec<AlbumView> = ctx.fetch(filter).await?`,
add `::<Album>` to `fetch`. Rust cannot infer the projection from its view type.
The returned views, callback types and `cast::<ReviewView>()` stay the same.

## Rehearse the data move

Use the version that created the old store to read it. Import the data
into a fresh 0.10 store through a migration path you have tested. Plan
for entity IDs to change. Verify references between records as well as
IDs copied into URLs, JSON, text or external systems.

Compare counts and representative values, including collaborative text.
Exercise reads and edits with the same permissions your users have. Start
a second 0.10 client and [test synchronization](testing.md) in both
directions. Keep the old and new deployments isolated during rehearsal.

## Switch over

Pause writes on the old deployment before the final export. Keep a
restorable copy, switch clients and servers together, and repeat the
checks above before accepting new writes. If you roll back after that
point, account for writes made on the new system.

## Earlier upgrades from 0.8 to 0.9

- **Pre-0.9 LWW buffers load lazily.** 0.9 reads pre-0.9 LWW state
  buffers through a legacy fallback and rewrites each entity in the
  current format on its next save -- no migration step. Details in
  [Property Backends](../internals/property-backends.md).
- **Upgrade all nodes together.** There is no protocol version negotiation
  yet, and 0.8.x binaries cannot read 0.9 state buffers, so mixed-version
  fleets are not supported across the 0.8 -> 0.9 boundary.
