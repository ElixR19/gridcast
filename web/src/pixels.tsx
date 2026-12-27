import { useEffect, useRef } from 'react'

/* All pixel art on the site is drawn here from rectangles and bitmaps, so it needs no image files. */

type Box = [x: number, y: number, w: number, h: number, fill: string]

/** A racing car from above, nose to the left, on a 44 by 20 pixel grid. */
export function Car({ colour, number }: { colour: string; number?: string | null }) {
  const [rubber, tread, dark] = ['#0b0b12', '#34343f', 'rgb(0 0 0 / .3)']
  const boxes: Box[] = [
    [12, 5, 2, 10, tread], [32, 4, 2, 12, tread],
    [9, 1, 7, 4, rubber], [9, 15, 7, 4, rubber], [31, 0, 8, 5, rubber], [31, 15, 8, 5, rubber],
    [10, 2, 5, 1, tread], [10, 16, 5, 1, tread], [32, 1, 6, 1, tread], [32, 16, 6, 1, tread],
    [1, 2, 3, 16, colour], [0, 4, 1, 12, colour], [4, 8, 13, 4, colour], [15, 7, 4, 6, colour],
    [17, 6, 17, 8, colour], [20, 4, 10, 12, colour], [34, 8, 7, 4, colour], [40, 3, 3, 14, colour],
    [1, 10, 3, 8, dark], [0, 10, 1, 6, dark], [4, 10, 13, 2, dark], [15, 10, 2, 3, dark], [17, 10, 3, 4, dark],
    [20, 10, 10, 6, dark], [30, 10, 4, 4, dark], [34, 10, 6, 2, dark], [40, 10, 3, 7, dark],
    [21, 4, 8, 1, 'rgb(255 255 255 / .45)'], [5, 8, 9, 1, 'rgb(255 255 255 / .45)'], [41, 4, 1, 5, 'rgb(255 255 255 / .45)'],
    [17, 8, 7, 4, rubber], [19, 8, 4, 4, '#fff'], [19, 9, 1, 2, '#4de3ff'], [16, 9, 3, 2, '#8d91a5'],
  ]
  return (
    <svg className="car" viewBox="0 0 44 20" shapeRendering="crispEdges" aria-hidden="true">
      {boxes.map(([x, y, width, height, fill], i) => <rect key={i} {...{ x, y, width, height, fill }} />)}
      {number && <text x="28.5" y="13" textAnchor="middle">{number}</text>}
    </svg>
  )
}

const ICONS = {
  races: ['#.#.#.#..', '.#.#.#.#.', '#.#.#.#..', '.#.#.#.#.', '#.#.#.#..', '#........', '#........', '#........', '#........'],
  scorecard: ['..#####..', '.#.....#.', '#..###..#', '#.#...#.#', '#.#.#.#.#', '#.#...#.#', '#..###..#', '.#.....#.', '..#####..'],
  standings: ['.#######.', '#.#####.#', '#.#####.#', '.#.###.#.', '...###...', '....#....', '....#....', '..#####..', '..#####..'],
  drivers: ['..#####..', '.#######.', '#########', '###......', '###......', '#########', '#########', '.#######.', '.........'],
  teams: ['..#####..', '.#######.', '###...###', '##..#..##', '##.###.##', '##..#..##', '###...###', '.#######.', '..#####..'],
  facts: ['....#....', '....#....', '...###...', '#########', '.#######.', '..#####..', '..#####..', '.##...##.', '.#.....#.'],
  farm: ['.#.....#.', '..#.#.#..', '...###...', '.#######.', '...###...', '.#######.', '..#####..', '.#.###.#.', '#..###..#'],
  arcade: ['..#####..', '.#.....#.', '.#.###.#.', '.#.###.#.', '.#.....#.', '.#######.', '##.#.#.##', '#########', '.##...##.'],
  whatif: ['..#####..', '.##...##.', '.##...##.', '.....##..', '....##...', '....##...', '.........', '....##...', '....##...'],
  replay: ['#........', '###......', '#####....', '#######..', '#########', '#######..', '#####....', '###......', '#........'],
  versus: ['#.....#..', '#.....#..', '.#...#...', '.#...####', '..#.##...', '..#..##..', '...#..##.', '.......#.', '...####..'],
  beat: ['..#...#..', '...#.#...', '.#######.', '##.###.##', '#########', '#.#####.#', '#.#...#.#', '...#.#...', '.........'],
  title: ['#########', '#...#...#', '#.#.#.#.#', '#...#...#', '#########', '#...#...#', '#.#.#.#.#', '#...#...#', '#########'],
  tyres: ['..#####..', '.#######.', '##.....##', '##.###.##', '##.###.##', '##.###.##', '##.....##', '.#######.', '..#####..'],
  tracks: ['..####...', '.#....#..', '#......#.', '#..##...#', '#.#..#..#', '#..#..##.', '.#..#....', '..#..#...', '...##....'],
  yes: ['........#', '.......##', '......##.', '#....##..', '##..##...', '.####....', '..##.....'],
  no: ['##...##', '.##.##.', '..###..', '..###..', '.##.##.', '##...##'],
}
export function Icon({ name }: { name: keyof typeof ICONS }) {
  const rows = ICONS[name]
  return (
    <svg className="icon" viewBox={`0 0 ${rows[0].length} ${rows.length}`} shapeRendering="crispEdges" fill="currentColor" aria-hidden="true">
      {rows.flatMap((row, y) => [...row].map((c, x) => c === '#' && <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" />))}
    </svg>
  )
}

/** A crash helmet seen from the side, on a 16 by 14 pixel grid. */
export function Helmet({ colour, number }: { colour: string; number?: string | null }) {
  const rows = ['.....######.....', '...##########...', '..############..', '.##############.', '.##############.', '###########vvvvv', '##########vvvwwv', '##########vvvvvv', '###########vvvvv', '###############.', 'ddddddddddddddd.', '.ddddddddddddd..', '..dddddddddddd..', '...kkkkkkkk.....']
  const inks: Record<string, string> = { '#': colour, d: `color-mix(in srgb, ${colour} 65%, #000)`, v: '#151226', w: '#9fd8ff', k: '#0b0b12' }
  return (
    <svg className="helmet" viewBox="0 0 16 14" shapeRendering="crispEdges" aria-hidden="true">
      {rows.flatMap((row, y) => [...row].map((c, x) => inks[c] && <rect key={`${x}-${y}`} x={x} y={y} width="1.02" height="1.02" fill={inks[c]} />))}
      {number && <text x="5.6" y="8.6" textAnchor="middle" shapeRendering="auto">{number}</text>}
    </svg>
  )
}

/** Five start lights that come on one by one and then go out. */
export function StartLights() {
  return <span className="lights" aria-hidden="true">{[0, 1, 2, 3, 4].map(i => <i key={i} style={{ animationDelay: `${i * 0.7}s` }} />)}</span>
}

/** A floodlit grandstand at night, painted once at low resolution and scaled up. */
export function Grandstand() {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current!
    const paint = () => {
      const width = Math.ceil(canvas.clientWidth / 4)
      const height = Math.ceil(canvas.clientHeight / 4)
      if (width === canvas.width && height === canvas.height) return
      canvas.width = width
      canvas.height = height
      const g = canvas.getContext('2d')!
      let seed = 7
      const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
      const box = (x: number, y: number, w: number, h: number, fill: string) => { g.fillStyle = fill; g.fillRect(Math.round(x), Math.round(y), w, h) }
      const roof = Math.round(height * 0.36)

      ;['#0c0b20', '#121033', '#1a1547', '#251a57'].forEach((c, i) => box(0, (roof / 4) * i, width, height, c))
      for (let i = 0; i < width / 7; i++) box(rnd() * width, rnd() * roof * 0.7, 1, 1, rnd() > 0.7 ? '#ffd36b' : '#8f8bd0')

      // Stand: rows of people in team colours, darker towards the back.
      box(0, roof, width, height, '#15122e')
      const shirts = ['#ff4b4b', '#ff9130', '#00d7b6', '#4d8dff', '#f2f0ff', '#ffd36b', '#ff6fae', '#5c5890', '#403c70']
      for (let y = roof + 5; y < height; y += 4) {
        for (let x = (y % 8) / 4; x < width; x += 3) {
          if (rnd() < 0.12) continue
          g.globalAlpha = 0.35 + 0.35 * ((y - roof) / (height - roof))
          box(x, y, 2, 1, rnd() > 0.5 ? '#e8b48c' : '#8a5a3c')
          box(x, y + 1, 2, 2, shirts[Math.floor(rnd() * shirts.length)])
        }
      }
      g.globalAlpha = 1
      box(0, roof, width, 3, '#3a3570'); box(0, roof + 3, width, 1, '#0c0b20')
      for (let x = 14; x < width; x += 64) box(x, roof + 3, 2, height, '#2a2654')

      // Floodlights
      for (let x = Math.round(width * 0.08); x < width; x += Math.max(70, Math.round(width * 0.28))) {
        box(x, 8, 2, roof - 8, '#3a3570')
        g.globalAlpha = 0.1
        for (let i = 0; i < 5; i++) box(x - 10 - i * 4, 4 - i * 2, 22 + i * 8, 10 + i * 5, '#ffe9a8')
        g.globalAlpha = 1
        box(x - 8, 3, 18, 7, '#1c1940')
        for (let i = 0; i < 5; i++) for (let j = 0; j < 2; j++) box(x - 7 + i * 3.4, 4 + j * 3, 2, 2, '#fff3c4')
      }
    }
    const watch = new ResizeObserver(paint)
    watch.observe(canvas)
    return () => watch.disconnect()
  }, [])
  return <canvas className="stand" ref={ref} aria-hidden="true" />
}
