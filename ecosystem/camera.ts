import { center, type Box, type Point } from "./scene"

interface View extends Point { k: number }

function midpoint(a: Point, b: Point) {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
}

function distance(a: Point, b: Point) {
  return Math.max(1, Math.hypot(a.x - b.x, a.y - b.y))
}

// Transform geometry only. The renderer paints text, line widths and arrowheads
// directly in viewport pixels, whatever the nesting depth.
export class Camera {
  private view: View = { x: 0, y: 0, k: 1 }
  private frame = 0
  private low = 0
  private high = 0
  private viewport: Box = { x: 0, y: 0, w: 0, h: 0 }

  constructor(private element: HTMLElement, private draw: () => void) {
    this.bindGestures()
  }

  project(box: Box): Box {
    const { x, y, k } = this.view
    return { x: x + k * box.x, y: y + k * box.y, w: k * box.w, h: k * box.h }
  }

  get scale() { return this.view.k }
  get bounds() { return this.viewport }

  resize(world: Box) {
    this.viewport = { x: 0, y: 0, w: this.element.clientWidth, h: this.element.clientHeight }
    this.low = this.fitScale(world) * .65
    this.high = 26
  }

  private fitScale(box: Box) {
    const { w, h } = this.viewport
    return Math.min(w / box.w, h / box.h) * .925
  }

  private move(next: View, animate = false) {
    cancelAnimationFrame(this.frame)
    if (!animate || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      this.view = next
      this.draw()
      return
    }
    const start = performance.now()
    const before = this.view
    const step = (now: number) => {
      const t = 1 - (1 - Math.min(1, (now - start) / 280)) ** 3
      const mix = (a: number, b: number) => a + (b - a) * t
      this.view = { x: mix(before.x, next.x), y: mix(before.y, next.y), k: mix(before.k, next.k) }
      this.draw()
      if (t < 1) this.frame = requestAnimationFrame(step)
    }
    this.frame = requestAnimationFrame(step)
  }

  fit(box: Box, animate = true) {
    const k = Math.min(this.high, this.fitScale(box))
    const target = center(box)
    const screen = center(this.viewport)
    this.move({ x: screen.x - k * target.x, y: screen.y - k * target.y, k }, animate)
  }

  pan(x: number, y: number) {
    this.move({ x: this.view.x + x, y: this.view.y + y, k: this.view.k })
  }

  zoom(factor: number, from = center(this.viewport), to = from) {
    const { k, x, y } = this.view
    const next = Math.max(this.low, Math.min(this.high, k * factor))
    this.move({ x: to.x - (from.x - x) * next / k, y: to.y - (from.y - y) * next / k, k: next })
  }

  private bindGestures() {
    const area = this.element
    const fingers = new Map<number, Point>()
    let origin: Point
    let dragged = false
    function local(event: MouseEvent) {
      const rect = area.getBoundingClientRect()
      return { x: event.clientX - rect.left, y: event.clientY - rect.top }
    }

    area.addEventListener("wheel", event => {
      event.preventDefault()
      const dy = event.deltaY * (event.deltaMode === 1 ? 16 : 1)
      this.zoom(Math.exp(-dy * (event.ctrlKey ? .012 : .002)), local(event))
    }, { passive: false })
    area.onpointerdown = event => {
      if (event.button !== 0 || fingers.size === 2) return
      origin = local(event)
      dragged = fingers.size > 0
      fingers.set(event.pointerId, origin)
      ;(event.target as Element).setPointerCapture(event.pointerId)
    }
    area.onpointermove = event => {
      const old = fingers.get(event.pointerId)
      if (!old) return
      const next = local(event)
      if (!dragged && distance(origin, next) < 5) return
      area.classList.add("moving")
      dragged = true
      fingers.set(event.pointerId, next)
      const second = [...fingers.values()].find(point => point !== next)
      if (second) {
        this.zoom(distance(next, second) / distance(old, second), midpoint(old, second), midpoint(next, second))
      } else this.pan(next.x - old.x, next.y - old.y)
    }
    area.onlostpointercapture = event => {
      fingers.delete(event.pointerId)
      if (!fingers.size) area.classList.remove("moving")
    }
    area.addEventListener("click", event => {
      if (dragged && event.detail) event.stopImmediatePropagation()
    }, true)
  }
}
