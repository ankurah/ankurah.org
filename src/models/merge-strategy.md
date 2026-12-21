# Choosing a Merge Strategy (LWW vs Yrs)

A **merge strategy** determines what happens when two nodes edit the
same field concurrently. A review can accept contributions from both
editors, but its publication status needs one winner. Choose a strategy
for each field when you define the component. Fields marked
`#[component(ephemeral)]` stay local and have no replicated backend.

Each strategy is implemented by a **property backend**. It defines how
to encode an edit and how to merge incoming edits to the same property.
See the [backend contract](../internals/property-backends.md) for the
engine's side of that interface.

## The active backends

| Backend | Name on the wire | Data model | Concurrency policy |
|---------|------------------|------------|--------------------|
| **Yrs** | `"yrs"` | Collaborative text (`String`) backed by a CRDT document | Concurrent CRDT updates apply deterministically; inserts can interleave |
| **LWW** | `"lww"` | Scalar register per property | One winner per property; causally newest wins, deterministic tiebreak |

Component fields choose their backend at definition time. String fields default
to Yrs text; a field can opt into LWW explicitly:

```rust,ignore
use ankurah::Component;

#[derive(Component, Debug)]
pub struct Record {
    #[active_type(LWW)]
    pub title: String,     // one winner under concurrency
    pub notes: String,     // Yrs text: concurrent edits interleave
}
```

## How operations travel

When a transaction commits, each backend emits its pending operations.
The event body carries them alongside any component membership changes.
For example, editing the title and the notes in one transaction can produce
an update containing both LWW and Yrs operations.

```text
Update
  operations
    Backend "lww"  → title replacement
    Backend "yrs"  → text edits to notes
```

On the receiving side, the backend name routes each diff back to the right
backend. Backends also serialize a **state buffer** (their full current
state) for snapshots; `from_state_buffer` reconstitutes a backend without
replaying history.

## The trait, in terms of responsibilities

`PropertyBackend` (in `core/src/property/backend/mod.rs`) asks each backend
to be able to:

- **Report itself**: `property_backend_name()`, `properties()`,
  `property_values()`.
- **Round-trip state**: `to_state_buffer` / `from_state_buffer`.
- **Emit changes**: `to_operations`, draining writes made through the component
  API since the last drain.
- **Apply changes and resolve concurrency** with `apply_layer`. It
  receives an `EventLayer` and implements the backend's merge policy.
  LWW records which event wrote each property.

The iterator emits topological sweep generations, earliest first. Same-layer
events in the divergent region are concurrent, but the sweep can also emit
accumulated events below the meet as inert `already_applied` context. Such a
context event can be causally related to a divergent event in the same layer.
Backends therefore must use `layer.compare`, not layer membership or iteration
order, to determine causality:

- `already_applied` events are context: their effects are in your state;
- `to_apply` events are new: fold them in according to your policy;
- the layer carries the accumulated DAG, so you can compare any two event ids
  (`layer.compare`) and test whether an id was part of the explored graph at
  all (`layer.dag_contains`).

Entities feed layers to every backend that appears in the merge, and if an
event introduces a backend the entity has never seen, the new backend is
created and replayed with all earlier layers first, so late-appearing
backends do not miss context.

## Yrs: concurrency handled by the data type

The Yrs backend wraps a `yrs` CRDT document. Its operations are encoded
document updates; its state buffer is the whole document encoded as one
update.

Its `apply_layer` is almost trivial, and that is the point:

```text
for each to_apply event:
    apply its updates to the document
```

CRDT updates are commutative and idempotent, so order within the layer does
not matter and `already_applied` context is unnecessary. Concurrent insert
runs survive and whole-field `replace` calls may visibly interleave their
insertions. The result converges, but convergence is not the same as preserving
each author's higher-level intent. Choose Yrs when collaborative text semantics
fit the product, not as a promise of universally lossless editing.

## LWW: one winner per property, chosen causally

Suppose Alice and Bob both edit a title while offline. Their nodes can
receive the edits in either order. To pick the same title, each node
compares the two writes using the same pair of values.

1. **Event generation.** The higher generation wins. A write based on a
   previous edit has a higher generation than that edit.
2. **Event ID.** When the generations match, the higher event ID wins.
   The ID is derived from the event's contents, so both nodes can break
   the tie without comparing clocks.

The comparison happens separately for each property. If Alice also changed
the artist and Bob only changed the title, Alice's artist survives either
way.

### The provenance invariant

Each stored register keeps the winning value and its writer's generation
and event ID. That pair represents the best write to the property in the
history already applied. A node can compare a new write directly with
that pair, even after it loads the register from a snapshot.

If both generations reach the maximum representable value, a descendant
can tie its ancestor. The [0.10 implementation](https://github.com/ankurah/ankurah/blob/ankurah-v0.10.0/core/src/property/backend/lww.rs)
uses causal comparison in that case.

## Extending the built-in backend set

This is currently a contributor workflow inside the Ankurah repository, not a
stable external plugin API. The event-DAG layer interfaces needed by a backend
are crate-private, `backend_from_string` is hardcoded, and the derive registry
loads only the built-in Yrs and LWW definitions. A future public registry would
need to expose those seams first.

Within the core repository, a new backend is viable if it can honestly
implement the contract:

1. Operations must round-trip: the receiving node must be able to apply
   the operations emitted by `to_operations` through `apply_layer`.
2. State buffers must round-trip losslessly, including whatever provenance
   the backend needs for future resolution.
3. `apply_layer` must be deterministic given the same layer and prior state,
   and must not infer causality from layer membership or iteration order; use
   `layer.compare`.
4. Resolution may only depend on the graph (via `layer.compare` /
   `layer.dag_contains`) and event contents, never on wall clocks or arrival
   order. That is the property that makes every node converge.

Register the backend name in `backend_from_string` and extend the derive
registry/configuration. The surrounding event pipeline is designed to remain
unchanged, but 0.10 still requires changes to Core to install a storage backend.
