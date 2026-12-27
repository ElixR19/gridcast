import { useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { HIDDEN_1, HIDDEN_2, MEMORY, type Farm } from './brain'
import { CLUES, clueText, question } from './clues'
import { code, pct, surname, useJson, useSite } from './data'
import { layout, Painter, type Layout } from './farm-draw'
import { Sim, type Colony, type Point, type Run } from './farm-sim'
import { Head, Section, Waiting } from './pages'
import { Icon } from './pixels'
import { Bar, Tabs, useWidth } from './parts'

const signed = (v: number, digits = 2) => {
  const size = Math.abs(v).toFixed(digits)
  return Number(size) === 0 ? size : `${v < 0 ? '−' : '+'}${size}`
}
type Spot = { row: number; at: number }

export function AntFarm() {
  const { data, failed } = useJson<Farm>('colony')
  return (
    <>
      <Head title="Inside the model" intro="Every ant is a driver carrying real race data. Follow them down to see how a prediction gets made." />
      {data ? <Tank farm={data} /> : <Waiting failed={failed} />}
      <Glossary />
    </>
  )
}

function Tank({ farm }: { farm: Farm }) {
  const { teams } = useSite()
  const [, beat] = useReducer((n: number) => n + 1, 0)
  const sim = useMemo(() => new Sim(farm, beat), [farm])
  const [ref, width] = useWidth()
  const canvas = useRef<HTMLCanvasElement>(null)
  const [spot, setSpot] = useState<Spot | null>(null)
  const plan = useMemo(() => (width ? layout(sim, width) : null), [sim, sim.colony, width])
  const colours = sim.race.rows.map(r => teams[farm.teams[r[1]][0]]?.colour ?? '#c4c8d0')
  const scene = useRef({ plan, colours })
  scene.current = { plan, colours }

  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { sim.playing = false; beat() }
    const painter = new Painter(canvas.current!)
    let frame = 0, last = performance.now(), seen = true
    const watch = new IntersectionObserver(([e]) => { seen = e.isIntersecting })
    watch.observe(canvas.current!)
    const loop = (now: number) => {
      const dt = (now - last) / 1000
      last = now
      const { plan, colours } = scene.current
      if (seen && plan) {
        sim.tick(dt)
        // The race can change inside tick, one frame before React hears about it.
        if (colours.length === sim.race.rows.length) painter.paint(sim, plan, colours, Math.min(dt, 0.1))
      }
      frame = requestAnimationFrame(loop)
    }
    frame = requestAnimationFrame(loop)
    return () => { cancelAnimationFrame(frame); watch.disconnect() }
  }, [sim])

  const go = (colony: Colony, run: Run) => { setSpot(null); sim.start(colony, run) }
  const ended = sim.phase === 'end'
  const driver = farm.drivers[sim.race.rows[sim.focus][0]][1]

  return (
    <>
      <div className="band"><div className="wrap panel gold tank">
        <div className="controls">
          <Tabs label="Colony" value={sim.colony} pick={c => go(c, sim.run)} options={[['trees', 'Tree colony'], ['net', 'Neural network colony']]} />
          <Tabs label="Run" value={sim.run} pick={r => go(sim.colony, r)} options={[['train', 'Training'], ['test', 'Test']]} />
        </div>
        <p className="intro">{sim.colony === 'trees'
          ? 'This is the kind of model our race predictions use after qualifying: 300 tiny question trees that add up their answers.'
          : 'This small network has real layers and embeddings, and it trains live in your browser. It is here to learn from and does not make our predictions.'}</p>

        <div className="glass" ref={ref} style={{ height: plan?.height ?? 740 }}>
          <canvas ref={canvas} aria-hidden="true" />
          {plan && <Labels sim={sim} plan={plan} spot={spot} pick={setSpot} />}
        </div>

        <div className="say">
          <p>{narrate(sim, driver)}</p>
          <div className="row">
            {ended
              ? <button className="button" onClick={() => go(sim.colony, sim.run === 'train' ? 'test' : 'train')}>{sim.run === 'train' ? 'Now test it on unseen races' : 'Train it again'}</button>
              : <button className="button" onClick={() => { sim.playing = !sim.playing; beat() }}>{sim.playing ? 'Pause' : 'Play'}</button>}
            {!ended && <button className="button plain" onClick={() => { sim.step(); beat() }}>Next step</button>}
            <Tabs label="Speed" value={sim.speed} pick={v => { sim.speed = v; beat() }} options={[[0.5, 'Slow'], [1, 'Normal'], [3, 'Fast']]} />
          </div>
        </div>

        <div className="pickers">
          <label className="pick">Follow a driver
            <select id="farm-driver" value={sim.focus} onChange={e => sim.follow(Number(e.target.value))}>
              {sim.race.rows.map((r, i) => <option key={r[0]} value={i}>{farm.drivers[r[0]][1]}</option>)}
            </select></label>
          {sim.run === 'test' && <label className="pick">Test race
            <select id="farm-race" value={sim.unseen.indexOf(sim.race)} onChange={e => sim.open(Number(e.target.value))}>
              {sim.unseen.map((r, i) => <option key={r.round} value={i}>{r.race} {r.season}</option>)}
            </select></label>}
        </div>
        <Inspect sim={sim} spot={spot} driver={driver} />
        <ul className="key">
          <li><i style={{ background: '#1a5a44' }} />{sim.colony === 'net' ? 'Tunnel that passes a signal on' : "Answer that raises a driver's score"}</li>
          <li><i style={{ background: '#6b2240' }} />{sim.colony === 'net' ? 'Tunnel that flips it' : 'Answer that lowers it'}</li>
          <li><i style={{ background: '#ffb52e' }} />Chamber lit up by the driver you follow</li>
          {sim.run === 'train' && <li><i style={{ background: '#ff6f9f' }} />Ants carrying mistakes back up</li>}
        </ul>
      </div></div>

      <div className="band"><div className="wrap pair">
        <div className="panel">
          {sim.run === 'train' ? <Learning sim={sim} /> : <Tested sim={sim} />}
        </div>
        <div className="panel violet">{sim.colony === 'net' ? <Memory sim={sim} /> : <Asked sim={sim} />}</div>
      </div></div>
    </>
  )
}

/* ---------- Words under the glass ---------- */

function narrate(sim: Sim, driver: string) {
  const { farm, race, phase, colony, run } = sim
  const row = race.rows[sim.focus]
  const who = surname(driver)
  const title = `${race.race} ${race.season}`
  const winner = surname(farm.drivers[race.rows.find(r => r[2] === 1)![0]][1])
  const chances = sim.chances()
  const pick = chances && surname(farm.drivers[race.rows[chances.indexOf(Math.max(...chances))][0]][1])
  const chanceOfWinner = chances && chances[race.rows.findIndex(r => r[2] === 1)]

  if (phase === 'end') {
    if (run === 'test') return `That's every ${farm.season} race. The model had seen none of them before, and it picked ${[...sim.results[colony].values()].filter(Boolean).length} of ${sim.results[colony].size} winners.`
    return colony === 'trees'
      ? `All ${sim.total} trees are dug, from ${sim.past.length} races. Now see how it does on races it has never seen.`
      : `It has studied all ${sim.past.length} past races 40 times each. Now see how it does on races it has never seen.`
  }
  if (phase === 'answer') {
    if (run === 'test') return pick === winner
      ? `${winner} won the ${title}, and that was the model's pick with a ${pct(chanceOfWinner!)} chance.`
      : `${winner} won the ${title}. The model gave them ${pct(chanceOfWinner!)} and picked ${pick} instead.`
    return `The real winner of the ${title} was ${winner}. The model gave them ${pct(chanceOfWinner!)}, so there is something to learn from.`
  }
  if (!sim.slow && run === 'train') return colony === 'trees'
    ? `Tree ${Math.min(sim.done + 1, sim.total)} of ${sim.total}. Each new tree is dug to fix what the trees before it still get wrong.`
    : `Lesson ${sim.done.toLocaleString('en-GB')} of ${sim.total.toLocaleString('en-GB')}. Each lesson is 8 races, and the tunnels that helped get wider.`
  if (phase === 'up') return colony === 'trees'
    ? "The mistakes go back up. The next tree gets dug where it fixes them best."
    : 'The mistakes travel back up through every layer. Each tunnel gets a little wider or narrower to make them smaller next time.'

  const at = Math.min(Math.floor(sim.wave), sim.segments - 1)
  const clue = (id: string) => clueText(row, farm.clues.indexOf(id), farm.clues)
  if (at === 0) return `${title}. ${race.rows.length} drivers carry their facts underground. ${who} starts ${clue('grid')}.`
  if (colony === 'net') {
    if (at === 1) return `The facts become numbers and flow into the first layer. Two chambers hold the network's own memory of ${who} and the team.`
    if (at === 2) return 'Each chamber in the first layer mixes the facts in its own way. The second layer mixes those mixes.'
    return 'The second layer adds up to one score per driver. The scores are turned into chances that total 100%.'
  }
  if (!sim.slow) return `Tree ${sim.done} of ${sim.total}. Every tree nudges each driver's score up or down, and the heaps at the bottom show the total so far.`
  const tree = farm.trees[sim.tree]
  if (at === 1 || typeof tree === 'number') return `Tree ${sim.tree + 1} asks its first question: ${question(tree, farm.clues)} Yes goes left, no goes right.`
  const side = tree[sim.routes[sim.focus][2] ? 3 : 2]
  if (at === 2) return `${who} goes ${sim.routes[sim.focus][2] ? 'right' : 'left'} and gets a second question: ${question(side, farm.clues)}`
  const v = sim.leaf(sim.tree, row)
  return `${who} ends up in a chamber worth ${signed(v, 3)}. One tree says very little, but ${sim.total} of them add up.`
}

function Labels({ sim, plan, spot, pick }: { sim: Sim; plan: Layout; spot: Spot | null; pick: (s: Spot) => void }) {
  const { farm, race } = sim
  const phone = plan.width < 640
  const row = race.rows[sim.focus]
  const tree = farm.trees[sim.tree]
  const pass = sim.colony === 'net' ? sim.net.forward(row) : null
  const text = (r: number, i: number): [string, string?] => {
    if (r === 0) {
      if (i >= farm.clues.length) return i === farm.clues.length ? [phone ? 'Who' : 'Driver', phone ? '' : 'memory'] : ['Team', phone ? '' : 'memory']
      return [CLUES[farm.clues[i]].short, phone ? '' : clueText(row, i, farm.clues)]
    }
    if (pass) {
      return [(r === 1 ? pass.h1 : pass.h2)[i].toFixed(1).replace('-', '−')]
    }
    if (typeof tree === 'number') return ['']
    if (r === 1) return [question(tree, farm.clues)]
    const side = tree[i >> (r === 3 ? 1 : 0) ? 3 : 2]
    if (r === 2) return [question(side, farm.clues)]
    const end = typeof side === 'number' ? (i % 2 ? '' : side) : side[i % 2 ? 3 : 2]
    return [typeof end === 'number' ? signed(end, 3) : '']
  }
  const place = (b: { x: number; y: number; w: number; h: number }) => ({ left: b.x - b.w / 2, top: b.y - b.h / 2, width: b.w, height: b.h })
  const names = sim.colony === 'trees' ? ['Clues', 'First question', 'Second question', 'Answer'] : ['Clues and embeddings', 'Layer 1', 'Layer 2']
  const slot = plan.pantry.w / race.rows.length
  const chances = sim.chances()
  return (
    <>
      <span className="depth" style={{ top: 8 }}>{race.race} {race.season}</span>
      {plan.rows.map((boxes, r) => {
        const y = boxes[0].y - boxes[0].h / 2 - (phone ? 20 : 24)
        return <span key={names[r]} className="depth" style={{ top: y, left: plan.cells.length && r === 1 ? boxes[0].x - boxes[0].w / 2 : undefined }}>{names[r]}</span>
      })}
      {plan.cells.length > 0 && <span className="depth" style={{ top: plan.cells[0].y - (phone ? 20 : 24) }}>{sim.run === 'train' ? 'Trees dug' : 'Trees used'}: {sim.done}</span>}
      {plan.rows.map((boxes, r) => boxes.map((b, i) => {
        const [main, sub] = text(r, i)
        return (
          <button key={`${sim.colony}${r}-${i}`} className={`chamber ${r === 0 ? 'clue' : ''}`} style={place(b)} aria-pressed={spot?.row === r && spot.at === i} onClick={() => pick({ row: r, at: i })}>
            <b>{main}</b>{sub && <span>{sub}</span>}
          </button>
        )
      }))}
      <span className="depth" style={{ top: plan.pantry.y - plan.pantry.h / 2 - (phone ? 20 : 24) }}>Chance of winning</span>
      {race.rows.map((r, i) => (
        <button key={r[0]} className="heap" aria-pressed={i === sim.focus} aria-label={`${code(farm.drivers[r[0]][1])}, follow ${farm.drivers[r[0]][1]}`} onClick={() => sim.follow(i)}
          style={{ left: plan.pantry.x - plan.pantry.w / 2 + slot * i, width: slot, top: plan.pantry.y - plan.pantry.h / 2, height: plan.pantry.h }}>
          <span>{code(farm.drivers[r[0]][1])}</span>
          {!phone && chances && chances[i] >= 0.05 && <em>{pct(chances[i])}</em>}
        </button>
      ))}
    </>
  )
}

function Inspect({ sim, spot, driver }: { sim: Sim; spot: Spot | null; driver: string }) {
  const { farm, race, colony } = sim
  const row = race.rows[sim.focus]
  const who = surname(driver)
  if (!spot) return <p className="inspect">Select any chamber to find out what it does.</p>
  let title = '', body = ''
  if (spot.row === 0 && spot.at < farm.clues.length) {
    const c = CLUES[farm.clues[spot.at]]
    title = c.name
    body = `${c.about} For ${who} here: ${clueText(row, spot.at, farm.clues)}.`
  } else if (colony === 'net') {
    const { x, h1, h2 } = sim.net.forward(row)
    const inputs = [...farm.clues.map(c => CLUES[c].name.toLowerCase()), 'driver memory', 'driver memory', 'team memory', 'team memory']
    if (spot.row === 0) {
      const team = spot.at > farm.clues.length
      const at = farm.clues.length + (team ? MEMORY : 0)
      title = team ? 'Team embedding' : 'Driver embedding'
      body = `Two numbers the network made up by itself to remember ${team ? farm.teams[row[1]][1] : who}: ${signed(x[at])} and ${signed(x[at + 1])}. They started at random.${x[at] === 0 && x[at + 1] === 0 ? ` They are zero because it has never studied ${team ? 'this team' : who}.` : ''}`
    } else {
      const first = spot.row === 1
      const weights = first
        ? Array.from({ length: sim.net.inputs }, (_, i) => [inputs[i], sim.net.w1.value[i * HIDDEN_1 + spot.at]] as const)
        : Array.from({ length: HIDDEN_1 }, (_, i) => [`layer 1 chamber ${i + 1}`, sim.net.w2.value[i * HIDDEN_2 + spot.at]] as const)
      const top = weights.toSorted((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 2)
      const v = (first ? h1 : h2)[spot.at]
      title = `Layer ${spot.row}, chamber ${spot.at + 1}`
      body = `It listens most to ${top.map(([n, w]) => `${n} (${signed(w)})`).join(' and ')}. For ${who} it reads ${signed(v)}, on a scale from −1 to +1. Nobody told it what to look for.`
    }
  } else {
    const tree = farm.trees[sim.tree]
    title = ['', `Tree ${sim.tree + 1}, first question`, `Tree ${sim.tree + 1}, second question`, `Tree ${sim.tree + 1}, answer`][spot.row]
    if (spot.row === 3) body = 'Everyone who lands here gets this added to their score. Above zero helps, below zero hurts.'
    else if (typeof tree !== 'number') body = `${question(spot.row === 1 ? tree : tree[spot.at ? 3 : 2], farm.clues)} Training tried every clue and every cut-off, and kept the question that fixed the most mistakes.`
  }
  return <p className="inspect" aria-live="polite"><b>{title}</b> {body}</p>
}

/* ---------- Panels ---------- */

function Learning({ sim }: { sim: Sim }) {
  const points = sim.curves[sim.colony]
  const now = points.at(-1)
  return (
    <>
      <h2>Is it learning?</h2>
      <p>This is how surprised the model is by the real winners. Lower is better.</p>
      <Curve points={points} total={sim.total} />
      <ul className="key">
        <li><i style={{ background: 'var(--cyan)' }} />Races it studies{now && `: ${now[1].toFixed(2)}`}</li>
        <li><i style={{ background: 'var(--gold)' }} />{sim.farm.season} races it never sees{now && `: ${now[2].toFixed(2)}`}</li>
      </ul>
      <p>If the blue line keeps falling while the yellow one rises, the model is memorising old races instead of learning. That is called overfitting.</p>
    </>
  )
}

function Curve({ points, total }: { points: Point[]; total: number }) {
  const [ref, width] = useWidth()
  const height = 220, left = 34, bottom = 24
  const x = (v: number) => left + (v / total) * (width - left - 6)
  const y = (v: number) => 8 + (1 - Math.min(v, 3.2) / 3.2) * (height - bottom - 8)
  const line = (n: 1 | 2) => points.map(p => `${x(p[0])},${y(p[n])}`).join(' ')
  return (
    <div className="chart" ref={ref}>{width > 0 && (
      <svg width={width} height={height} role="img" aria-label={points.length ? `Surprise fell from ${points[0][2].toFixed(2)} to ${points.at(-1)![2].toFixed(2)} on unseen races` : 'Learning curve'}>
        {[0, 1, 2, 3].map(v => <g key={v}><line className="rule" x1={left} x2={width} y1={y(v)} y2={y(v)} /><text x={left - 8} y={y(v) + 5} textAnchor="end">{v}</text></g>)}
        <text x={left} y={height - 4}>Start</text><text x={width - 4} y={height - 4} textAnchor="end">Fully trained</text>
        {([[1, 'var(--cyan)'], [2, 'var(--gold)']] as const).map(([n, c]) => <polyline key={n} points={line(n)} fill="none" stroke={c} strokeWidth="4" shapeRendering="crispEdges" />)}
      </svg>)}
    </div>
  )
}

function Tested({ sim }: { sim: Sim }) {
  const { circuits } = useSite()
  const { data } = useJson<{ circuit: string; round: number }[]>(`races-${sim.farm.season}`)
  const results = sim.results[sim.colony]
  const right = [...results.values()].filter(Boolean).length
  return (
    <>
      <h2>{results.size ? `${right} of ${results.size} winners so far` : `The ${sim.farm.season} test`}</h2>
      <p>The model finished learning before {sim.farm.season} began. These races are its exam, and it never got to peek.</p>
      <ol className="calls">{sim.unseen.map((r, i) => {
        const hit = results.get(i)
        const name = data?.find(d => d.round === r.round)?.circuit
        return <li key={r.round}><button className={hit === undefined ? 'todo' : hit ? 'hit' : ''} aria-current={sim.race === r ? 'true' : undefined} onClick={() => sim.open(i)}>
          {hit === undefined ? <b>?</b> : <Icon name={hit ? 'yes' : 'no'} />}<span>{name ? circuits[name].short.replace('the ', '') : r.race}</span></button></li>
      })}</ol>
      <p>Our <a href="#scorecard">scorecard</a> can differ a little, because the real model studies again before every race.</p>
    </>
  )
}

/** The network's private map of drivers. Only this season's drivers are named. */
function Memory({ sim }: { sim: Sim }) {
  const { teams } = useSite()
  const [ref, width] = useWidth()
  const { farm, net } = sim
  const now = new Map(sim.unseen.flatMap(r => r.rows.map(row => [row[0], row[1]] as const)))
  const values = net.drivers.value
  const reach = [0, 1].map(m => Math.max(0.4, ...farm.drivers.map((_, i) => Math.abs(values[i * MEMORY + m]))) * 1.12)
  const height = 340
  const x = (v: number) => width / 2 + (v / reach[0]) * (width / 2 - 24)
  const y = (v: number) => height / 2 - (v / reach[1]) * (height / 2 - 14)
  const dots = farm.drivers.map(([id, name], i) => ({ id, name, px: x(values[i * MEMORY]), py: y(values[i * MEMORY + 1]), team: now.get(i) }))
  // Leave out a name when it would sit on top of another one.
  const placed: { px: number; py: number }[] = []
  const named = new Set(dots.filter(d => d.team !== undefined).filter(d => {
    if (placed.some(p => Math.abs(p.px - d.px) < 62 && Math.abs(p.py - d.py) < 16)) return false
    placed.push(d)
    return true
  }).map(d => d.id))
  return (
    <>
      <h2>What it remembers about drivers</h2>
      <p>The network gives every driver two numbers. Plotted as a map, they start scattered. Drivers it ends up treating alike drift together.</p>
      <div className="map" ref={ref}>{width > 0 && (
        <svg width={width} height={height} role="img" aria-label="Map of driver embeddings">
          <line className="rule" x1="0" x2={width} y1={height / 2} y2={height / 2} /><line className="rule" x1={width / 2} x2={width / 2} y1="0" y2={height} />
          {dots.toSorted((a, b) => Number(a.team !== undefined) - Number(b.team !== undefined)).map(d => (
            <g key={d.id} transform={`translate(${Math.round(d.px)} ${Math.round(d.py)})`}>
              <title>{d.name}</title>
              <rect x="-4" y="-4" width="8" height="8" fill={d.team === undefined ? '#4a4580' : teams[farm.teams[d.team][0]]?.colour} />
              {named.has(d.id) && <text x={d.px > width - 90 ? -8 : 8} y="5" textAnchor={d.px > width - 90 ? 'end' : 'start'}>{surname(d.name)}</text>}
            </g>
          ))}
        </svg>)}
      </div>
      <p>Nobody chose what the directions mean. Mostly it stores who does better or worse than their other facts suggest. Someone it never studied stays in the middle.</p>
    </>
  )
}

function Asked({ sim }: { sim: Sim }) {
  const { farm } = sim
  const known = sim.run === 'test' ? farm.trees.length : sim.done
  const counts = farm.clues.map(() => 0)
  for (const tree of farm.trees.slice(0, known)) {
    if (typeof tree === 'number') continue
    counts[tree[0]]++
    for (const side of [tree[2], tree[3]]) if (typeof side !== 'number') counts[side[0]]++
  }
  const total = counts.reduce((a, b) => a + b, 0)
  const order = counts.map((n, i) => [n, i] as const).sort((a, b) => b[0] - a[0])
  return (
    <>
      <h2>What the trees ask about</h2>
      <p>Each tree picks its own questions. {total ? `The ${known} trees dug so far ask ${total}.` : 'None are dug yet.'}</p>
      <ul className="asked">{order.map(([n, i]) => (
        <li key={i}><span>{CLUES[farm.clues[i]].name}</span><Bar value={n} max={Math.max(1, order[0][0])} /><b>{n}</b></li>
      ))}</ul>
      <p>A clue that is asked about often is not always the one that matters most, but it shows where the model keeps looking.</p>
    </>
  )
}

function Glossary() {
  const words: [string, string][] = [
    ['Training', 'Showing the model old races with the answers, over and over, so it can fix its mistakes.'],
    ['Testing', 'Showing it races it has never seen. This is the only fair way to tell if it learned anything.'],
    ['Layer', 'A row of chambers in a neural network. Each one mixes everything from the row above.'],
    ['Embedding', 'A few numbers a network invents to remember one thing, such as a driver.'],
    ['Weight', 'How wide a tunnel is. Learning means changing the weights.'],
    ['Decision tree', 'A short chain of yes or no questions. On its own it is weak. Hundreds together are strong.'],
  ]
  return <Section tone="pink" title="Words worth knowing"><dl className="facts">{words.map(([w, m]) => <div key={w}><dt>{w}</dt><dd>{m}</dd></div>)}</dl></Section>
}
