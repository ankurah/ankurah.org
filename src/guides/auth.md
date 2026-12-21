# Authentication & Policy

Every Ankurah node runs a **policy agent**. It decides what a caller
may read and write. The node [proves possession of its own key](node-lifecycle.md#possession-is-not-permission)
when it connects to a peer. Application requests carry the user's identity
separately.

Most examples in this book use `PermissiveAgent::new()`. It lets anyone
read and write, which makes it useful for trying examples locally.
For access control, use the JWT extension or implement `PolicyAgent`.

## What a policy agent decides

The [0.10 policy hooks](https://github.com/ankurah/ankurah/blob/ankurah-v0.10.0/core/src/policy.rs)
distinguish several operations.

| Operation | Hook |
| --- | --- |
| Send or authenticate a peer request | `sign_request`, `check_request` |
| Register a component | `check_schema_registration` |
| Filter a fetch or live query | `query_predicate` |
| Filter retrieval by ID | `retrieval_predicate` |
| Check entities or events for a read | `check_reads`, `check_read_event` |
| Check a proposed state or event | `check_write`, `check_write_event` |

A caller can see an error on a denied operation. A filter can also omit
an entity from the results, so a missing result alone doesn't tell you
whether the entity exists.

## The JWT extension

`ankurah-jwt-auth` supplies a policy agent that verifies RS256 tokens and
applies roles, privileges and row filters. The optional `watcher` feature
lets a server follow changes to a policy file.

```toml
ankurah-jwt-auth = { version = "0.10", features = ["watcher"] }
```

**Durable server.** On a fresh store, install the policy before waiting for readiness.
Keep the watcher handle if you want to apply subsequent file changes.

```rust,ignore
use ankurah_jwt_auth::{JwtAgent, JwtContext, PolicyWatcher, SigningKeys};

let pem = std::fs::read_to_string("private_key.pem")?;
let keys = SigningKeys::from_pem(&pem)?;
let path = std::fs::canonicalize("policy.json")?;
let agent = JwtAgent::new_durable(keys.clone(), &path)?;
let node = Node::new_durable(Arc::new(storage), agent.clone());
agent.set_policy(&node, &agent.config()).await?; // First installation
node.wait_ready().await?;
let _watcher = PolicyWatcher::start(path, &node, agent.clone());
```

When reopening the store, omit the `set_policy` call to keep the stored
policy. To replace it explicitly, call
`agent.set_policy_from_file(&node, "policy.json").await?`.
[Watching the file](https://github.com/ankurah/ankurah/blob/ankurah-v0.10.0/extensions/jwt-auth/src/watcher.rs)
is optional.

**Authenticated context.** Verify the token before constructing the
context. `from_claims` accepts the claims you give it. Here the post's
author comes from the verified subject, matching the policy below.

```rust,ignore
let claims = keys.verify(&token)?;
let author = claims.sub.clone();
let context = node.context_async(JwtContext::from_claims(claims, token)).await?;

let trx = context.begin();
trx.create(&Post {
    title: "Hello World".into(),
    body: "First post!".into(),
    author,
}).await?;
trx.commit().await?;
```

**Ephemeral client.** Start with `JwtAgent::new_ephemeral()`. The client
can synchronize the policy and public verification key from a durable
node. Keep the private key on the server. The receiving node verifies
the token on incoming requests.

## The policy file

The `roles` map grants privileges. The `collections` map associates them
with operations on named components.

```json
{
  "roles": {
    "Admin":  ["*"],
    "Editor": ["view_posts", "write_posts", "manage_posts"],
    "Author": ["view_posts", "write_posts"]
  },
  "collections": {
    "post": {
      "read":  "view_posts",
      "write": "write_posts",
      "scope": [
        { "filter": "author = $jwt.sub", "unless_privilege": "manage_posts" }
      ]
    }
  }
}
```

- Either `read` or `write` lets the caller scan for matching entities,
  subject to the applicable scope. Only `write` grants edits.
- An optional `retrieve` privilege lets a caller follow references and
  retrieve known IDs without granting a scan. A query with an ID predicate
  still counts as a scan.
- A role with `"*"` satisfies any named privilege. The component still
  needs an [operation rule](https://github.com/ankurah/ankurah/blob/ankurah-v0.10.0/extensions/jwt-auth/src/config.rs).
- `scope` rules add **row-level** restriction: the filter is an AnkQL
  predicate that is AND-ed onto every query the user runs. Here, Authors
  may read and write only their own posts (`author = $jwt.sub`). Editors
  also hold `manage_posts`, so they bypass the rule via
  `unless_privilege` while still satisfying the shared `write_posts`
  collection gate.

Scope details that matter in practice:

- **Claims become literals, safely.** `$jwt.sub`, `$jwt.email`,
  `$jwt.name`, and `$jwt.custom.<field>` substitute as *values* into the
  parsed predicate -- claim content can never alter the filter's
  structure, and a missing claim fails closed.
- **Rules compose with AND**, fail-closed: multiple rules all apply.
- **`applies_to`** scopes a rule to `"read"`, `"write"`, or both
  (default). A write-only rule gates mutations without hiding rows.
- **Check each component on a shared entity.** In the [JWT implementation](https://github.com/ankurah/ankurah/blob/ankurah-v0.10.0/extensions/jwt-auth/src/bound_policy.rs),
  another component can grant access to the same entity. For an update,
  an existing membership must authorize the change against both the old
  and new state. Adding a new membership cannot authorize that change.

## Current limitations (read before shipping)

- **Policy enforcement.** Review the [policy audit](https://github.com/ankurah/ankurah/issues/336)
  before relying on this beta extension as a security boundary. A role
  with the configured write privilege can also scan matching entities.
- **Verification defaults.** The [0.10 verifier](https://github.com/ankurah/ankurah/blob/ankurah-v0.10.0/extensions/jwt-auth/src/keys.rs)
  uses [jwt-simple defaults](https://docs.rs/jwt-simple/0.12.13/jwt_simple/common/struct.VerificationOptions.html).
  Version 0.12.13 allows 15 minutes of clock skew and sets no issuer or
  audience restriction. Check these settings against your application's requirements.
- **Keys and tokens.** The extension uses a single RS256 verification key.
  It doesn't select keys from a JWKS endpoint. Your login service issues
  tokens. Use `wss://` to protect credentials in transit.
- **Scope filters.** Custom claims used in filters must be strings.

## Failure modes at a glance

| Symptom | What to check |
| --- | --- |
| Token verification fails | Confirm the public key, subject and token lifetime. |
| A known ID works but a query does not | Look for `retrieve` without a scan privilege. |
| An expected row is missing | Check the caller's roles, matching memberships and scope predicates. |
| A write is denied | Check the write privilege and the row before and after the edit. |
| A policy change is denied | Policy entities require a privileged context. |

## Writing your own agent

`PolicyAgent` is a normal trait: implement the hooks above over your own
`ContextData` type if JWTs are not your model. `PermissiveAgent` (allow
everything) and `JwtAgent` (claims-driven RBAC plus row scopes) are the
two shipped reference points, and the
[API reference](../reference/api.md) links to the full trait docs.
