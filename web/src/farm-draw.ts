import { HIDDEN_1, HIDDEN_2, MEMORY, type Tree } from './brain'
import type { Sim } from './farm-sim'

/* Paints the ant farm at low resolution. The browser scales it up, which makes the pixels. */

export type Box = { x: number; y: number; w: number; h: number }
export type Layout = { width: number; height: number; ground: number; rows: Box[][]; pantry: Box; cells: Box[] }
type Pt = [x: number, y: number]

/** Where every chamber sits, in screen pixels. The labels on top use the same numbers. */
export function layout(sim: Sim, width: number): Layout {
  const phone = width < 640
  const trees = sim.colony === 'trees'
  const height = phone ? 760 : 740
  const clues = sim.farm.clues.length
  const row = (count: number, y: number, w: number, h: number, pad = 0): Box[] => {
    const gap = (width - pad * 2) / count
    return Array.from({ length: count }, (_, i) => ({ x: pad + gap * (i + 0.5), y: y * height, w: Math.min(w, gap - (phone ? 4 : 10)), h }))
  }
  const small = phone ? 34 : 46
  const rows = trees
    ? [row(clues, 0.215, 100, small + 6, phone ? 4 : 20), row(1, 0.37, phone ? 150 : 270, 50), row(2, 0.525, phone ? 150 : 270, 50, phone ? 0 : width * 0.12), row(4, 0.66, phone ? 64 : 100, 38, phone ? 0 : width * 0.06)]
    : [row(clues + 2, 0.215, 88, small + 6, phone ? 2 : 14), row(HIDDEN_1, 0.41, 64, small, phone ? 4 : width * 0.06), row(HIDDEN_2, 0.6, 64, small, phone ? 16 : width * 0.13)]
  const pantry = { x: width / 2, y: height * 0.865, w: width - (phone ? 12 : 60), h: height * 0.2 }
  const cells: Box[] = []
  if (trees) {
    const count = sim.farm.trees.length, half = Math.ceil(count / 2)
    const area = { w: width / 2 - (phone ? 150 : 270) / 2 - (phone ? 16 : 56), h: height * (phone ? 0.115 : 0.12) }
    let size = Math.floor(Math.sqrt((area.w * area.h) / half))
    while (Math.floor(area.w / size) * Math.floor(area.h / size) < half) size--
    const across = Math.floor(area.w / size)
    for (let i = 0; i < count; i++) {
      const n = i % half, right = i >= half
      const left = right ? width - (phone ? 8 : 28) - across * size : phone ? 8 : 28
      cells.push({ x: left + (n % across) * size, y: height * 0.37 - area.h / 2 + Math.floor(n / across) * size, w: size, h: size })
    }
  }
  return { width, height, ground: height * 0.1, rows, pantry, cells }
}

const SOIL = ['#6d4436', '#5b3735', '#492c34', '#382333', '#2b1c30']
const [HOLE, RIM] = ['#140d1c', '#24141f']
const [GOOD, BAD] = ['#1a5a44', '#6b2240']

/** How long after the first ant the last one sets off, in rows. */
export const SPREAD = 1.3

const noise = (n: number) => { const v = Math.sin(n * 127.1) * 43758.5453; return v - Math.floor(v) }

function curve(a: Pt, b: Pt, seed: number) {
  const bend = (b[1] - a[1]) * 0.42
  const sway = (noise(seed) - 0.5) * Math.min(26, Math.abs(b[1] - a[1]) * 0.3)
  return (t: number): Pt => {
    const u = 1 - t
    const [k0, k1, k2, k3] = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t]
    return [k0 * a[0] + k1 * (a[0] + sway) + k2 * (b[0] + sway) + k3 * b[0], k0 * a[1] + k1 * (a[1] + bend) + k2 * (b[1] - bend) + k3 * b[1]]
  }
}

type Tunnel = { row: number; from: number; to: number; width: number; tint: string | null; path: (t: number) => Pt }

export class Painter {
  private soil = document.createElement('canvas')
  private dug = document.createElement('canvas')
  private key = ''
  private dugKey = ''
  private tunnels: Tunnel[] = []
  private bars: number[] = []
  private time = 0
  private glow: { clues: number[]; h1: number[]; h2: number[]; cells: number[] } = { clues: [], h1: [], h2: [], cells: [] }
  private glowKey = ''
  private canvas: HTMLCanvasElement
  constructor(canvas: HTMLCanvasElement) { this.canvas = canvas }

  paint(sim: Sim, plan: Layout, colours: string[], dt: number) {
    this.time += dt
    const S = plan.width < 640 ? 2 : 3
    const [W, H] = [Math.ceil(plan.width / S), Math.ceil(plan.height / S)]
    const px = (v: number) => v / S
    if (this.canvas.width !== W || this.canvas.height !== H) { this.canvas.width = W; this.canvas.height = H }
    const g = this.canvas.getContext('2d')!
    const box = (c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, fill: string) => { c.fillStyle = fill; c.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)) }
    const hole = (c: CanvasRenderingContext2D, b: Box, fill: string, grow = 0) => {
      const [x, y, w, h] = [Math.round(px(b.x - b.w / 2)) - grow, Math.round(px(b.y - b.h / 2)) - grow, Math.round(px(b.w)) + grow * 2, Math.round(px(b.h)) + grow * 2]
      box(c, x + 2, y, w - 4, h, fill); box(c, x + 1, y + 1, w - 2, h - 2, fill); box(c, x, y + 2, w, h - 4, fill)
    }

    const key = `${W}x${H}`
    if (key !== this.key) { this.key = key; this.dugKey = ''; this.bars = []; this.layEarth(W, H, px(plan.ground), box) }

    // Tunnels only change while a model is learning, so they are kept on their own canvas.
    const digging = sim.run === 'train' && sim.colony === 'trees' && sim.phase === 'down'
    const dugKey = `${key}${sim.colony}${sim.version}${digging ? Math.floor(sim.wave * 12) : ''}`
    if (dugKey !== this.dugKey) {
      this.dugKey = dugKey
      this.dug.width = W; this.dug.height = H
      this.dig(sim, plan, px)
      const c = this.dug.getContext('2d')!
      for (const [extra, rim] of [[2, true], [0, false]] as const) {
        for (const t of this.tunnels) {
          const reach = digging && t.row > 0 ? Math.max(0, Math.min(1, sim.wave - t.row + 0.35)) : 1
          const steps = Math.ceil(px(plan.height) * 0.2)
          const w = Math.max(1, Math.round(t.width)) + extra
          c.fillStyle = rim ? RIM : t.tint ?? HOLE
          for (let i = 0; i <= steps * reach; i++) {
            const [x, y] = t.path(i / steps)
            c.fillRect(Math.round(x - w / 2), Math.round(y - w / 2), w, w)
          }
        }
      }
      for (const b of [...plan.rows.flat(), plan.pantry]) hole(c, b, RIM, 1)
      for (const b of [...plan.rows.flat(), plan.pantry]) hole(c, b, HOLE)
    }
    g.drawImage(this.soil, 0, 0)
    g.drawImage(this.dug, 0, 0)

    this.measure(sim)
    const lit = (row: number) => (sim.phase !== 'down' ? 1 : Math.max(0, Math.min(1, sim.wave - row - 0.6)))
    const lamp = (b: Box, strength: number, colour: string) => {
      if (strength < 0.04) return
      g.globalAlpha = Math.min(0.85, strength)
      hole(g, { ...b, w: b.w - S * 2, h: b.h - S * 2 }, colour)
      g.globalAlpha = 1
    }
    if (sim.colony === 'net') {
      this.glow.clues.forEach((v, i) => lamp(plan.rows[0][i], v * lit(0), i < sim.farm.clues.length ? '#ffb52e' : '#b26bff'))
      this.glow.h1.forEach((v, i) => lamp(plan.rows[1][i], v * lit(1), '#ffb52e'))
      this.glow.h2.forEach((v, i) => lamp(plan.rows[2][i], v * lit(2), '#ffb52e'))
    } else {
      const route = sim.routes[sim.focus]
      route.forEach((n, row) => lamp(plan.rows[row][n], 0.55 * lit(row), '#ffb52e'))
      this.cells(g, sim, plan, px, box)
    }

    // The pantry: one heap of crumbs per driver, as tall as their chance.
    const chances = sim.chances()
    const count = sim.race.rows.length
    const slot = px(plan.pantry.w) / count, left = px(plan.pantry.x - plan.pantry.w / 2)
    const floor = Math.round(px(plan.pantry.y + plan.pantry.h / 2)) - Math.round(px(plan.width < 640 ? 30 : 26))
    const room = px(plan.pantry.h) - px(plan.width < 640 ? 64 : 82)
    const full = Math.max(0.45, ...(chances ?? [0]))
    if (this.bars.length !== count) this.bars = new Array(count).fill(0)
    sim.race.rows.forEach((row, i) => {
      const goal = (chances?.[i] ?? 0) / full
      this.bars[i] += (goal - this.bars[i]) * Math.min(1, dt * 7)
      const h = Math.round(this.bars[i] * room), w = Math.max(2, Math.floor(slot) - (slot > 8 ? 4 : 1))
      const x = Math.round(left + slot * i + (slot - w) / 2)
      if (i === sim.focus) box(g, left + slot * i, px(plan.pantry.y - plan.pantry.h / 2) + 3, Math.ceil(slot), px(plan.pantry.h) - 6, '#ffffff14')
      for (let y = 0; y < h; y++) {
        // Crumbs: the odd darker pixel, and a rounded top.
        const trim = h - y < 2 ? 1 : 0
        box(g, x + trim, floor - y - 1, w - trim * 2, 1, colours[i])
        if (w > 3) box(g, x + Math.floor(noise(i * 31 + y) * w), floor - y - 1, 1, 1, '#0004')
      }
      box(g, x, floor, w, 1, '#ffffff40')
      if (row[2] === 1 && (sim.phase === 'answer' || sim.phase === 'up' || sim.phase === 'end')) this.trophy(g, Math.round(x + w / 2), floor - h - 3, box)
    })

    this.ants(g, sim, plan, px, colours, box)
  }

  private layEarth(W: number, H: number, ground: number, box: (c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, fill: string) => void) {
    this.soil.width = W; this.soil.height = H
    const c = this.soil.getContext('2d')!
    ;['#0c0b20', '#141136', '#1d1748'].forEach((f, i) => box(c, 0, (ground / 3) * i, W, H, f))
    for (let i = 0; i < W / 6; i++) box(c, noise(i) * W, noise(i + 99) * ground * 0.8, 1, 1, i % 4 ? '#8f8bd0' : '#ffd36b')
    const g = Math.round(ground)
    SOIL.forEach((f, i) => {
      const top = g + ((H - g) / SOIL.length) * i
      for (let x = 0; x < W; x += 3) box(c, x, top + (i ? Math.round(Math.sin(x / 19 + i * 2) * 2 + noise(x + i) * 2) : 0), 3, H, f)
    })
    for (let i = 0; i < (W * H) / 60; i++) {
      const [x, y] = [noise(i * 1.7) * W, g + 4 + noise(i * 2.3 + 5) * (H - g)]
      box(c, x, y, noise(i * 3) > 0.7 ? 2 : 1, 1, noise(i * 5) > 0.5 ? '#ffffff12' : '#0000002e')
    }
    // Things people dropped at the track over the years.
    const art = (x: number, y: number, rows: string[], inks: Record<string, string>) =>
      rows.forEach((r, dy) => [...r].forEach((ch, dx) => inks[ch] && box(c, Math.round(x) + dx, Math.round(y) + dy, 1, 1, inks[ch])))
    const tyre = ['..####..', '.#oooo#.', '#oo..oo#', '#o....o#', '#o....o#', '#oo..oo#', '.#oooo#.', '..####..']
    art(W * 0.015 + 2, H * 0.47, tyre, { '#': '#17121c', o: '#3b3340' })
    art(W * 0.95 - 2, H * 0.715, tyre, { '#': '#17121c', o: '#5a2130' })
    art(W * 0.02 + 2, H * 0.705, ['##.....##', '#########', '##.....##'], { '#': '#a8927f' })
    art(W * 0.955 - 3, H * 0.475, ['.#######.', '#########', '###......', '#########', '.#######.'], { '#': '#6f86a8' })
    // Kerb on the surface.
    for (let x = 0; x < W; x += 8) box(c, x, g - 2, 8, 3, (x / 8) % 2 ? '#fff' : '#ff3b3b')
    box(c, 0, g + 1, W, 1, '#0005')
  }

  /** Work out every tunnel from the model's real numbers. Wider means more influence. */
  private dig(sim: Sim, plan: Layout, px: (v: number) => number) {
    const at = (b: Box, edge: -1 | 0 | 1): Pt => [px(b.x), px(b.y + (b.h / 2) * edge * 0.8)]
    const out: Tunnel[] = []
    const rows = plan.rows
    const add = (row: number, from: number, to: number, width: number, tint: string | null, a: Pt, b: Pt) =>
      out.push({ row, from, to, width, tint, path: curve(a, b, row * 97 + from * 13 + to * 7) })
    rows[0].forEach((b, i) => add(0, i, i, 3, null, [px(b.x), px(plan.ground)], at(b, 0)))
    const widest = 4
    if (sim.colony === 'net') {
      const { w1, w2, out: last, inputs } = sim.net
      const clues = inputs - 2 * MEMORY
      const top1 = Math.max(...w1.value.map(Math.abs)), top2 = Math.max(...w2.value.map(Math.abs)), top3 = Math.max(...last.value.map(Math.abs))
      // The weakest tunnels are left out, or the soil would be all holes.
      const push = (v: number, top: number) => ({ width: (Math.abs(v) / top) ** 1.5 * widest, tint: v > 0 ? GOOD : BAD })
      rows[0].forEach((a, i) => rows[1].forEach((b, j) => {
        // A driver or team memory is two numbers that share a chamber, so show the stronger one.
        const from = i < clues ? [i] : [0, 1].map(m => clues + (i - clues) * MEMORY + m)
        const v = from.map(f => w1.value[f * HIDDEN_1 + j]).reduce((x, y) => (Math.abs(y) > Math.abs(x) ? y : x))
        const p = push(v, top1)
        if (p.width > 0.45) add(1, i, j, p.width, p.tint, at(a, 1), at(b, -1))
      }))
      rows[1].forEach((a, i) => rows[2].forEach((b, j) => {
        const p = push(w2.value[i * HIDDEN_2 + j], top2)
        if (p.width > 0.45) add(2, i, j, p.width, p.tint, at(a, 1), at(b, -1))
      }))
      rows[2].forEach((a, i) => { const p = push(last.value[i], top3); add(3, i, 0, Math.max(1, p.width), p.tint, at(a, 1), [px(a.x), px(plan.pantry.y - plan.pantry.h / 2) + 2]) })
    } else {
      const tree = sim.farm.trees[sim.tree]
      if (typeof tree !== 'number') {
        add(1, tree[0], 0, 4, null, at(rows[0][tree[0]], 1), at(rows[1][0], -1))
        ;[tree[2], tree[3]].forEach((side, i) => {
          add(2, 0, i, 4, null, at(rows[1][0], 1), at(rows[2][i], -1))
          const ends: Tree[] = typeof side === 'number' ? [side] : [side[2], side[3]]
          ends.forEach((end, j) => {
            const n = i * 2 + j, tint = typeof end === 'number' ? (end > 0 ? GOOD : BAD) : null
            add(3, i, n, 4, tint, at(rows[2][i], 1), at(rows[3][n], -1))
            add(4, n, 0, 3, tint, at(rows[3][n], 1), [px(rows[3][n].x), px(plan.pantry.y - plan.pantry.h / 2) + 2])
          })
        })
      }
    }
    this.tunnels = out
  }

  /** How strongly the followed driver lights up each chamber. */
  private measure(sim: Sim) {
    const key = `${sim.colony}${sim.version}-${sim.focus}-${sim.race.season}-${sim.race.round}-${sim.done}`
    if (key === this.glowKey) return
    this.glowKey = key
    const row = sim.race.rows[sim.focus]
    if (sim.colony === 'net') {
      const { x, h1, h2 } = sim.net.forward(row)
      const clues = sim.farm.clues.length
      const pair = (i: number) => Math.min(1, Math.hypot(x[i], x[i + 1]) / 2)
      this.glow.clues = [...Array.from(x.slice(0, clues), v => Math.min(1, Math.abs(v) / 2.2)), pair(clues), pair(clues + MEMORY)]
      this.glow.h1 = Array.from(h1, Math.abs)
      this.glow.h2 = Array.from(h2, Math.abs)
    }
  }

  /** Every tree dug so far, drawn as a tiny burrow. Green raised the followed driver, pink lowered them. */
  private cells(g: CanvasRenderingContext2D, sim: Sim, plan: Layout, px: (v: number) => number, box: (c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, fill: string) => void) {
    const known = sim.run === 'test' ? sim.farm.trees.length : sim.done
    const row = sim.race.rows[sim.focus]
    plan.cells.forEach((c, i) => {
      const [x, y, s] = [Math.round(px(c.x)), Math.round(px(c.y)), Math.max(2, Math.floor(px(c.w)) - 1)]
      if (i === sim.tree && sim.phase !== 'end') return box(g, x, y, s, s, '#ffd36b')
      if (i >= known) return box(g, x + s / 2 - 0.5, y + s / 2 - 0.5, 1, 1, '#0000004d')
      box(g, x, y, s, s, '#1a1020')
      if (i >= sim.done) return
      const v = sim.leaf(i, row)
      g.globalAlpha = Math.min(1, 0.3 + Math.abs(v) * 45)
      box(g, x, y, s, s, v > 0 ? '#38c98c' : '#e0457a')
      g.globalAlpha = 1
    })
  }

  private trophy(g: CanvasRenderingContext2D, x: number, y: number, box: (c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, fill: string) => void) {
    const hop = Math.round(Math.abs(Math.sin(this.time * 4)) * 2)
    y -= hop
    box(g, x - 3, y - 6, 6, 3, '#ffd36b'); box(g, x - 2, y - 3, 4, 1, '#ffd36b'); box(g, x - 1, y - 2, 2, 1, '#d99a1c'); box(g, x - 2, y - 1, 4, 1, '#d99a1c')
    box(g, x - 4, y - 5, 1, 1, '#ffd36b'); box(g, x + 3, y - 5, 1, 1, '#ffd36b'); box(g, x - 2, y - 6, 1, 2, '#fff6d0')
  }

  private ants(g: CanvasRenderingContext2D, sim: Sim, plan: Layout, px: (v: number) => number, colours: string[], box: (c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, fill: string) => void) {
    if (sim.phase === 'end') return
    const drivers = sim.race.rows.length, each = sim.routes.length / drivers
    const slot = px(plan.pantry.w) / drivers, left = px(plan.pantry.x - plan.pantry.w / 2)
    const ground = px(plan.ground) - 3
    const back = sim.phase === 'up'
    const place = (n: number, p: number): Pt => {
      const driver = Math.floor(n / each), route = sim.routes[n]
      const row = Math.min(sim.segments - 1, Math.floor(p)), t = p - row
      const wobble = (noise(n * 3.1) - 0.5) * 2.4
      if (row === 0) {
        const hole = px(plan.rows[0][route[0]].x)
        const start = px(plan.width) * (0.03 + 0.94 * ((n + 0.5) / sim.routes.length))
        if (t < 0.55) return [start + (hole - start) * (t / 0.55), ground]
        return [hole + wobble, ground + (px(plan.rows[0][route[0]].y) - ground) * ((t - 0.55) / 0.45)]
      }
      const last = row === sim.segments - 1
      const tunnel = this.tunnels.find(u => u.row === row && u.from === route[row - 1] && (last || u.to === route[row]))
      const a = plan.rows[row - 1][route[row - 1]]
      let [x, y]: Pt = tunnel ? tunnel.path(last ? Math.min(1, t / 0.45) : t) : [px(a.x), px(a.y)]
      if (last && t > 0.45) {
        const u = (t - 0.45) / 0.55
        const goal = left + slot * (driver + 0.5)
        x += (goal - x) * u
        y += (px(plan.pantry.y) - 6 - y) * u
      }
      return [x + wobble, y + wobble * 0.5]
    }
    // The followed driver goes last, so it is drawn on top.
    const order = sim.routes.map((_, n) => n).sort((a, b) => Number(Math.floor(a / each) === sim.focus) - Number(Math.floor(b / each) === sim.focus))
    for (const n of order) {
      const driver = Math.floor(n / each), focus = driver === sim.focus
      const delay = focus && n % each === 0 ? 0 : noise(n * 7.7 + 1) * SPREAD
      const p = Math.max(0, Math.min(sim.segments, sim.wave - delay))
      if (sim.phase === 'answer' || (p >= sim.segments && !back)) continue
      if (back && p <= 0) continue
      const [x, y] = place(n, p)
      const [fx, fy] = place(n, Math.max(0, Math.min(sim.segments - 0.001, p + (back ? -0.03 : 0.03))))
      const far = Math.hypot(fx - x, fy - y)
      const [dx, dy] = far > 0.05 ? [(fx - x) / far, (fy - y) / far] : [0, -1]
      const ink = back ? '#ff6f9f' : colours[driver]
      const leg = Math.floor(this.time * 10 + n) % 2 ? 1 : -1
      const dot = (along: number, side: number, size: number, fill: string) =>
        box(g, x + dx * along - dy * side - size / 2, y + dy * along + dx * side - size / 2, size, size, fill)
      dot(-1.5, 2 * leg, 1, ink); dot(-1.5, -2 * leg, 1, ink); dot(1, 2, 1, ink); dot(1, -2, 1, ink)
      for (const along of [-3, 1]) dot(along, 0, focus ? 5 : 4, focus ? '#ffffff' : '#0b0812')
      dot(-3, 0, 3, ink); dot(0, 0, 2, ink); dot(2.4, 0, 2, ink)
      dot(-3, 0, 1, '#0006')
      dot(4.6, 0, 2, back ? '#ffc2d4' : '#ffe9a8')
    }
  }
}
