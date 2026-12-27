import { useEffect, useRef } from 'react'
import type { Shape } from './data'
import { useWidth } from './parts'

/* Circuits drawn from one real lap. The points are evenly spaced in time, so wide gaps mean high speed. */

const SPEEDS = ['#ff4f86', '#ffd36b', '#4de3ff']
export type Fitted = { points: Shape; speed: number[]; at: (lap: number) => [x: number, y: number, dx: number, dy: number] }

/** Scale a circuit into a box, turned on its side if that makes it bigger. */
export function fit(shape: Shape, width: number, height: number, pad: number): Fitted {
  const spanOf = (s: Shape, n: 0 | 1) => Math.max(...s.map(p => p[n])) - Math.min(...s.map(p => p[n]))
  const scaleOf = (s: Shape) => Math.min((width - pad * 2) / spanOf(s, 0), (height - pad * 2) / spanOf(s, 1))
  const turned: Shape = shape.map(([x, y]) => [y, -x])
  const best = scaleOf(turned) > scaleOf(shape) * 1.15 ? turned : shape
  const k = scaleOf(best)
  const [left, top] = [Math.min(...best.map(p => p[0])), Math.min(...best.map(p => p[1]))]
  const [ox, oy] = [(width - spanOf(best, 0) * k) / 2, (height - spanOf(best, 1) * k) / 2]
  const points: Shape = best.map(([x, y]) => [ox + (x - left) * k, oy + (y - top) * k])
  const n = points.length
  const step = points.map((p, i) => Math.hypot(points[(i + 1) % n][0] - p[0], points[(i + 1) % n][1] - p[1]))
  const smooth = step.map((_, i) => [-3, -2, -1, 0, 1, 2, 3].reduce((sum, d) => sum + step[(i + d + n) % n], 0) / 7)
  const order = smooth.toSorted((a, b) => a - b)
  const [slow, fast] = [order[Math.floor(n * 0.05)], order[Math.floor(n * 0.95)]]
  const at = (lap: number): [number, number, number, number] => {
    const f = (lap - Math.floor(lap)) * n, i = Math.floor(f) % n, t = f - Math.floor(f)
    const [a, b] = [points[i], points[(i + 1) % n]]
    const far = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, (b[0] - a[0]) / far, (b[1] - a[1]) / far]
  }
  return { points, speed: smooth.map(v => Math.max(0, Math.min(1, (v - slow) / (fast - slow)))), at }
}

const noise = (n: number) => { const v = Math.sin(n * 127.1) * 43758.5453; return v - Math.floor(v) }

/** Paint the track once: grass, kerbs, tarmac and the start line. */
export function paintCircuit(c: CanvasRenderingContext2D, track: Fitted, wide: number, coloured: boolean, scenery = true) {
  const { width, height } = c.canvas
  const box = (x: number, y: number, w: number, h: number, fill: string) => { c.fillStyle = fill; c.fillRect(Math.round(x), Math.round(y), w, h) }
  if (scenery) {
    box(0, 0, width, height, '#16352a')
    for (let i = 0; i < (width * height) / 26; i++) box(noise(i) * width, noise(i + 0.5) * height, noise(i * 3) > 0.8 ? 2 : 1, 1, noise(i * 7) > 0.5 ? '#1f4636' : '#112a21')
    for (let i = 0; i < (width * height) / 900; i++) {
      const [x, y] = [noise(i * 11.3) * width, noise(i * 5.7 + 2) * height]
      if (track.points.some(p => Math.hypot(p[0] - x, p[1] - y) < wide + 7)) continue
      box(x - 2, y - 3, 5, 4, '#0d231b'); box(x - 1, y - 4, 3, 5, '#2b6a4a'); box(x, y + 1, 1, 2, '#5b3b2a')
    }
  }
  const { points, speed } = track
  const each = (draw: (x: number, y: number, i: number, n: number) => void) => points.forEach((p, i) => {
    const q = points[(i + 1) % points.length], steps = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1])))
    for (let s = 0; s < steps; s++) draw(p[0] + ((q[0] - p[0]) * s) / steps, p[1] + ((q[1] - p[1]) * s) / steps, i, s)
  })
  const dab = (x: number, y: number, w: number, fill: string) => box(x - w / 2, y - w / 2, w, w, fill)
  each((x, y) => dab(x, y, wide + 4, '#0a0a14'))
  each((x, y, i) => dab(x, y, wide + 2, speed[i] < 0.3 ? (i % 4 < 2 ? '#ff3b3b' : '#ffffff') : '#c9c7da'))
  each((x, y, i) => dab(x, y, wide, coloured ? SPEEDS[speed[i] < 0.35 ? 0 : speed[i] < 0.7 ? 1 : 2] : '#4a4b60'))
  const [x, y, dx, dy] = track.at(0)
  for (let i = -wide; i <= wide; i++) for (const j of [0, 1]) box(x - dy * i + dx * j, y + dx * i + dy * j, 1, 1, (i + j) % 2 ? '#ffffff' : '#0a0a14')
}

/** A little car seen from above, pointing along dx, dy. */
export function paintCar(c: CanvasRenderingContext2D, x: number, y: number, dx: number, dy: number, colour: string, big: boolean) {
  const dot = (along: number, side: number, size: number, fill: string) => { c.fillStyle = fill; c.fillRect(Math.round(x + dx * along - dy * side - size / 2), Math.round(y + dy * along + dx * side - size / 2), size, size) }
  for (const along of [-2.5, 0, 2.5]) dot(along, 0, big ? 6 : 5, big ? '#ffffff' : '#0a0a14')
  dot(-2.5, 0, 3, colour); dot(0, 0, 3, colour); dot(2.6, 0, 2, colour)
  dot(0, 0, 1, '#ffffff')
}

/** A circuit map. With `lap` set, a car keeps driving round it, slowing for the corners. */
export function CircuitMap({ shape, height, lap, colour = '#ff3b3b' }: { shape: Shape; height: number; lap?: boolean; colour?: string }) {
  const [ref, width] = useWidth()
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    if (!width) return
    const S = lap ? 3 : 2
    const el = canvas.current!
    el.width = Math.ceil(width / S); el.height = Math.ceil(height / S)
    const track = fit(shape, el.width, el.height, lap ? 16 : 9)
    const back = document.createElement('canvas')
    back.width = el.width; back.height = el.height
    paintCircuit(back.getContext('2d')!, track, lap ? 5 : 3, true)
    const c = el.getContext('2d')!
    c.drawImage(back, 0, 0)
    if (!lap) return
    let frame = 0
    const begin = performance.now(), still = matchMedia('(prefers-reduced-motion: reduce)').matches
    const loop = (now: number) => {
      c.drawImage(back, 0, 0)
      const [x, y, dx, dy] = track.at(still ? 0.01 : ((now - begin) / 16000) % 1)
      paintCar(c, x, y, dx, dy, colour, true)
      if (!still) frame = requestAnimationFrame(loop)
    }
    frame = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(frame)
  }, [shape, width, height, lap, colour])
  return <div className="circuit" ref={ref} style={{ height }}><canvas ref={canvas} aria-hidden="true" /></div>
}

export function SpeedKey() {
  return <ul className="key">{['Slow', 'Medium', 'Fast'].map((t, i) => <li key={t}><i style={{ background: SPEEDS[i] }} />{t}</li>)}</ul>
}
