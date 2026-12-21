import { expect, test } from "bun:test"
import { layout, ancestors, type Point, type Box } from "./scene"
import { boxes, tracks } from "./placement"
import * as catalog from "./catalog"

const { cards } = layout("all")
const entries = cards.flatMap(card => card.entry ?? [])

test("ownership views partition all catalog entries", () => {
  const names = (filter: "all" | "ankurah" | "others") =>
    layout(filter).cards.flatMap(card => card.entry?.name ?? [])
  expect(names("all").sort()).toEqual([...names("ankurah"), ...names("others")].sort())
  expect(entries.length).toBe(new Set(entries).size)
  expect(new Set(entries)).toEqual(new Set(Object.values(catalog).flat()))
  expect(cards.length).toBe(Object.keys(boxes).length)
})

test("a single facade contains both public APIs and internal crates", () => {
  const root = cards.find(card => card.entry === catalog.facade)!
  expect(root.title).toBe("Ankurah")
  expect(root.children.map(c => c.entry)).toEqual([...catalog.exportsOfFacade, ...catalog.support])
})

function crosses(a: Point, b: Point, box: Box) {
  const epsilon = .2
  return Math.min(a.x, b.x) < box.x + box.w - epsilon &&
    Math.max(a.x, b.x) > box.x + epsilon &&
    Math.min(a.y, b.y) < box.y + box.h - epsilon &&
    Math.max(a.y, b.y) > box.y + epsilon
}

test("each dependency has one right-angled route clear of unrelated cards", () => {
  expect(Object.keys(tracks).length).toBe(entries.reduce((n, entry) => n + entry.uses.length, 0))
  for (const card of cards) {
    for (const name of card.entry?.uses ?? []) {
      const target = cards.find(other => other.entry?.name === name)!
      const path = tracks[card.entry!.name + ">" + name]
      const branch = [...ancestors(card), ...ancestors(target)]
      const obstacles = cards.filter(c => !branch.includes(c))
      for (let i = 2; i < path.length; i += 2) {
        const a = { x: path[i - 2], y: path[i - 1] }
        const b = { x: path[i], y: path[i + 1] }
        expect(Math.min(Math.abs(a.x - b.x), Math.abs(a.y - b.y))).toBeLessThan(.2)
        const hit = obstacles.find(other => crosses(a, b, other.box))
        if (hit) throw new Error(`${card.title} → ${name} crosses ${hit.title}`)
      }
    }
  }
})

test("every route starts and ends on its named card", () => {
  function onEdge(name: string, x: number, y: number) {
    const [left, top, width, height] = boxes[name]
    const distance = Math.min(x - left, left + width - x, y - top, top + height - y)
    if (Math.abs(distance) > .2) throw new Error(`Detached endpoint on ${name} at ${x}, ${y}`)
  }
  for (const [key, path] of Object.entries(tracks)) {
    const [from, to] = key.split(">")
    onEdge(from, path[0], path[1])
    onEdge(to, path.at(-2)!, path.at(-1)!)
  }
})

test("overview has at most four crossings, no unrelated joins or reversed trunks", () => {
  const visible = new Set(cards.filter(c => !c.parent?.parent).map(c => c.entry?.name))
  const crossings = new Set<string>()
  const segments = []
  for (const [key, path] of Object.entries(tracks)) {
    const ends = key.split(">")
    if (!ends.every(name => visible.has(name))) continue
    for (let i = 2; i < path.length; i += 2) {
      const vertical = path[i] === path[i - 2]
      const lane = vertical ? path[i] : path[i + 1]
      const a = vertical ? path[i - 1] : path[i - 2]
      const b = vertical ? path[i + 1] : path[i]
      const low = Math.min(a, b), high = Math.max(a, b)
      const forward = a < b
      for (const other of segments) {
        const shared = other.ends[0] === ends[0] || other.ends[1] === ends[1]
        if (other.vertical !== vertical) {
          const clearance = Math.min(other.lane - low, high - other.lane, lane - other.low, other.high - lane)
          if (clearance < 0) continue
          if (clearance === 0) {
            if (!shared) throw new Error(`Unrelated routes touch at ${key} and ${other.key}`)
            continue
          }
          // Each bundle crossing counts once, however many paths share it.
          crossings.add(vertical ? lane + "," + other.lane : other.lane + "," + lane)
          continue
        }
        if (low > other.high || high < other.low) continue
        if (other.lane === lane && forward !== other.forward && low < other.high && high > other.low) {
          throw new Error(`Reversed trunk for ${key} and ${other.key}`)
        }
        // Ten world units leave about four screen pixels at desktop overview.
        if (!shared && Math.abs(other.lane - lane) < 10) {
          throw new Error(`Crowded tracks for ${key} and ${other.key}`)
        }
      }
      segments.push({ vertical, lane, low, high, key, ends, forward })
    }
  }
  expect(crossings.size).toBeLessThanOrEqual(4)
})
