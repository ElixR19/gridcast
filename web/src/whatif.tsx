import { useMemo, useRef, useState } from 'react'
import { shares, walk, type Farm, type FarmRace, type Row } from './brain'
import { pct, surname, useJson, useSite } from './data'
import { Head, Waiting } from './pages'
import { Bar, Chip, Tabs, useWidth } from './parts'
import { Car } from './pixels'

/* Rearrange a starting grid and run the real tree model again in the browser. */

type Reason = 'quali' | 'penalty'
const round4 = (v: number) => Math.round(v * 1e4) / 1e4

export function WhatIf() {
  const { data, failed } = useJson<Farm>('colony')
  return (
    <>
      <Head title="What-if machine" intro="Drag the cars around the grid. The model works out everyone's chances again as soon as you let go." />
      {data ? <Machine farm={data} /> : <Waiting failed={failed} />}
    </>
  )
}

/** The usual qualifying gap for each place over the last two seasons. */
function usualGaps(farm: Farm, count: number) {
  const gap = farm.clues.indexOf('quali_gap') + 3
  const lists = farm.races.filter(r => r.season >= farm.season - 1).map(r => r.rows.map(row => row[gap]).sort((a, b) => a - b))
  return Array.from({ length: count }, (_, i) => {
    const seen = lists.map(l => l[i]).filter(v => v !== undefined).sort((a, b) => a - b)
    return seen[Math.floor(seen.length / 2)] ?? 5
  })
}

function Machine({ farm }: { farm: Farm }) {
  const { next, teams, drivers } = useSite()
  const races = useMemo(() => farm.races.filter(r => r.season === farm.season).toReversed(), [farm])
  const [at, setAt] = useState(farm.next ? -1 : 0)
  const race: FarmRace = at < 0 ? farm.next! : races[at]
  const guess = at < 0 && !farm.next!.hasQuali
  const col = (id: string) => farm.clues.indexOf(id) + 3

  // Rows in their starting order. Before qualifying, the early forecast stands in for it.
  const start: Row[] = useMemo(() => {
    if (!guess) return race.rows.toSorted((a, b) => a[col('grid')] - b[col('grid')])
    const gaps = usualGaps(farm, race.rows.length)
    const early = (r: Row) => next?.drivers.find(d => d.id === farm.drivers[r[0]][0])?.before ?? 0
    return race.rows.toSorted((a, b) => early(b) - early(a)).map((r, i) => {
      const row = [...r]
      row[col('quali_gap')] = gaps[i]; row[col('grid')] = round4(Math.log(i + 1)); row[col('front_row')] = i < 2 ? 1 : 0; row[col('grid_loss')] = 0
      return row
    })
  }, [farm, race, guess])
  const [moved, setMoved] = useState<{ race: FarmRace; order: number[] } | null>(null)
  const order = moved?.race === race ? moved.order : start.map((_, i) => i)
  const setOrder = (order: number[]) => setMoved({ race, order })
  const [why, setWhy] = useState<Reason>('quali')
  const [held, setHeld] = useState<number | null>(null)

  const chance = (order: number[], why: Reason) => {
    const gaps = start.map(r => r[col('quali_gap')]).sort((a, b) => a - b)
    const scores = order.map((who, place) => {
      const row = [...start[who]]
      if (who !== place) {
        row[col('grid')] = round4(Math.log(place + 1))
        row[col('front_row')] = place < 2 ? 1 : 0
        if (why === 'quali') { row[col('quali_gap')] = gaps[place]; row[col('grid_loss')] = 0 }
        else row[col('grid_loss')] = Math.max(0, place - who + start[who][col('grid_loss')])
      }
      return farm.heat * farm.trees.reduce<number>((n, t) => n + walk(t, row).value, 0)
    })
    const out: number[] = []
    shares(scores).forEach((p, place) => { out[order[place]] = p })
    return out
  }
  const before = useMemo(() => chance(start.map((_, i) => i), 'quali'), [start])
  const now = useMemo(() => chance(order, why), [start, moved, why])
  const ranked = start.map((_, i) => i).sort((a, b) => now[b] - now[a])
  const id = (i: number) => farm.drivers[start[i][0]][0]
  const name = (i: number) => farm.drivers[start[i][0]][1]
  const team = (i: number) => farm.teams[start[i][1]][0]
  const top = ranked[0]
  const changed = order.some((who, i) => who !== i)

  const move = (who: number, to: number) => {
    const rest = order.filter(w => w !== who)
    setOrder([...rest.slice(0, to), who, ...rest.slice(to)])
  }
  const shuffle = () => setOrder(order.map(w => [Math.random(), w]).sort((a, b) => a[0] - b[0]).map(w => w[1]))

  return (
    <div className="band"><div className="wrap machine">
      <div className="panel gold">
        <div className="pickers">
          <label className="pick">Race
            <select id="whatif-race" value={at} onChange={e => { setAt(Number(e.target.value)); setHeld(null) }}>
              {farm.next && <option value={-1}>Next: {farm.next.race} {farm.next.season}</option>}
              {races.map((r, i) => <option key={r.round} value={i}>{r.race} {r.season}</option>)}
            </select></label>
        </div>
        <h2 aria-live="polite">{surname(name(top))} {changed || guess ? 'would win' : 'wins'} {pct(now[top])} of the time</h2>
        <p>{changed
          ? `${surname(name(top))} starts P${order.indexOf(top) + 1} on your grid.`
          : guess ? 'This is what our early forecast expects the grid to be. Qualifying decides the real one.' : 'This is the real grid. Now change it.'}</p>
        <ol className="odds small verdict">{ranked.slice(0, 8).map(i => {
          const swing = Math.round((now[i] - before[i]) * 100)
          return (
            <li key={id(i)}><div><span className="who"><Chip team={team(i)} />{surname(name(i))}</span><b>{pct(now[i])}</b><Bar value={now[i]} max={Math.max(now[top], 0.3)} colour={teams[team(i)]?.colour} />
              <span className={swing > 0 ? 'yes' : swing < 0 ? 'no' : ''}>{swing ? `${swing > 0 ? '+' : '−'}${Math.abs(swing)}` : ''}</span></div></li>
          )
        })}</ol>
        {!guess && <><h3>Why did they move?</h3>
          <Tabs label="Reason" value={why} pick={setWhy} options={[['quali', 'They qualified there'], ['penalty', 'Grid penalty']]} />
          <p className="hint">{why === 'quali' ? 'Moving a car also changes how fast it looked in qualifying.' : 'A car keeps its qualifying speed, so a fast one sent to the back can still climb.'}</p></>}
        <div className="row tools">
          <button className="button plain" onClick={() => { setOrder(start.map((_, i) => i)); setHeld(null) }}>Reset</button>
          <button className="button plain" onClick={() => setOrder(order.toReversed())}>Flip the grid</button>
          <button className="button plain" onClick={shuffle}>Shuffle</button>
          <button className="button plain" onClick={() => move(top, order.length - 1)}>Favourite to the back</button>
        </div>
        <p className="hint">This uses the ant farm's model, which stopped learning before {farm.season}. It can differ a little from our forecast pages.</p>
      </div>
      <Slots order={order} held={held} hold={setHeld} move={move} card={i => ({
        name: surname(name(i)), colour: teams[team(i)]?.colour ?? '#c4c8d0', number: drivers[id(i)]?.number, chance: pct(now[i]),
      })} />
    </div></div>
  )
}

/** A staggered starting grid. Drag a car, or select it and then select the place it should take. */
function Slots({ order, held, hold, move, card }: {
  order: number[]; held: number | null; hold: (who: number | null) => void; move: (who: number, to: number) => void
  card: (who: number) => { name: string; colour: string; number?: string | null; chance: string }
}) {
  const [ref, width] = useWidth()
  const [drag, setDrag] = useState<{ who: number; x: number; y: number } | null>(null)
  const grab = useRef<{ who: number; x: number; y: number; far: boolean } | null>(null)
  const w = width / 2
  const pitch = Math.min(118, w * 0.62)
  const spot = (i: number) => ({ x: (i % 2) * w, y: Math.floor(i / 2) * pitch + (i % 2) * pitch * 0.5 })
  const nearest = (x: number, y: number) => order.reduce((best, _, i) => {
    const far = (n: number) => Math.hypot(spot(n).x - x, spot(n).y - y)
    return far(i) < far(best) ? i : best
  }, 0)
  const height = Math.ceil(order.length / 2) * pitch + pitch * 0.5
  return (
    <div className="track slots"><div ref={ref} style={{ height: height || 1200, position: 'relative' }}>
      {width > 0 && order.map((_, i) => <span key={i} className="slot" style={{ left: spot(i).x + 6, top: spot(i).y + 4, width: w - 12, height: pitch * 0.62 }}><b>P{i + 1}</b></span>)}
      {/* Kept in a fixed order in the page, so cars glide to their new places. */}
      {width > 0 && order.toSorted((a, b) => a - b).map(who => {
        const place = order.indexOf(who), c = card(who)
        const at = drag?.who === who ? drag : spot(place)
        return (
          <button key={who} className={`racer ${drag?.who === who ? 'lifted' : ''}`} aria-pressed={held === who} aria-label={`${c.name}, starting P${place + 1}, ${c.chance}`}
            style={{ width: w, height: pitch, transform: `translate(${at.x}px, ${at.y}px)` }}
            onPointerDown={e => { grab.current = { who, x: e.clientX, y: e.clientY, far: false }; e.currentTarget.setPointerCapture(e.pointerId) }}
            onPointerMove={e => {
              const g = grab.current
              if (!g) return
              const [dx, dy] = [e.clientX - g.x, e.clientY - g.y]
              if (Math.hypot(dx, dy) > 6) g.far = true
              if (g.far) setDrag({ who, x: spot(place).x + dx, y: spot(place).y + dy })
            }}
            onPointerUp={() => { if (grab.current?.far && drag) { move(who, nearest(drag.x, drag.y)); hold(null) } setDrag(null); setTimeout(() => { grab.current = null }) }}
            onPointerCancel={() => { grab.current = null; setDrag(null) }}
            onClick={() => {
              if (grab.current?.far) return
              if (held === null) hold(who)
              else { if (held !== who) move(held, place); hold(null) }
            }}
            onKeyDown={e => {
              const step = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 }[e.key]
              if (step && place + step >= 0 && place + step < order.length) { e.preventDefault(); move(who, place + step) }
            }}>
            <Car colour={c.colour} number={c.number} /><span>{c.name} <b>{c.chance}</b></span>
          </button>
        )
      })}
    </div></div>
  )
}
