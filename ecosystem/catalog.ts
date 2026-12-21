// Public default branches captured on 2026-12-20. Pin each link to the
// manifest we inspected so the sketch and its evidence age together.
const framework = "ankurah/ankurah"
const revisions = {
  [framework]: "70431349ee82ce93cd0a4040a6419381a33424ce",
  "ankurah/commons": "e8f86e6fda39e10e4b52ac07f2a4e99a7a66f204",
  "ankurah/ankurah-chat": "4ab7713be04b390c54e789a597527898aaecd90b",
  "ankurah/virtual-scroll": "252cf0d9cdbc7f67f07099ab2b65c431e754354d",
  "ankurah/x-ray": "88d6f3cc55fa3453dd22d19b95b3adf6e87ae885",
  "ankurah/react-hooks": "24a6e90f30b3ba3c927432ab47daaa536c2bd728",
  "ankurah/react-forms": "e32ebbb210312568ce4ea7a969a6f53ac65b4e07",
  "ankurah/leptos-forms": "1e1b6bac57a234d56566e9bfbc30c796d41ea52d",
  "ankurah/ankurah-ts": "501245aaee7570d3294a6b48d6a3d65f26e29a23",
  "ankurah/community": "94bf36c3811e7c6520f85f0420eba8702142e795",
  "ankurah/react-template": "ba0d275d297a936e8de1fd2153e5c7b570562ab3",
  "ankurah/react-native-template": "f3c43b5f40801c95f7448ed5f21cf595858155fb",
  "ankurah/leptos-template": "22103946d6fea0e83c1dbf9ad77d070885ae23be",
  "ankurah/leptos-sled-template": "1cc77bb01b691ef10db81ed37063d2a9d9d1808c",
  "koinongroup/koinon-commons": "2ec6b430426c786cf67ea065ffea4206d007a7ab",
  "koinongroup/pylon-sdk": "6be40cff79e8eb689d5ec20e5e3f0e6ba718a1b7",
  "koinongroup/pylon-registry-template": "71d0a6fa6d62075d11773d624dac3cf41324bdc4",
  "synestheticsystems/fwdcentaur": "14316225363335d52661484b12266acb4ddd9510",
}

type Repository = keyof typeof revisions
export interface Entry {
  name: string
  label: string
  purpose: string
  summary: string
  source: string
  version?: string
  // Direct dependencies inside the survey. Includes optional and target-specific
  // edges. For an application/template, combine its package manifests.
  uses: string[]
  packages?: string[]
}

function source(repo: Repository, path = "") {
  return `https://github.com/${repo}/tree/${revisions[repo]}${path && "/" + path}`
}

function library(name: string, label: string, purpose: string, summary: string, path: string, uses: string[] = []): Entry {
  return { name, label, purpose, summary, source: source(framework, path), version: "0.10.0", uses }
}

export const facade = library("ankurah", "ankurah", "Start a Rust app",
  "Add ankurah to your app for component types, transactions and live queries. Its default features also support streaming graphs without a node. For a database node, choose a storage engine and add a connector if it needs peers.",
  "ankurah", ["ankurah-core", "ankurah-derive", "ankurah-stream", "ankql", "ankurah-signals", "ankurah-proto", "ankurah-core-types"])

export const exportsOfFacade = [
  library("ankurah-core", "ankurah-core", "Run nodes", "Runs the transactions and live queries you call through ankurah. When local or remote events change a result, the node updates the subscribers.",
    "core", ["ankql", "ankurah-core-types", "ankurah-derive", "ankurah-digest-tree", "ankurah-proto", "ankurah-signals", "ankurah-stream"]),
  library("ankurah-derive", "ankurah-derive", "Generate APIs", "Derive a component from a Rust struct to generate typed views and edits. The facade also exposes these macros for building queries.",
    "derive", ["ankql", "ankurah-core-types", "ankurah-evpack", "ankurah-proto"]),
  library("ankurah-stream", "ankurah-stream", "Stream graphs", "Read and write signed graphs of components without starting a database node. Select the facade’s stream feature for a streaming-only application.",
    "stream", ["ankurah-core-types", "ankurah-signals"]),
  library("ankql", "ankql", "Parse queries", "Parses selections such as a filter on a message’s author, an ordering and a limit. Applications usually pass query text through the facade.",
    "ankql", ["ankurah-core-types"]),
  library("ankurah-signals", "ankurah-signals", "Track changes", "Tracks values that a computation reads. UI bindings use these signals to update a view when those values change.", "signals"),
  library("ankurah-proto", "ankurah-proto", "Exchange events", "Defines messages that peers exchange. Connectors use the same request, response and update types across different transports.",
    "proto", ["ankql", "ankurah-core-types"]),
  library("ankurah-core-types", "ankurah-core-types", "Share IDs", "Supplies the entity, component and property IDs and value types used by the query parser, protocol and streaming APIs.", "core-types"),
]

export const support = [
  library("ankurah-digest-tree", "Digest tree", "Compare sets", "Keeps a digest for each subtree of an ordered set so peers can skip matching ranges when comparing sets.",
    "digest-tree", ["ankurah-core-types"]),
  library("ankurah-evpack", "evpack", "Read event files", "Reads and writes events as text in .evpack files. The derive macros can read bundled component definitions from them.",
    "evpack", ["ankurah-core-types"]),
]

const common = ["ankql", "ankurah-core", "ankurah-core-types", "ankurah-proto"]
const storage = [...common, "ankurah-storage-common"]
export const stores = [
  library("ankurah-storage-sqlite", "SQLite", "Store locally", "Back a node with an embedded SQL database. Use a local SQLite file to keep data between runs.", "storage/sqlite", storage),
  library("ankurah-storage-postgres", "PostgreSQL", "Store on a server", "Point a durable node at a PostgreSQL database. The node runs queries and serves updates to clients.", "storage/postgres", storage),
  library("ankurah-storage-sled", "Sled", "Embed a key-value store", "Keep a node’s data in a local key-value store inside your Rust process.", "storage/sled",
    ["ankql", "ankurah-core", "ankurah-proto", "ankurah-storage-common"]),
  library("ankurah-storage-indexeddb-wasm", "IndexedDB", "Persist in a browser", "Keep a WebAssembly node’s data across page reloads using the browser’s IndexedDB.", "storage/indexeddb-wasm", [...storage, "ankurah-derive"]),
  library("ankurah-storage-common", "Storage common", "Plan queries", "Shares query planning, filtering and sorting across the storage engines. Choose a concrete engine when setting up an app.", "storage/common", common),
]

const peer = ["ankurah-core", "ankurah-proto"]
export const connectors = [
  library("ankurah-websocket-server", "WebSocket server", "Accept peers", "Listen for WebSocket connections from native and browser clients and deliver their messages to a node.", "connectors/websocket-server", peer),
  library("ankurah-websocket-client", "Native client", "Connect Rust apps", "Connect a Rust process to another node’s WebSocket server. Use the browser client for WebAssembly in a web page.", "connectors/websocket-client", [...peer, "ankurah-signals"]),
  library("ankurah-websocket-client-wasm", "Browser client", "Connect web apps", "Connect a WebAssembly node through the browser’s WebSocket API. Combine it with IndexedDB to keep local data across reloads.", "connectors/websocket-client-wasm", [...peer, "ankurah", "ankurah-derive"]),
  library("ankurah-connector-local-process", "Local connector", "Test without sockets", "Link two nodes in the same process with channels. This lets tests exercise synchronization without opening sockets.", "connectors/local-process", peer),
]

export const authorization = [
  library("ankurah-jwt-auth", "JWT policies", "Limit access", "Use claims from JSON Web Tokens to evaluate which records a caller may read or change.", "extensions/jwt-auth", [...common, "ankurah"]),
]

export const companions: Entry[] = [
  {
    name: "ankurah-commons", label: "Ankurah Commons", purpose: "Reuse definitions", source: source("ankurah/commons"),
    summary: "Shares component definitions and property IDs across applications. For example, two programs can agree on what a Principal is. Use its pinned Ankurah revision. The definitions in this snapshot are incompatible with 0.10.0.",
    uses: ["ankurah", "ankurah-commons-derive", "ankurah-commons-envelope"],
  },
  {
    name: "ankurah-commons-envelope", label: "Envelopes", purpose: "Forward components", source: source("ankurah/commons", "envelope"),
    summary: "Carries components and signatures for one entity. A recipient can read known components and forward unfamiliar ones intact.",
    uses: ["ankurah-core", "ankurah-core-types"],
  },
  {
    name: "ankurah-commons-derive", label: "Envelope derive", purpose: "Generate codecs", source: source("ankurah/commons", "derive"),
    summary: "Derive EnvelopeComponent on a model so it can be written to and read from a Commons envelope.", uses: [],
  },
  {
    name: "ankurah-chat-leptos", label: "Leptos chat", purpose: "Embed a room", source: source("ankurah/ankurah-chat", "leptos"),
    summary: "Adds a room log, composer, room selector and direct messages to a Leptos app. The host supplies the node. Virtual Scroll pages through history.",
    uses: ["ankurah", "ankurah-chat-model", "ankurah-signals", "ankurah-virtual-scroll"],
  },
  {
    name: "ankurah-chat-model", label: "Chat model", purpose: "Share messages", source: source("ankurah/ankurah-chat", "model"),
    summary: "Defines shared chat records and scans text for mentions and URLs. The model can run on both the client and server.", uses: ["ankurah"],
  },
  {
    name: "ankurah-virtual-scroll", label: "Scroll manager", purpose: "Page through results", source: source("ankurah/virtual-scroll", "crates/virtual-scroll"), version: "0.9.0",
    summary: "Keeps a window of results around the visible part of a list and fetches pages as the reader scrolls.",
    uses: ["ankurah", "ankql", "ankurah-proto", "ankurah-signals", "ankurah-virtual-scroll-derive"],
  },
  {
    name: "ankurah-virtual-scroll-derive", label: "Scroll derive", purpose: "Generate a manager", source: source("ankurah/virtual-scroll", "crates/virtual-scroll-derive"), version: "0.9.0",
    summary: "Generates scroll managers tailored to a component, with optional bindings for WebAssembly and UniFFI.", uses: [],
  },
]

export const tools: Entry[] = [
  {
    name: "ankurah-xray", label: "X-ray", purpose: "Inspect live data", source: source("ankurah/x-ray"),
    summary: "Inspect an entity’s event graph, watch live queries and check node state while using a running Leptos app.", uses: ["ankurah", "ankurah-signals"],
  },
  {
    name: "ankurah-evpack-cli", label: "evpack command", purpose: "Create event files", source: source(framework, "evpack-cli"),
    summary: "Produces text files containing Ankurah events, including definitions that other crates can bundle at compile time.",
    uses: ["ankurah-core", "ankurah-evpack"],
  },
  {
    name: "ankurah-cli", label: "ak command", purpose: "Move 0.9 data", version: "0.9.3", source: "https://github.com/ankurah/ankurah/tree/6bad43500d257ffd37379eb4299b34b816062c1c/cli",
    summary: "Dumps and loads PostgreSQL, SQLite and Sled stores within the 0.9 series. This release cannot upgrade a 0.9 store to 0.10.",
    uses: [...peer, "ankurah-storage-postgres", "ankurah-storage-sled", "ankurah-storage-sqlite"],
  },
]

export const interfaces: Entry[] = [
  {
    name: "ankurah-leptos-forms", label: "Leptos Forms", purpose: "Save edits together", source: source("ankurah/leptos-forms"),
    summary: "Keeps untouched fields live during an edit and saves the changed fields in one transaction.", uses: ["ankurah", "ankurah-signals"],
  },
  {
    name: "@ankurah/react-forms", label: "React Forms", purpose: "Stage field edits", source: source("ankurah/react-forms"),
    summary: "Stages form edits over live entities using the Ankurah context supplied by a React app.", uses: [],
  },
  {
    name: "@ankurah/react-hooks", label: "React Hooks", purpose: "Observe signals", source: source("ankurah/react-hooks"),
    summary: "Subscribes React components to signals from WebAssembly or React Native bindings.", uses: [],
  },
  {
    name: "ankurah-react-signals", label: "React signals", purpose: "Read 0.5 state", version: "0.5.2", source: "https://github.com/ankurah/ankurah/tree/47c2a956fca9790e58191d8252afa8f9d668386c/react-signals",
    summary: "An earlier Rust bridge for observing state in React. The 0.10 facade exposes React support through its react feature.", uses: ["ankurah-derive"],
  },
]

const server = ["ankurah", "ankurah-storage-postgres", "ankurah-storage-sled", "ankurah-websocket-server"]
const browser = ["ankurah-signals", "ankurah-storage-indexeddb-wasm", "ankurah-websocket-client-wasm"]
export const templates: Entry[] = [
  {
    name: "react-template", label: "React", purpose: "Build a web chat", source: source("ankurah/react-template"),
    summary: "Web chat starter with a React client, Rust models and WebAssembly bindings.", uses: [...server, ...browser, "@ankurah/react-hooks", "ankurah-virtual-scroll"],
  },
  {
    name: "react-native-template", label: "React Native", purpose: "Build a mobile app", source: source("ankurah/react-native-template"),
    summary: "Mobile starter that exposes Rust models through UniFFI bindings.", uses: [...server, "ankurah-websocket-client", "@ankurah/react-hooks", "ankurah-virtual-scroll"],
  },
  {
    name: "leptos-template", label: "Leptos", purpose: "Scroll chat history", source: source("ankurah/leptos-template"),
    summary: "Real-time chat starter with client-side rendering and virtual scrolling.", uses: [...server, ...browser, "ankurah-virtual-scroll"],
  },
  {
    name: "leptos-sled-template", label: "Leptos with Sled", purpose: "Run a 0.8 starter", source: source("ankurah/leptos-sled-template"),
    summary: "Earlier Leptos starter with Sled on the server and IndexedDB in the browser. Targets Ankurah 0.8.1.",
    uses: ["ankurah", "ankurah-storage-sled", "ankurah-websocket-server", ...browser],
  },
]

export const port: Entry[] = [
  {
    name: "ankurah-ts", label: "TypeScript port", purpose: "Use a TS runtime", source: source("ankurah/ankurah-ts", "packages"),
    summary: "Explore a separate TypeScript implementation with its own query engine, signals, connectors, storage packages and React integration.",
    packages: ["ankurah", "ankql", "base", "connector-local", "connector-websocket", "connector-websocket-server", "core", "eslint-plugin", "proto", "react", "signals", "storage-better-sqlite3", "storage-common", "storage-expo-sqlite", "storage-indexeddb", "storage-memory", "storage-postgres", "storage-sqlite"].map(name => "@ankurah/" + name),
    uses: [],
  },
  {
    name: "ankurah-transpile", label: "Transpiler", purpose: "Translate Rust", source: source("ankurah/ankurah-ts", "transpile"),
    summary: "Translates Rust source into TypeScript for the port. The runtime packages live alongside this development tool.", uses: [],
  },
]

export const examples: Entry[] = [
  {
    name: "community", label: "Community", purpose: "See chat in use", source: source("ankurah/community"),
    summary: "Ankurah’s own chat application combines the shared chat model with Leptos components and a Rust server.",
    packages: ["community-model", "community-server", "leptos-app"],
    uses: [...server, ...browser, "ankurah-chat-model", "ankurah-chat-leptos", "ankurah-jwt-auth"],
  },
  {
    name: "examples", label: "Example apps", purpose: "Connect a client", source: source(framework, "examples"),
    summary: "See how a Rust model, WebSocket server and browser client fit together.",
    packages: ["example-model", "ankurah-example-server", "example-wasm-bindings", "leptos-example"],
    uses: ["ankurah", ...browser, "ankurah-storage-sled", "ankurah-websocket-server"],
  },
  {
    name: "docs/example", label: "Docs examples", purpose: "Follow the guide", source: source(framework, "docs/example"),
    summary: "Follow model, server and WebAssembly bindings in the examples that accompany the documentation.",
    packages: ["ankurah-doc-example-model", "ankurah-doc-example-server", "ankurah-doc-example-wasm-bindings"],
    uses: [...server, ...browser, "ankurah-websocket-client"],
  },
]

export const tests: Entry[] = [
  {
    name: "ankurah-tests", label: "Integration tests", purpose: "Check peer sync", source: source(framework, "tests"),
    summary: "Exercises queries, storage and synchronization across nodes.",
    uses: [...server, "ankql", "ankurah-connector-local-process", "ankurah-core-types", "ankurah-storage-common", "ankurah-websocket-client"],
  },
  {
    name: "ankurah-derive-tests", label: "Feature tests", purpose: "Check derives", source: source(framework, "tests/derive-features"),
    summary: "Checks generated Rust APIs with different combinations of features.", uses: ["ankurah"],
  },
  {
    name: "ankurah-tests-uniffi", label: "UniFFI tests", purpose: "Test bindings", source: source(framework, "tests-uniffi"),
    summary: "Checks bindings for foreign languages through the facade’s uniffi feature.", uses: ["ankurah"],
  },
  {
    name: "ankurah-tests-wasm-bindings", label: "Wasm tests", purpose: "Test the browser", source: source(framework, "tests-wasm/bindings"),
    summary: "Exposes test models and browser storage to WebAssembly tests.", uses: ["ankurah", "ankurah-signals", "ankurah-storage-indexeddb-wasm"],
  },
]

const foundation = ["ankurah", "ankurah-commons"]
const devices = [...foundation, "koinon-commons"]
export const koinon: Entry[] = [
  {
    name: "koinon-commons", label: "Koinon Commons", purpose: "Define devices", source: source("koinongroup/koinon-commons"),
    summary: "Combines identities and grants from Ankurah Commons with shared records for stations, printers, scales and pairing.", uses: foundation,
  },
  {
    name: "koinon-pylon-model", label: "Pylon model", purpose: "Track access", source: source("koinongroup/pylon-sdk", "pylon/model"),
    summary: "Defines records for devices, registrations and access in a Pylon registry.", uses: devices,
  },
  {
    name: "koinon-pylon-protocol", label: "Pylon protocol", purpose: "Define requests", source: source("koinongroup/pylon-sdk", "pylon/protocol"),
    summary: "Defines messages for device discovery, registration and signed jobs. Both sender and server use these types to exchange requests.", uses: [...devices, "koinon-pylon-model"],
  },
  {
    name: "koinon-pylon-sender", label: "Pylon sender", purpose: "Print or weigh", source: source("koinongroup/pylon-sdk", "pylon/sender"),
    summary: "Pairs with a station, sends signed print jobs and reads scales directly.", uses: [...devices, "ankurah-storage-sled", "koinon-pylon-protocol"],
  },
  {
    name: "koinon-pylon-server", label: "Pylon server", purpose: "Run a registry", source: source("koinongroup/pylon-sdk", "pylon/server"),
    summary: "Runs the registry with an authenticated API and SQLite or PostgreSQL storage.",
    uses: [...devices, "ankurah-jwt-auth", "ankurah-storage-postgres", "ankurah-storage-sqlite", "ankurah-websocket-server", "koinon-pylon-model", "koinon-pylon-protocol"],
  },
  {
    name: "pylon-registry-template", label: "Registry starter", purpose: "Add a REST API", source: source("koinongroup/pylon-registry-template"),
    summary: "Rust starter for hosting a Pylon registry and exposing a scoped REST gateway.", uses: ["koinon-pylon-server"],
  },
]

const native = [...foundation, "ankurah-storage-sqlite", "ankurah-websocket-client"]
export const fwd: Entry[] = [
  {
    name: "fwd-core", label: "fwd-core", purpose: "Route work", source: source("synestheticsystems/fwdcentaur", "crates/fwd-core"),
    summary: "Defines shared task models, dependency rules, inbox routing and links between comments and source code.", uses: native,
  },
  {
    name: "fwd", label: "fwd", purpose: "Run the CLI", source: source("synestheticsystems/fwdcentaur", "crates/fwd"),
    summary: "Hosts a shared task graph for people and coding agents. The CLI connects to the local daemon as an ephemeral node.",
    uses: [...native, "ankurah-websocket-server", "fwd-core"],
  },
  {
    name: "fwd-web", label: "fwd-web", purpose: "View tasks", source: source("synestheticsystems/fwdcentaur", "crates/fwd-web"),
    summary: "Runs a Leptos client as a browser node to follow tasks, decisions and inboxes.", uses: ["ankurah", ...browser, "fwd-core"],
  },
  {
    name: "fwd-host", label: "fwd-host", purpose: "Use VS Code", source: source("synestheticsystems/fwdcentaur", "crates/fwd-host"),
    summary: "Runs the shared task model in a Node.js extension host through WebAssembly. Its manifest also expects a local checkout for Node.js SQLite storage.",
    uses: ["ankurah", "ankurah-websocket-client-wasm", "fwd-core"],
  },
  {
    name: "fwd-store-convert", label: "Store converter", purpose: "Migrate data", source: source("synestheticsystems/fwdcentaur", "crates/fwd-store-convert"),
    summary: "Converts FWD stores between specific Ankurah revisions.", uses: ["ankurah", "ankurah-storage-sqlite"],
  },
  {
    name: "fwd-store-merge", label: "Store merger", purpose: "Join projects", source: source("synestheticsystems/fwdcentaur", "crates/fwd-store-merge"),
    summary: "Combines separate project stores into the single store used by the daemon.", uses: ["ankurah", "ankurah-storage-sqlite", "fwd-core"],
  },
]
