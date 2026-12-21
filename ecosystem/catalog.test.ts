import { expect, test } from "bun:test"
import * as catalog from "./catalog"

const entries = Object.values(catalog).flat()

test("every dependency opens exactly one entry", () => {
  const names = new Set(entries.map(item => item.name))
  expect(names.size).toBe(entries.length)
  for (const item of entries) {
    expect(new Set(item.uses).size).toBe(item.uses.length)
    for (const dep of item.uses) {
      expect(names.has(dep)).toBe(true)
      expect(dep).not.toBe(item.name)
    }
  }
})

test("the facade shows each of its direct dependencies", () => {
  expect(catalog.exportsOfFacade.map(entry => entry.name)).toEqual(catalog.facade.uses)
})

test("every source is pinned to the inspected revision", () => {
  for (const { source } of entries) {
    expect(source).toMatch(/^https:\/\/github\.com\/[^/]+\/[^/]+\/tree\/[a-f0-9]{40}(\/|$)/)
  }
})
