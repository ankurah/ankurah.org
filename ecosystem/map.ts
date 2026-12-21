import { Canvas } from "./canvas"
import { layout, type Filter } from "./scene"
import { facade, support, type Entry } from "./catalog"

function marker(item: Entry) {
  return support.includes(item) ? " <em>internal</em>" : ""
}

const entries = layout("all").cards.flatMap(card => card.entry ?? [])
const index = new Map(entries.map(entry => [entry.name, entry]))
const panel = document.querySelector("aside")!
const article = panel.querySelector("article")!
const back = document.querySelector<HTMLButtonElement>("#back")!
const filters = document.querySelectorAll<HTMLButtonElement>("[data-filter]")
const search = document.querySelector("input")!
const results = document.querySelector<HTMLElement>("#matches")!
const help = document.querySelector("dialog")!
const canvas = new Canvas(select)
let filter: Filter = "all"
let selected: Entry | undefined
let opener: HTMLElement | null = null

function link(item: Entry) {
  return `<a href="#${item.name}"><b>${item.name}${marker(item)}</b><span>${item.purpose}</span></a>`
}

function connections(title: string, related: Entry[]) {
  if (!related.length) return ""
  return `<section><h3>${title} · ${related.length}</h3>${related.map(link).join("")}</section>`
}

function applyFilter(next: Filter) {
  filter = next
  for (const button of filters) button.setAttribute("aria-pressed", String(button.dataset.filter === filter))
  canvas.reset(filter)
}

function showDetails() {
  const item = index.get(location.hash.slice(1))
  selected = item
  panel.hidden = !item
  canvas.highlight(item)
  if (!item) {
    if (opener?.isConnected) opener.focus({ preventScroll: true })
    return
  }
  const { name, purpose, source, summary, version, packages } = item
  const deps = item.uses.map(key => index.get(key)!)
  const users = entries.filter(other => other.uses.includes(name))
  const release = version
    ? `<a href="https://crates.io/crates/${name}/${version}">crates.io · ${version} ↗</a>`
    : ""
  const included = packages ? `<h3>Packages</h3><code>${packages.join(" · ")}</code>` : ""
  article.innerHTML = `
    <h2 id="title" tabindex="-1">${name}${marker(item)}</h2>
    <strong>${purpose}</strong>
    <p>${summary}</p>
    <div class="sources"><a href="${source}">GitHub source ↗</a>${release}</div>
    ${included}
    ${connections("Uses", deps)}
    ${connections("Used by", users)}
    ${deps.length || users.length ? "<p>Connections include optional dependencies. Versions vary across projects.</p>" : ""}`
  back.hidden = !history.state?.depth
  article.querySelector<HTMLElement>("#title")!.focus({ preventScroll: true })
  panel.scrollTop = 0

  // A dependency may be outside the active ownership filter.
  if (!canvas.contains(item)) applyFilter("all")
  requestAnimationFrame(() => {
    if (item === selected) canvas.focus(item, true)
  })
}

function select(item: Entry) {
  if (!selected) opener = document.activeElement as HTMLElement
  if (item !== selected) history.pushState({ depth: (history.state?.depth ?? 0) + 1 }, "", "#" + item.name)
  showDetails()
}

function closeDetails() {
  if (!selected) return
  history.replaceState(null, "", location.pathname + location.search)
  showDetails()
}

function follow(event: MouseEvent) {
  const anchor = (event.target as Element).closest("a")
  if (!anchor || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
  const item = index.get(anchor.hash.slice(1))
  if (!item) return
  event.preventDefault()
  results.hidden = true
  select(item)
}

function searchCatalog() {
  const query = search.value.trim().toLowerCase()
  results.hidden = !query
  if (!query) return
  const matches = canvas.find(query)
  const count = matches.length ? `${matches.length} result${matches.length === 1 ? "" : "s"}` : "No matches. Try a different term or filter."
  results.innerHTML = `<p role="status">${count}</p>` + matches.map(link).join("")
  results.scrollTop = 0
}

search.oninput = search.onfocus = searchCatalog
search.onkeydown = event => {
  if (event.key === "Enter") results.querySelector("a")?.click()
  if (event.key === "ArrowDown") {
    event.preventDefault()
    results.querySelector("a")?.focus()
  }
}
document.addEventListener("pointerdown", event => {
  if (!(event.target as Element).closest(".search")) results.hidden = true
})
document.addEventListener("focusin", event => {
  if (!(event.target as Element).closest(".search")) results.hidden = true
})
for (const button of filters) {
  button.onclick = () => {
    closeDetails()
    applyFilter(button.dataset.filter as Filter)
    searchCatalog()
  }
}
results.onclick = article.onclick = follow
back.onclick = () => history.back()
document.querySelector<HTMLButtonElement>("#close")!.onclick = closeDetails
document.querySelector<HTMLButtonElement>("#start")!.onclick = () => select(facade)
document.querySelector<HTMLButtonElement>("#help")!.onclick = () => help.showModal()
document.querySelector<HTMLButtonElement>("#focus")!.onclick = () => canvas.focus(selected!)
document.querySelector<HTMLButtonElement>("#out")!.onclick = () => canvas.camera.zoom(1 / 1.4)
document.querySelector<HTMLButtonElement>("#in")!.onclick = () => canvas.camera.zoom(1.4)

function whole() {
  closeDetails()
  search.value = ""
  results.hidden = true
  canvas.whole()
}

document.querySelector<HTMLButtonElement>("#whole")!.onclick = whole
window.addEventListener("keydown", event => {
  if (event.ctrlKey || event.metaKey || event.altKey || help.open) return
  if (event.key === "Escape") {
    event.preventDefault()
    if (!results.hidden) {
      results.hidden = true
      search.value = ""
      search.focus()
    } else if (selected) closeDetails()
    else whole()
    return
  }
  if (event.target === search) return
  if (event.key === "+" || event.key === "=") canvas.camera.zoom(1.4)
  if (event.key === "-") canvas.camera.zoom(1 / 1.4)
  if (!(event.target as Element).closest("#map")) return
  const movement: Record<string, [number, number]> = {
    ArrowUp: [0, 65], ArrowDown: [0, -65], ArrowLeft: [65, 0], ArrowRight: [-65, 0],
  }
  if (movement[event.key]) {
    event.preventDefault()
    canvas.camera.pan(...movement[event.key])
  }
})
window.addEventListener("popstate", showDetails)
showDetails()
