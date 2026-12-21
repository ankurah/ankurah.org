import { Camera } from "./camera"
import { ancestors, face, layout, type Box, type Card, type Face, type Filter } from "./scene"
import { support, type Entry } from "./catalog"

function visible(box: Box, screen: Box) {
  const w = Math.min(box.x + box.w, screen.w) - Math.max(box.x, 0)
  const h = Math.min(box.y + box.h, screen.h) - Math.max(box.y, 0)
  return Math.max(0, w) * Math.max(0, h)
}

const short: Record<string, string> = {
  "ankurah-storage-sqlite": "SQLite", "ankurah-storage-sled": "Sled", "ankurah-storage-postgres": "Postgres",
  "ankurah-storage-common": "Shared", "ankurah-storage-indexeddb-wasm": "IDB",
  "ankurah-websocket-client": "Native", "ankurah-websocket-client-wasm": "Web",
  "ankurah-websocket-server": "Server", "ankurah-connector-local-process": "Local",
  "ankurah-commons": "Models", "ankurah-commons-derive": "Derive", "ankurah-commons-envelope": "Envelopes",
  "ankurah-evpack-cli": "evpack", "ankurah-cli": "ak", "ankurah-xray": "X-ray",
  "ankurah-chat-model": "Model", "ankurah-chat-leptos": "Leptos",
  "ankurah-virtual-scroll": "Scroll", "ankurah-virtual-scroll-derive": "Derive",
  "ankurah-leptos-forms": "Leptos", "@ankurah/react-forms": "Forms", "@ankurah/react-hooks": "Hooks",
  "ankurah-react-signals": "Signals", "ankurah-transpile": "Port", "ankurah-ts": "TS",
  "leptos-template": "Leptos", "leptos-sled-template": "Sled", "react-native-template": "Native", "react-template": "React",
  "community": "Chat", "examples": "Apps", "docs/example": "Docs", "ankurah-tests": "Sync",
  "ankurah-derive-tests": "Derive", "ankurah-tests-uniffi": "UniFFI", "ankurah-tests-wasm-bindings": "Wasm",
  "ankurah-core": "core", "ankurah-core-types": "types", "ankurah-proto": "proto",
  "ankurah-derive": "derive", "ankurah-evpack": "evpack", "ankurah-digest-tree": "digest",
  "ankurah-signals": "signals", "ankurah-stream": "stream", "ankurah-jwt-auth": "JWT",
  "koinon-commons": "Types", "koinon-pylon-model": "Model", "koinon-pylon-protocol": "Proto",
  "koinon-pylon-server": "Server", "koinon-pylon-sender": "Sender", "pylon-registry-template": "Starter",
  "fwd-core": "Core", "fwd-host": "Host", "fwd-web": "Web", "fwd-store-convert": "Port", "fwd-store-merge": "Merge",
}

function content(card: Card, mode: Face) {
  const { entry, title, purpose } = card
  if (mode === "dot") return ""
  const role = `<span>${purpose}</span>`
  if (card.children.length) {
    const name = mode === "name" && title === "TypeScript" ? "<b>TS port</b>" : `<b>${title}</b>`
    if (mode === "open") return `<div>${name}${role}</div><small>${card.count} inside</small>`
    if (title === "Ankurah" && mode === "name") return name + "<span>Start here</span>"
    return name + (mode === "name" ? "" : role)
  }
  if (!entry) return ""
  const marker = support.includes(entry) ? " <em>internal</em>" : ""
  const name = `<b>${title}${marker}</b>`
  if (mode === "name") return `<b class="brief">${short[entry.name] ?? title}</b><b class="long">${title}${marker}</b>`
  if (mode === "purpose") return name + role
  const id = title === entry.name ? "" : `<code>${entry.name}</code>`
  return `${name}${id}${mode === "summary" ? `<p>${entry.summary}</p>` : role}`
}

// A white underlay separates crossings. Draw it for the whole bundle
// before the blue strokes, so a branch never cuts its own trunk.
function wires(paths: number[][]) {
  const origins = new Set<string>()
  const shared = new Set<string>()
  for (const path of paths) {
    const origin = path[0] + "," + path[1]
    if (origins.has(origin)) shared.add(origin)
    origins.add(origin)
  }
  const bundles = new Map<string, { under: string, over: string }>()
  for (const path of paths) {
    const origin = path[0] + "," + path[1]
    const key = shared.has(origin) ? "from" + origin : "to" + path.slice(-2).join(",")
    const bundle = bundles.get(key) ?? { under: "", over: "" }
    const points = path.join(" ")
    bundle.under += `<polyline points="${points}"/>`
    bundle.over += `<path d="M${points}" marker-start="url(#source)" marker-end="url(#arrow)"/>`
    bundles.set(key, bundle)
  }
  return Array.from(bundles.values(), b => b.under + b.over).join("")
}

interface Rendered {
  button: HTMLButtonElement
  face?: Face
}

export class Canvas {
  private area = document.querySelector<HTMLElement>("#map")!
  private cards = document.querySelector<HTMLElement>("#cards")!
  private arrows = document.querySelector<SVGGElement>("#wires g")!
  private crumbs = document.querySelector<HTMLElement>("#crumbs")!
  private status = document.querySelector<HTMLElement>("#status")!
  private scene = layout("all")
  private filter: Filter = "all"
  private elements = new Map<Card, Rendered>()
  private positions = new Map<Card, Box>()
  private place?: Card
  private selected?: Entry
  private hover?: Entry
  private pendingClick = 0
  camera = new Camera(this.area, () => this.draw())

  constructor(select: (item: Entry) => void) {
    this.select = select
    this.reset("all")
    new ResizeObserver(() => this.resize()).observe(this.area)
  }

  private stretch() {
    // The detail sheet halves the space available below the phone toolbar.
    if (window.innerWidth >= 780) return 1
    if (this.filter === "others") return 1.05
    if (this.selected) return window.innerHeight < 740 ? 1.04 : 1.28
    return 1.85
  }

  private resize() {
    const { clientWidth: w, clientHeight: h } = this.area
    if (!w || !h || (this.camera.bounds.w === w && this.camera.bounds.h === h)) return
    const target = this.place?.title
    if (this.scene.stretch !== this.stretch()) this.reset(this.filter)
    this.camera.resize(this.scene.world)
    this.camera.fit(this.scene.cards.find(card => card.title === target)?.box ?? this.scene.world, false)
  }

  private select: (item: Entry) => void

  reset(filter: Filter) {
    this.filter = filter
    clearTimeout(this.pendingClick)
    this.scene = layout(filter, this.stretch())
    this.elements.clear()
    this.cards.replaceChildren()
    this.hover = undefined
    this.place = undefined
    this.crumbs.replaceChildren()
    for (const card of this.scene.cards) {
      const button = document.createElement("button")
      const { entry, title } = card
      button.className = card.children.length ? "group" : "leaf"
      if (entry?.name === "ankurah") button.classList.add("facade")
      button.setAttribute("aria-label", title + ", " + card.purpose)
      button.title = entry?.name ?? "Focus " + title
      button.onclick = event => {
        clearTimeout(this.pendingClick)
        if (!entry || event.detail > 1) this.camera.fit(card.box)
        else if (!event.detail || event.pointerType === "touch") this.select(entry)
        else this.pendingClick = window.setTimeout(() => this.select(entry), 230)
      }
      button.onkeydown = event => {
        if (event.key.toLowerCase() === "f") this.camera.fit(card.box)
      }
      button.onpointerenter = event => {
        if (event.pointerType !== "mouse" || event.buttons) return
        this.hover = entry
        this.connections()
      }
      button.onpointerleave = () => {
        this.hover = undefined
        this.connections()
      }
      this.elements.set(card, { button })
      this.cards.append(button)
    }
    this.camera.resize(this.scene.world)
    this.camera.fit(this.scene.world, false)
  }

  whole() {
    this.resize()
    this.camera.fit(this.scene.world)
  }

  highlight(entry?: Entry) {
    this.selected = entry
    this.draw()
  }

  focus(entry: Entry, parent = false) {
    this.resize()
    const card = this.scene.cards.find(c => c.entry === entry)
    if (!card) return
    const target = parent && card.parent ? card.parent : card
    this.camera.fit(target.box)
  }

  contains(entry: Entry) {
    return this.scene.cards.some(card => card.entry === entry)
  }

  find(query: string) {
    const hits = []
    for (const card of this.scene.cards) {
      const item = card.entry
      if (!item) continue
      const names = [item.name, item.name.replaceAll("-", " "), item.label.toLowerCase()]
      const fields = [item.purpose, ...item.packages ?? [], ...ancestors(card).map(c => c.title)]
      let rank = 0
      if (names.includes(query)) rank = 4
      else if (names.some(name => name.includes(query))) rank = 3
      else if (fields.some(text => text.toLowerCase().includes(query))) rank = 2
      else if (item.summary.toLowerCase().includes(query)) rank = 1
      if (rank) hits.push({ item, rank })
    }
    return hits.sort((a, b) => b.rank - a.rank).map(hit => hit.item)
  }

  private draw() {
    const { bounds, scale } = this.camera
    const { x, y } = this.camera.project(this.scene.world)
    this.area.style.backgroundPosition = x + "px " + y + "px"
    const spacing = Math.min(80, Math.max(20, scale * 58)) + "px"
    this.area.style.backgroundSize = spacing + " " + spacing
    this.positions.clear()
    // A wide group can fill the width of a phone while a second group
    // still fits below it. Never treat a whole-scene view as a drill-down.
    const world = this.camera.project(this.scene.world)
    const overview = world.w < bounds.w * .94 && world.h < bounds.h * .94
    let place: Card | undefined
    for (const [card, display] of this.elements) {
      const { button } = display
      if (card.parent && (!this.positions.has(card.parent) || this.elements.get(card.parent)?.face !== "open")) {
        button.hidden = true
        continue
      }
      const box = this.camera.project(card.box)
      const mode = face(card, box, display.face)
      const area = visible(box, bounds)
      // On a narrow viewport a fitted landscape frame leaves space above
      // and below. Measure coverage relative to its best possible fit.
      const fit = Math.min(bounds.w / box.w, bounds.h / box.h)
      if (!overview && area >= .8 * box.w * box.h * fit * fit) place = card
      if (area && (mode === "open" || card.entry)) this.positions.set(card, box)
      button.hidden = !area
      if (!area) continue
      if (mode !== display.face) {
        display.face = mode
        button.dataset.face = mode
        button.innerHTML = content(card, mode)
      }
      button.classList.toggle("selected", !!this.selected && this.selected === card.entry)
      button.tabIndex = mode === "dot" || area < 500 ? -1 : 0
      button.style.transform = `translate(${box.x}px,${box.y}px)`
      button.style.width = box.w + "px"
      button.style.height = box.h + "px"
      if (mode === "open") {
        button.style.setProperty("--head", card.head * scale + "px")
        const dots = Math.min(56, Math.max(14, box.w / 18)) + "px"
        button.style.setProperty("--spacing", dots)
      }
    }
    this.location(place)
    this.connections()
  }

  private location(place?: Card) {
    if (place === this.place && this.crumbs.childElementCount) return
    this.place = place
    this.crumbs.replaceChildren()
    const path = ancestors(place)
    for (const crumb of [undefined, ...path]) {
      const button = document.createElement("button")
      button.textContent = crumb?.title ?? "Ecosystem"
      button.onclick = () => this.camera.fit(crumb?.box ?? this.scene.world)
      this.crumbs.append(button)
    }
    this.crumbs.scrollLeft = this.crumbs.scrollWidth
    for (const [card, { button }] of this.elements) {
      button.classList.toggle("distant", !!place && !path.includes(card) && !ancestors(card).includes(place))
    }
  }

  private connections() {
    const chosen = this.selected ?? this.hover
    const paths: number[][] = []
    const highlighted: number[][] = []
    const visibleEntries = new Map<string, Card>()
    for (const card of this.positions.keys()) {
      if (card.entry) visibleEntries.set(card.entry.name, card)
    }
    let outgoing = 0
    // Draw the facade's own short links last, keeping their source dots
    // visible on the rim where longer routes enter the frame.
    for (const source of Array.from(visibleEntries.values()).reverse()) {
      for (const name of source.entry!.uses) {
        const target = visibleEntries.get(name)
        if (!target) continue
        const path = this.scene.routes.get(source.entry!.name + ">" + name)!
        if (source.entry === chosen) outgoing++
        if (source.entry === chosen || target.entry === chosen) highlighted.push(path)
        else paths.push(path)
      }
    }
    const { x, y } = this.camera.project({ x: 0, y: 0, w: 0, h: 0 })
    this.arrows.setAttribute("transform", `translate(${x} ${y}) scale(${this.camera.scale})`)
    document.querySelector("#arrow")!.setAttribute("markerWidth", String(7 / this.camera.scale))
    document.querySelector("#arrow")!.setAttribute("markerHeight", String(6 / this.camera.scale))
    document.querySelector("#source")!.setAttribute("markerWidth", String(4 / this.camera.scale))
    document.querySelector("#source")!.setAttribute("markerHeight", String(4 / this.camera.scale))
    this.arrows.innerHTML = `<g opacity="${chosen ? .18 : .85}">${wires(paths)}</g>${wires(highlighted)}`
    const message = chosen
      ? `${chosen.label} · ${outgoing} of ${chosen.uses.length} dependencies visible`
      : this.scene.cards.filter(c => c.entry).length + " crates and projects"
    if (this.status.textContent !== message) this.status.textContent = message
  }
}
