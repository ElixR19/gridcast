import { useEffect, useMemo, useRef, useState } from 'react'
import { fit, paintCar, paintCircuit } from './circuit'
import { pct, surname, useJson, useSite, type LapCar, type LapRace, type Race, type Track } from './data'
import { Head, Missing, Section, Waiting } from './pages'
import { Chip, DriverLink, Stat, Tabs, useWidth } from './parts'

export const TYRES: Record<string, [name: string, colour: string]> = {
  S: ['Soft', '#ff4b4b'], M: ['Medium', '#ffd36b'], H: ['Hard', '#f4f2ff'], I: ['Intermediate', '#46d17f'], W: ['Wet', '#4d8dff'], '?': ['Unknown', '#8f8bd0'],
}
const CAUTION = { SC: ['Safety car', '#ffb52e'], VSC: ['Virtual safety car', '#e3c14d'], RED: ['Race stopped', '#ff3b3b'] } as const
const Tyre = ({ kind }: { kind: string }) => <i className="tyre" style={{ borderColor: TYRES[kind][1] }} title={TYRES[kind][0]}>{kind}</i>

/** The race asked for, or the newest one. */
export function useLapRace(season?: number, round?: number) {
  const { replays } = useSite()
  const year = season && replays[season] ? season : Math.max(...Object.keys(replays).map(Number))
  const { data, failed } = useJson<LapRace[]>(`laps-${year}`)
  return { year, races: data, failed, race: data && (round ? data.find(r => r.round === round) : data.at(-1)) }
}

export function RacePicker({ page, year, races, race }: { page: string; year: number; races?: LapRace[]; race?: LapRace }) {
  const { replays } = useSite()
  return (
    <div className="pickers head-pick">
      <label className="pick">Season
        <select id={`${page}-season`} value={year} onChange={e => { location.hash = `${page}-${e.target.value}-${replays[e.target.value].at(-1)}` }}>
          {Object.keys(replays).reverse().map(y => <option key={y}>{y}</option>)}
        </select></label>
      <label className="pick">Race
        <select id={`${page}-race`} value={race?.round ?? ''} onChange={e => { location.hash = `${page}-${year}-${e.target.value}` }}>
          {races?.map(r => <option key={r.round} value={r.round}>{r.race}</option>)}
        </select></label>
    </div>
  )
}

export function Replay({ season, round }: { season?: number; round?: number }) {
  const { year, races, race, failed } = useLapRace(season, round)
  const { data: tracks } = useJson<Record<string, Track>>('tracks')
  if (races && !race) return <Missing />
  return (
    <>
      <Head title="Race replay" intro={race ? `${race.race} ${race.season}, rebuilt from every car's real lap times.` : undefined}><RacePicker page="replay" {...{ year, races, race }} /></Head>
      {race && tracks ? <Player key={`${race.season}-${race.round}`} race={race} track={tracks[race.circuit]} /> : <Waiting failed={failed} />}
    </>
  )
}

/* ---------- Where every car is at a moment in the race ---------- */

function where(car: LapCar, t: number) {
  let done = 0
  while (done < car.laps.length && car.laps[done] <= t) done++
  const slot = -(car.grid || 24) * 0.0035 // cars line up behind the start line
  if (done === car.laps.length) return { laps: done, lap: done ? done : slot, over: true }
  const from = done ? car.laps[done - 1] : 0
  const part = Math.max(0, (t - from) / (car.laps[done] - from))
  return { laps: done, lap: done ? done + part : slot + (1 - slot) * part, over: false }
}

type Moment = { t: number; lap: number; text: string; tone?: string }

/** Turn the timing into a commentary: lead changes, stops, retirements and safety cars. */
function commentary(race: LapRace): Moment[] {
  const out: Moment[] = []
  const lapAt = (t: number) => Math.max(1, ...race.cars.map(c => Math.min(where(c, t).laps + 1, c.laps.length || 1)))
  const laps = Math.max(...race.cars.map(c => c.laps.length))
  let lead = race.cars.find(c => c.grid === 1)
  if (lead) out.push({ t: 0, lap: 1, text: `Lights out. ${surname(lead.name)} starts first.` })
  for (let n = 1; n <= laps; n++) {
    const first = race.cars.filter(c => c.laps.length >= n).reduce((a, b) => (a.laps[n - 1] <= b.laps[n - 1] ? a : b))
    if (n === laps) out.push({ t: first.laps[n - 1], lap: n, text: first.finish === 1 ? `${surname(first.name)} wins the race.` : `${surname(first.name)} crosses the line first, but ${surname(race.cars.find(c => c.finish === 1)!.name)} is given the win.`, tone: 'yes' })
    else if (first !== lead) out.push({ t: first.laps[n - 1], lap: n, text: `${surname(first.name)} takes the lead.`, tone: 'front' })
    lead = first
  }
  for (const car of race.cars) {
    for (const [lap, still] of car.stops) {
      if (!car.laps[lap - 1]) continue
      const next = car.tyres.find(s => s[1] === lap + 1)
      out.push({ t: car.laps[lap - 1], lap, text: `${surname(car.name)} ${still || !next ? 'stops' : 'changes'}${next ? ` ${still ? 'for' : 'to'} ${TYRES[next[0]][0].toLowerCase()} tyres` : ''}${still ? `, ${still.toFixed(1)}s` : ''}.` })
    }
    if (car.status === 'Disqualified' && car.laps.length === laps) out.push({ t: car.laps[laps - 1] + 1, lap: laps, text: `${surname(car.name)} finishes but is later disqualified.`, tone: 'no' })
    else if (car.dnf) { const t = car.laps.at(-1) ?? 5; out.push({ t: t + 20, lap: car.laps.length + 1, text: `${surname(car.name)} is out.`, tone: 'no' }) }
  }
  for (const [kind, from, to] of race.cautions) {
    out.push({ t: from, lap: lapAt(from), text: `${CAUTION[kind][0]}.`, tone: 'warn' })
    if (to) out.push({ t: to, lap: lapAt(to), text: kind === 'RED' ? 'The race restarts.' : 'Racing again.', tone: 'warn' })
  }
  return out.sort((a, b) => a.t - b.t)
}

function Player({ race, track }: { race: LapRace; track?: Track }) {
  const { teams } = useSite()
  const [ref, width] = useWidth()
  const ground = useRef<HTMLCanvasElement>(null), names = useRef<HTMLCanvasElement>(null)
  const clock = useRef(0)
  const [now, setNow] = useState(0)
  const [playing, setPlaying] = useState(() => !matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [speed, setSpeed] = useState(60)
  const [follow, setFollow] = useState<string | null>(null)
  const end = Math.max(...race.cars.flatMap(c => c.laps.at(-1) ?? 0)) + 4
  const laps = Math.max(...race.cars.map(c => c.laps.length))
  const feed = useMemo(() => commentary(race), [race])
  const height = width < 520 ? 300 : 470
  const shape = track?.shape
  const live = useRef({ playing, speed, follow })
  live.current = { playing, speed, follow }

  useEffect(() => {
    if (!width || !shape) return
    const S = width < 520 ? 2 : 3
    const el = ground.current!, over = names.current!, dpr = Math.min(2, devicePixelRatio)
    el.width = Math.ceil(width / S); el.height = Math.ceil(height / S)
    over.width = width * dpr; over.height = height * dpr
    const plan = fit(shape, el.width, el.height, 14)
    const back = document.createElement('canvas')
    back.width = el.width; back.height = el.height
    paintCircuit(back.getContext('2d')!, plan, width < 520 ? 5 : 6, false)
    const c = el.getContext('2d')!, w = over.getContext('2d')!
    let frame = 0, last = performance.now(), told = 0
    const loop = (time: number) => {
      const dt = Math.min(0.1, (time - last) / 1000)
      last = time
      const { playing, speed, follow } = live.current
      if (playing) {
        // Nobody wants to watch half an hour of parked cars.
        const stopped = race.cautions.some(([k, from, to]) => k === 'RED' && clock.current > from + 60 && clock.current < to - 30)
        clock.current = Math.min(end, clock.current + dt * (stopped ? Math.max(speed, 900) : speed))
        if (clock.current >= end) setPlaying(false)
      }
      const t = clock.current
      c.drawImage(back, 0, 0)
      w.setTransform(dpr, 0, 0, dpr, 0, 0)
      w.clearRect(0, 0, width, height)
      w.font = `${width < 520 ? 15 : 19}px "Jersey 15"`
      const order = ranking(race, t)
      for (const { car, spot } of order.toReversed()) {
        if (spot.over && (car.dnf || t > (car.laps.at(-1) ?? 0) + 3)) continue
        const [x, y, dx, dy] = plan.at(spot.lap + 1)
        const chosen = car.id === follow
        paintCar(c, x, y, dx, dy, teams[car.team]?.colour ?? '#c4c8d0', chosen)
        if (chosen || order[0].car === car) {
          const text = car.code
          w.lineWidth = 5; w.strokeStyle = '#0b0920'; w.fillStyle = chosen ? '#ffd36b' : '#ffffff'
          w.strokeText(text, x * S + 12, y * S - 8); w.fillText(text, x * S + 12, y * S - 8)
        }
      }
      if (time - told > 200 || t >= end) { told = time; setNow(t) }
      frame = requestAnimationFrame(loop)
    }
    frame = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(frame)
  }, [race, shape, width, height, end])

  const order = ranking(race, now)
  const caution = race.cautions.find(([, from, to]) => now >= from && now <= to)
  const said = feed.filter(m => m.t <= now)
  const seek = (t: number) => { clock.current = t; setNow(t) }
  const leader = order[0].car
  return (
    <>
      <div className="band"><div className="wrap panel pink">
        <div className="stage">
          <div>
            <div className="screen" ref={ref} style={{ height }}>
              <canvas ref={ground} aria-hidden="true" /><canvas ref={names} aria-hidden="true" />
              {!shape && <p className="none">There is no map for this circuit yet.</p>}
              <span className="depth" style={{ top: 8 }}>Lap {Math.min(laps, order[0].spot.laps + 1)} of {laps}</span>
              {caution && <span className="depth flag" style={{ background: CAUTION[caution[0]][1] }}>{CAUTION[caution[0]][0]}</span>}
            </div>
            <div className="scrub">
              <div className="marks" aria-hidden="true">{race.cautions.map(([k, a, b]) => <i key={a} style={{ left: `${(a / end) * 100}%`, width: `${Math.max(0.4, ((b - a) / end) * 100)}%`, background: CAUTION[k][1] }} />)}</div>
              <input id="replay-time" type="range" min="0" max={end} step="1" value={now} aria-label="Race time" aria-valuetext={`Lap ${order[0].spot.laps + 1}`} onChange={e => seek(Number(e.target.value))} />
            </div>
            <div className="row">
              <button className="button" onClick={() => { if (now >= end) seek(0); setPlaying(!playing) }}>{playing ? 'Pause' : now >= end ? 'Again' : 'Play'}</button>
              <Tabs label="Speed" value={speed} pick={setSpeed} options={[[20, 'Slow'], [60, 'Normal'], [180, 'Fast']]} />
            </div>
            <ol className="feed" aria-label="Commentary">{said.slice(-5).reverse().map(m => <li key={`${m.t}${m.text}`} className={m.tone}><b>Lap {m.lap}</b> {m.text}</li>)}</ol>
          </div>
          <ol className="board" style={{ height: race.cars.length * 30 }} aria-label="Running order">
            {race.cars.map(car => {
              const place = order.findIndex(o => o.car === car), { spot } = order[place]
              const out = car.dnf && spot.over
              const pit = car.stops.some(([lap]) => car.laps[lap - 1] && now > car.laps[lap - 1] - 4 && now < car.laps[lap - 1] + 22)
              const tyre = car.tyres.findLast(s => s[1] <= spot.laps + 1)?.[0]
              const behind = leader.laps.length > spot.laps && spot.laps ? car.laps[spot.laps - 1] - leader.laps[spot.laps - 1] : car.laps[spot.laps - 1] - (leader.laps[spot.laps - 1] ?? 0)
              const gap = out ? 'Out' : pit ? 'Pit' : place === 0 ? 'Leads' : !spot.laps ? '' : order[0].spot.laps - spot.laps > 1 ? `+${order[0].spot.laps - spot.laps} laps` : `+${behind.toFixed(1)}`
              return (
                <li key={car.id} className={out ? 'gone' : ''} style={{ transform: `translateY(${place * 30}px)` }}>
                  <button aria-pressed={follow === car.id} onClick={() => setFollow(follow === car.id ? null : car.id)}>
                    <b>{place + 1}</b><Chip team={car.team} /><span>{surname(car.name)}</span>{tyre ? <Tyre kind={tyre} /> : <i />}<em>{gap}</em>
                  </button>
                </li>
              )
            })}
          </ol>
        </div>
        <p className="hint">Positions are exact at the end of each lap and estimated in between. Select a driver to follow them.{race.cautions.some(c => c[0] === 'RED') && ' Long stoppages are skipped.'}</p>
      </div></div>
      <Section title="The race in one picture" intro="Each line is a driver's place at the end of every lap. The names on the right are the final result, after any penalties."><LapChart race={race} follow={follow} pick={setFollow} /></Section>
      <Section tone="violet" title="Before you go"><p><a href={`#tyres-${race.season}-${race.round}`}>See everyone's tyre strategy</a> or <a href={`#race-${race.season}-${race.round}`}>what our model predicted</a>.</p></Section>
    </>
  )
}

function ranking(race: LapRace, t: number) {
  const spots = race.cars.map(car => ({ car, spot: where(car, t) }))
  const score = ({ car, spot }: (typeof spots)[0]) => (spot.over && !car.dnf ? spot.laps + 0.01 - car.laps.at(-1)! * 1e-6 : spot.over && car.dnf ? spot.laps - 100 : spot.lap)
  return spots.sort((a, b) => score(b) - score(a) || a.car.finish - b.car.finish)
}

function LapChart({ race, follow, pick }: { race: LapRace; follow: string | null; pick: (id: string | null) => void }) {
  const { teams } = useSite()
  const [ref, width] = useWidth()
  const laps = Math.max(...race.cars.map(c => c.laps.length))
  const lines = useMemo(() => {
    const places = new Map(race.cars.map(c => [c.id, [c.grid || race.cars.length]]))
    for (let n = 1; n <= laps; n++) {
      race.cars.filter(c => c.laps.length >= n).sort((a, b) => a.laps[n - 1] - b.laps[n - 1]).forEach((c, i) => places.get(c.id)!.push(i + 1))
    }
    return places
  }, [race, laps])
  const height = race.cars.length * 21 + 34
  const x = (n: number) => 46 + (n / laps) * (width - 46 - 54), y = (p: number) => p * 21
  const seen = new Set<string>()
  return (
    <div className="chart" ref={ref}>{width > 0 && (
      <svg width={width} height={height} role="img" aria-label={`Lap chart. ${race.cars[0].name} won from P${race.cars[0].grid}.`}>
        {race.cars.map(car => {
          const dashed = seen.has(car.team); seen.add(car.team)
          const places = lines.get(car.id)!, faded = follow && follow !== car.id
          const end = places.length - 1
          return (
            <g key={car.id} opacity={faded ? 0.18 : 1} onClick={() => pick(follow === car.id ? null : car.id)} style={{ cursor: 'pointer' }}>
              <polyline points={places.map((p, n) => `${x(n)},${y(p)}`).join(' ')} fill="none" stroke="transparent" strokeWidth="12" />
              <polyline points={places.map((p, n) => `${x(n)},${y(p)}`).join(' ')} fill="none" stroke={teams[car.team]?.colour} strokeWidth={follow === car.id ? 5 : 3} strokeDasharray={dashed ? '7 4' : undefined} />
              <text x="38" y={y(places[0]) + 5} textAnchor="end" className="end">{car.code}</text>
              {car.dnf ? <text x={x(end) + 6} y={y(places[end]) + 6} className="cross-out">✕</text> : <text x={width - 46} y={y(car.finish) + 5} className="end">{car.code}</text>}
            </g>
          )
        })}
        <text x="46" y={height - 6}>Start</text><text x={x(laps)} y={height - 6} textAnchor="end">Lap {laps}</text>
      </svg>)}
    </div>
  )
}

/* ---------- Tyre wall ---------- */

export function TyreWall({ season, round }: { season?: number; round?: number }) {
  const { year, races, race, failed } = useLapRace(season, round)
  if (races && !race) return <Missing />
  return (
    <>
      <Head title="Tyre wall" intro={race && `${race.race} ${race.season}. Every set of tyres, every stop, and who gained from it.`}><RacePicker page="tyres" {...{ year, races, race }} /></Head>
      {race ? <Wall race={race} /> : <Waiting failed={failed} />}
    </>
  )
}

function Wall({ race }: { race: LapRace }) {
  const { data } = useJson<Race[]>(`races-${race.season}`)
  const laps = Math.max(...race.cars.map(c => c.laps.length))
  const finished = race.cars.filter(c => !c.dnf && c.tyres.length)
  const plan = (c: LapCar) => c.tyres.map(t => t[0]).join('')
  const spell = (p: string) => [...p].map(t => TYRES[t][0]).join(', ')
  const winner = race.cars[0]
  const stops = race.cars.flatMap(c => c.stops.filter(s => s[1]).map(s => ({ car: c, lap: s[0], time: s[1]! })))
  const quick = stops.length ? stops.reduce((a, b) => (b.time < a.time ? b : a)) : null
  const counts = Map.groupBy(finished, plan)
  const common = [...counts].sort((a, b) => b[1].length - a[1].length)[0]
  const longest = race.cars.flatMap(c => c.tyres.map(t => ({ car: c, tyre: t[0], laps: t[2] - t[1] + 1 }))).reduce((a, b) => (b.laps > a.laps ? b : a), { car: winner, tyre: '?', laps: 0 })
  const groups = [...Map.groupBy(finished.filter(c => c.grid), c => c.tyres.length - 1)].sort((a, b) => a[0] - b[0])
    .map(([n, cars]) => ({ n, cars, gain: cars.reduce((sum, c) => sum + c.grid - c.finish, 0) / cars.length }))
  const lapOf = (t: number) => winner.laps.filter(e => e <= t).length
  const model = data?.find(r => r.round === race.round)?.drivers.find(d => d.id === winner.id)?.win
  return (
    <>
      <div className="band"><div className="wrap panel">
        <h2>{surname(winner.name)} won with {spell(plan(winner)).toLowerCase()}</h2>
        <div className="stats">
          {quick && <Stat value={`${quick.time.toFixed(1)}s`} label={`fastest stop, ${surname(quick.car.name)} on lap ${quick.lap}`} />}
          <Stat value={stops.length} label="stops in the race" />
          {common && <Stat value={common[1].length} label={`drivers ran ${spell(common[0]).toLowerCase()}, the most popular plan`} />}
          <Stat value={longest.laps} label={`laps on one set of ${TYRES[longest.tyre][0].toLowerCase()} tyres by ${surname(longest.car.name)}`} />
        </div>
        <ul className="key">{['S', 'M', 'H', 'I', 'W'].filter(k => race.cars.some(c => c.tyres.some(t => t[0] === k))).map(k => <li key={k}><i style={{ background: TYRES[k][1] }} />{TYRES[k][0]}</li>)}
          {race.cautions.length > 0 && <li><i className="hatch" />Safety car or stoppage</li>}</ul>
        <ol className="wall">{race.cars.map(c => (
          <li key={c.id}>
            <span className="pos">{c.dnf ? 'Out' : c.finish}</span><DriverLink id={c.id} name={surname(c.name)} team={c.team} />
            <span className="stints">
              {race.cautions.map(([k, a, b]) => <u key={a} className="hatch" title={CAUTION[k][0]} style={{ left: `${(lapOf(a) / laps) * 100}%`, width: `${Math.max(1, ((lapOf(b) - lapOf(a) + 1) / laps) * 100)}%` }} />)}
              {c.tyres.map(([k, from, to, age]) => {
                const last = Math.min(to, Math.max(from, c.laps.length))
                return <i key={from} title={`${TYRES[k][0]}, laps ${from} to ${last}${age ? `, already ${age} laps old` : ''}`} style={{ left: `${((from - 1) / laps) * 100}%`, width: `${((last - from + 1) / laps) * 100}%`, background: TYRES[k][1] }}>{last - from > laps * 0.09 ? last - from + 1 : ''}</i>
              })}
            </span>
            <span className={`gain ${c.dnf || !c.grid ? '' : c.grid > c.finish ? 'yes' : c.grid < c.finish ? 'no' : ''}`}>{c.dnf || !c.grid ? '' : c.grid === c.finish ? '0' : `${c.grid > c.finish ? '+' : '−'}${Math.abs(c.grid - c.finish)}`}</span>
          </li>
        ))}</ol>
        <p className="hint">Numbers on the bars are laps on that set. The last column is places gained or lost since the start.</p>
      </div></div>
      <Section tone="green" title="Did it work?" intro="Average places gained by drivers who finished, by number of stops. A small group can swing a lot.">
        <div className="stats">{groups.map(g => <Stat key={g.n} value={`${g.gain > 0 ? '+' : g.gain < 0 ? '−' : ''}${Math.abs(g.gain).toFixed(1)}`} label={`places with ${g.n || 'no'} ${g.n === 1 ? 'stop' : 'stops'}, ${g.cars.length} ${g.cars.length === 1 ? 'driver' : 'drivers'}`} />)}</div>
        <p>{race.weather.track !== null && `The track was ${race.weather.track}°C${race.weather.rain ? ' and it rained' : ''}. `}{model !== undefined && `Our model gave ${surname(winner.name)} a ${pct(model)} chance after qualifying. `}
          <a href={`#replay-${race.season}-${race.round}`}>Watch the replay</a></p>
      </Section>
    </>
  )
}
