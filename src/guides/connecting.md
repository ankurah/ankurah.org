# Connecting Nodes

A browser and a server each run an Ankurah node. Your application reads
from the browser's node. When the server sends a matching change, that
node applies it and the same live query updates the screen.

## Start a durable server

A **durable** node retains the history for the data it stores. This server
opens Sled, waits for the node's identity, catalog and policy to be ready,
and listens for WebSocket connections.

<pre><code class="language-rust ignore" transclude="example/startup/src/lib.rs#server-startup">let storage = SledStorageEngine::with_path(storage_dir)?;
let node = Node::new_durable(Arc::new(storage), PermissiveAgent::new());
node.wait_ready().await?;

let mut server = WebsocketServer::new(node);
server.run(&quot;127.0.0.1:9797&quot;).await?;</code></pre>

Use `PermissiveAgent` only in a trusted development environment.
[Authentication & Policy](auth.md) describes how to restrict access.

## Connect a browser

An **ephemeral** node can retain a working set in IndexedDB across page
reloads. It can get current state from a durable peer without keeping the
entire history. The role describes what the node must retain, even when
the storage itself is persistent.

<pre><code class="language-rust ignore" transclude="example/startup/src/lib.rs#browser-startup">let storage = IndexedDBStorageEngine::open(&quot;myapp&quot;).await?;
let node = Node::new(Arc::new(storage), PermissiveAgent::new());
let client = WebsocketClient::new(node.clone(), server_url)?;
node.wait_ready().await?;
let context = node.context(DEFAULT_CONTEXT)?;</code></pre>

The startup order matters. Connect before waiting for readiness because
the client may need catalog information from its peer. Keep both `client`
and `context` alive. Mount the parts of the UI that issue queries only
after initialization succeeds.

## Connect a native client

The same sequence works with a local Sled store. The native WebSocket
constructor is asynchronous.

<pre><code class="language-rust ignore" transclude="example/startup/src/lib.rs#native-client-startup">let storage = SledStorageEngine::with_path(storage_dir)?;
let node = Node::new(Arc::new(storage), PermissiveAgent::new());
let client = WebsocketClient::new(node.clone(), server_url).await?;
node.wait_ready().await?;
let context = node.context(DEFAULT_CONTEXT)?;</code></pre>

## Follow a remote edit

1. A browser opens a live query for draft reviews. Its node subscribes
   through the connection to the durable peer.
2. A second editor publishes a review. The durable node applies that
   change and sends the update to the subscriber.
3. The first browser's node updates its own results. The review leaves
   the draft list and the [observed UI](../reactivity/index.md) rerenders.

## After a disconnect

Local reads can still show data the node has. A local commit alone does
not prove another node received it. When the connection returns, check
the state on the other node before assuming a disconnected write arrived.
See [Conflict Resolution & Guarantees](../concurrency/guarantees.md)
for what depends on delivery. The [query synchronization example](../digest-tree/query-sync.md)
explores digest-based reconciliation on a separate Git revision.

[Try this with two separate stores](testing.md) or read about
[reopening a node](node-lifecycle.md).
