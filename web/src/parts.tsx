import { useEffect, useRef, useState, type ReactNode } from 'react'
import { pct, slug, surname, useSite, type Entry, type Why } from './data'
import { Car } from './pixels'

export function Chip({ team }: { team: string }) {
  const { teams } = useSite()
  return <i className="chip" style={{ background: teams[team]?.colour }} />
}

export function DriverLink({ id, name, team }: { id: string; name: string; team: string }) {
  const { drivers } = useSite()
  const text = <><Chip team={team} />{name}</>
  return drivers[id] ? <a className="who" href={`#driver-${slug(id)}`}>{text}</a> : <span className="who">{text}</span>
}

export function Bar({ value, max, colour }: { value: number; max: number; colour?: string }) {
  return <span className="bar"><i style={{ width: `${Math.max((value / max) * 100, 0.6)}%`, background: colour }} /></span>
}

/** The front of a starting grid, filled in the order the model expects. */
export function StartingGrid({ drivers, chance }: { drivers: Entry[]; chance: (d: Entry) => number }) {
  const { teams, drivers: people } = useSite()
  const order = [...drivers].sort((a, b) => chance(b) - chance(a)).slice(0, 10)
  return (
    <div className="track"><ol className="grid" aria-label="Most likely winners, in order" tabIndex={0}>
      {order.map(d => (
        <li key={d.id}>
          <a href={`#driver-${slug(d.id)}`}>
            <Car colour={teams[d.team].colour} number={people[d.id]?.number} />
            <span><b>{surname(d.name)}</b><strong>{pct(chance(d))}</strong></span>
          </a>
        </li>
      ))}
    </ol></div>
  )
}

export function Reasons({ why }: { why: Why }) {
  const top = Math.max(1, ...Object.values(why).map(Math.abs))
  return (
    <ul className="why">
      {Object.entries(why).map(([name, v]) => (
        <li key={name}>
          <span>{name}</span>
          <span className="swing"><i className={v < 0 ? 'down' : ''} style={{ width: `${(Math.abs(v) / top) * 50}%` }} /></span>
          <span>{Math.abs(v) < 0.1 ? 'About average' : v > 0 ? `Helps, ×${Math.exp(v).toFixed(1)}` : `Hurts, ÷${Math.exp(-v).toFixed(1)}`}</span>
        </li>
      ))}
    </ul>
  )
}

export function Tabs<T extends string | number>({ label, options, value, pick }: {
  label: string; options: [T, string][]; value: T; pick: (v: T) => void
}) {
  return (
    <div className="tabs" role="group" aria-label={label}>
      {options.map(([v, text]) => (
        <button key={v} aria-pressed={v === value} onClick={() => pick(v)}>{text}</button>
      ))}
    </div>
  )
}

export function Stat({ value, label, children }: { value: ReactNode; label: string; children?: ReactNode }) {
  return <div className="stat"><strong>{value}</strong><span>{label}</span>{children}</div>
}

export function useWidth() {
  const ref = useRef<HTMLDivElement>(null)
  const [width, set] = useState(0)
  useEffect(() => {
    const watch = new ResizeObserver(([e]) => set(e.contentRect.width))
    watch.observe(ref.current!)
    return () => watch.disconnect()
  }, [])
  return [ref, width] as const
}

export type Line = { id: string; label: string; colour: string; dashed: boolean; points: number[] }

/** Points after every race, one line each, named at the right-hand end. */
export function PointsChart({ lines, races }: { lines: Line[]; races: string[] }) {
  const [ref, width] = useWidth()
  const [at, setAt] = useState<number | null>(null)
  const height = width < 520 ? 300 : 380
  const [left, right, top, bottom] = [36, width < 520 ? 118 : 132, 12, 28]
  const max = Math.max(...lines.map(l => l.points.at(-1)!), 1)
  const x = (i: number) => left + (i / races.length) * (width - left - right)
  const y = (v: number) => top + (1 - v / max) * (height - top - bottom)
  const step = max > 500 ? 200 : max > 200 ? 100 : 50
  // Push end labels apart so none overlap.
  let last = -Infinity
  const labels = lines.toSorted((a, b) => b.points.at(-1)! - a.points.at(-1)!).map(l => {
    last = Math.max(y(l.points.at(-1)!), last + 18)
    return { ...l, at: last }
  })
  const move = (clientX: number, box: DOMRect) =>
    setAt(Math.min(races.length, Math.max(1, Math.round(((clientX - box.left - left) / (width - left - right)) * races.length))))
  return (
    <div className="chart" ref={ref}>
      {width > 0 && (
        <svg width={width} height={height} role="img" aria-label={`Points after each race. ${labels.map(l => `${l.label} ${num0(l.points.at(-1)!)}`).join(', ')}`}
          onPointerMove={e => move(e.clientX, e.currentTarget.getBoundingClientRect())}
          onPointerDown={e => move(e.clientX, e.currentTarget.getBoundingClientRect())}
          onPointerLeave={() => setAt(null)}>
          {Array.from({ length: Math.floor(max / step) + 1 }, (_, i) => i * step).map(v => (
            <g key={v}><line x1={left} x2={width - right} y1={y(v)} y2={y(v)} className="rule" /><text x={left - 8} y={y(v) + 4} textAnchor="end">{v}</text></g>
          ))}
          <text x={left} y={height - 6}>{width < 520 ? 'Start' : 'Season start'}</text>
          <text x={width - right} y={height - 6} textAnchor="end">Race {races.length}</text>
          {lines.map(l => (
            <polyline key={l.id} fill="none" stroke={l.colour} strokeWidth="3" shapeRendering="crispEdges" strokeDasharray={l.dashed ? '9 6' : undefined}
              points={[0, ...l.points].map((v, i) => `${x(i)},${y(v)}`).join(' ')} />
          ))}
          {labels.map(l => (
            <g key={l.id}>
              <line x1={x(races.length) + 3} y1={y(l.points.at(-1)!)} x2={x(races.length) + 12} y2={l.at} stroke={l.colour} strokeWidth="1.5" />
              <text x={x(races.length) + 16} y={l.at + 5} className="end">{l.label} {num0(l.points.at(-1)!)}</text>
            </g>
          ))}
          {at !== null && <line x1={x(at)} x2={x(at)} y1={top} y2={height - bottom} className="cross" />}
        </svg>
      )}
      {at !== null && <Readout at={at} races={races} lines={lines} right={x(at) > width / 2} />}
    </div>
  )
}

const num0 = (v: number) => Math.round(v).toString()

function Readout({ at, races, lines, right }: { at: number; races: string[]; lines: Line[]; right: boolean }) {
  const { circuits } = useSite()
  return (
    <div className="readout" style={right ? { left: 44 } : { right: 8 }}>
      <b>After race {at}, {circuits[races[at - 1]].short}</b>
      {lines.toSorted((a, b) => b.points[at - 1] - a.points[at - 1]).map(l => (
        <span key={l.id}><i className="chip" style={{ background: l.colour }} />{l.label}<em>{num0(l.points[at - 1])}</em></span>
      ))}
    </div>
  )
}
