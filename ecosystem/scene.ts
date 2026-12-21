import { boxes, tracks } from "./placement"
import * as data from "./catalog"
import type { Entry } from "./catalog"

export interface Point { x: number, y: number }
export interface Box extends Point { w: number, h: number }
export type Filter = "all" | "ankurah" | "others"

interface Group {
  title: string
  purpose: string
  children: (Entry | Group)[]
}

// Containment is a reading order, independent of dependency direction.
function group(title: string, purpose: string, children: (Entry | Group)[]): Group {
  return { title, purpose, children }
}

const companions = group("Companion libraries", "Reuse models and UI components", [
  group("Ankurah Commons", "Share definitions across apps", data.companions.slice(0, 3)),
  group("Ankurah Chat", "Embed rooms and messages", data.companions.slice(3, 5)),
  group("Virtual Scroll", "Load long lists a page at a time", data.companions.slice(5)),
  group("UI libraries", "Bind forms and views to live data", data.interfaces),
])
const framework = group("Ankurah", "Start with the ankurah crate", [
  ...data.exportsOfFacade,
  ...data.support,
])
const adapters = group("Running a node", "Store data and connect peers", [
  group("Storage engines", "Choose where to keep data", data.stores),
  group("Connectors", "Link nodes locally or over WebSockets", data.connectors),
  ...data.authorization,
  group("Developer tools", "Inspect events and move data", data.tools),
])
const resources = group("Building apps", "Start from working code", [
  group("App templates", "Create a web or mobile app", data.templates),
  group("TypeScript", "Explore the native TS port", data.port),
  group("Apps & examples", "Trace a change from client to server", data.examples),
  group("Test crates", "Check sync and language bindings", data.tests),
])
const koinon = group("Koinon · Pylon SDK", "Connect to printers and scales", data.koinon)
const fwd = group("FWD Centaur", "Track tasks and comments", data.fwd)

export interface Card {
  title: string
  purpose: string
  entry?: Entry
  parent?: Card
  children: Card[]
  count: number
  box: Box
  head: number
}

export function ancestors(card?: Card): Card[] {
  return card ? [...ancestors(card.parent), card] : []
}

export function center(box: Box): Point {
  return { x: box.x + box.w / 2, y: box.y + box.h / 2 }
}

function place(item: Entry | Group, parent?: Card): Card {
  const entry = "name" in item ? item : item === framework ? data.facade : undefined
  const title = "label" in item ? item.label : item.title
  const [x, y, w, h, head] = boxes[entry?.name ?? title]
  const card: Card = { title, entry, purpose: item.purpose, parent, children: [], count: 1, box: { x, y, w, h }, head }
  if ("children" in item) {
    card.children = item.children.map(child => place(child, card))
    card.count = card.children.reduce((n, child) => n + child.count, 0)
  }
  return card
}

function flatten(card: Card): Card[] {
  return [card, ...card.children.flatMap(flatten)]
}

export function layout(filter: Filter, stretch = 1) {
  const roots: Group[] = []
  if (filter !== "others") roots.push(framework, companions, adapters, resources)
  if (filter !== "ankurah") roots.push(koinon, fwd)
  const cards: Card[] = []
  const routes = new Map<string, number[]>()
  let cursor = 0
  for (const root of roots) {
    const group = place(root)
    // Koinon and FWD have no direct links to one another. Pack them
    // together when the filter removes the framework between them.
    let dx = 0, dy = 0
    if (filter === "others") {
      const stack = stretch > 1
      dx = (stack ? 0 : cursor) - group.box.x
      dy = (stack ? cursor : 0) - group.box.y
      cursor += (stack ? group.box.h : group.box.w) + 95
    }
    for (const card of flatten(group)) {
      cards.push(card)
      card.box.x += dx
      card.box.y += dy
      if (!card.entry) continue
      for (const name of card.entry.uses) {
        const key = card.entry.name + ">" + name
        const path = tracks[key].map((value, i) => i % 2 ? (value + dy) * stretch : value + dx)
        routes.set(key, path)
      }
    }
  }
  // Give portrait screens more vertical separation without changing
  // which cards are neighbors. Routes use the same vertical scale.
  for (const card of cards) {
    card.box.y *= stretch
    card.box.h *= stretch
    card.head *= stretch
  }
  const x = Math.min(...cards.map(c => c.box.x))
  const y = Math.min(...cards.map(c => c.box.y))
  const w = Math.max(...cards.map(c => c.box.x + c.box.w)) - x
  const h = Math.max(...cards.map(c => c.box.y + c.box.h)) - y
  return { cards, routes, stretch, world: { x, y, w, h } }
}

export type Face = "dot" | "name" | "purpose" | "open" | "fields" | "summary"

export function face(card: Card, box: Box, previous?: Face): Face {
  const { w, h } = box
  if (card.children.length && w >= (card.parent ? 214 : 148) && card.head * h / card.box.h >= (previous === "open" ? 12 : 12.5)) return "open"
  if (w < 41 || h < 14.5) return "dot"
  if (!card.children.length && w >= 355 && h >= 225) return "summary"
  if (!card.children.length && w >= 178 && h >= 115) return "fields"
  if ((card.children.length && w >= 90 && h >= 100) || (w >= 150 && h >= 48) || (w >= 100 && h >= 82)) return "purpose"
  return "name"
}
