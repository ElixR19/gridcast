import { CircuitMap, SpeedKey } from './circuit'
import { longDate, slug, surname, useJson, useSite, type Track } from './data'
import { Head, Missing, Section, Waiting } from './pages'
import { Bar, DriverLink, Stat } from './parts'
import { Icon } from './pixels'

type All = Record<string, Track>
const share = (n: number, of: number) => `${n} of ${of}`
const wins = (picks: Track['picks']) => ({ races: picks.length, model: picks.filter(p => p.model.won).length, first: picks.filter(p => p.first.won).length })

/** The model against always picking the car that starts first, one row per track. */
export function TrackByTrack() {
  const { circuits, record } = useSite()
  const { data, failed } = useJson<All>('tracks')
  if (!data) return <Section title="Track by track"><p>{failed ? 'These results did not load.' : 'Loading…'}</p></Section>
  const rows = Object.entries(data).filter(([, t]) => t.picks.length).sort(([, a], [, b]) => a.moved! - b.moved!)
  const third = Math.ceil(rows.length / 3)
  const groups = ['Fewest places change', 'In between', 'Most places change'].map((name, i) => ({ name, ...wins(rows.slice(i * third, (i + 1) * third).flatMap(([, t]) => t.picks)) }))
  const all = rows.flatMap(([, t]) => t.picks)
  const differ = all.filter(p => p.model.id !== p.first.id)
  return (
    <Section title="Track by track"
      intro={`Does the model help more where cars can pass? Here it is next to always picking the car that starts first, for every race since ${Object.keys(record)[0]}. Tracks where cars gain and lose the fewest places come first.`}>
      <div className="stats">{groups.map(g => <Stat key={g.name} value={`${g.model} v ${g.first}`} label={`${g.name}: model v first on the grid, ${g.races} races`} />)}</div>
      <p>The model chose a different driver from the one starting first in {differ.length} of {all.length} races. It was right in {wins(differ).model} of those, and the first car won {wins(differ).first}. Each track has only a few races, so one result changes a row a lot.</p>
      <table className="keep">
        <thead><tr><th>Track</th><th>Places a car moves</th><th>Model</th><th>First on the grid</th></tr></thead>
        <tbody>{rows.map(([id, t]) => {
          const w = wins(t.picks)
          return (
            <tr key={id}><td><a href={`#track-${slug(id)}`}>{circuits[id].short.replace('the ', '')}</a></td><td>{t.moved!.toFixed(1)}</td>
              <td className={w.model > w.first ? 'yes' : ''}>{share(w.model, w.races)}</td><td className={w.first > w.model ? 'yes' : ''}>{share(w.first, w.races)}</td></tr>
          )
        })}</tbody>
      </table>
      <h3>Does the model know which track it is?</h3>
      <p>Not after qualifying. It sees the grid, the qualifying gaps, form and reliability, and treats every track the same. We tried giving it three measures of how hard each track is to pass on, tested on 2022 to 2025. None of them made its chances more accurate, so it still works without one.</p>
    </Section>
  )
}

export function Tracks() {
  const { circuits, calendar, coming } = useSite()
  const { data, failed } = useJson<All>('tracks')
  if (!data) return <><Head title="Tracks" /><Waiting failed={failed} /></>
  const now = new Set(calendar.map(r => r.circuit))
  const rest = Object.keys(data).filter(c => !now.has(c) && data[c].past.length)
  const card = (id: string, round?: number) => {
    const last = data[id]?.past.at(-1)
    return (
      <li key={id}><a href={`#track-${slug(id)}`}>
        {data[id]?.shape ? <CircuitMap shape={data[id].shape} height={150} /> : <span className="circuit none" style={{ height: 150 }}>{round ? 'Map comes after the race' : 'No map'}</span>}
        <b>{circuits[id].short.replace('the ', '')}</b><span>{round ? `Race ${round}, ` : ''}{circuits[id].country}{last ? `. ${surname(last.name)} won in ${last.season}` : ''}</span></a></li>
    )
  }
  return (
    <>
      <Head title="Tracks" intro="Drawn from a real lap. Pink is slow, yellow is medium and blue is flat out." />
      <Section title={`The ${coming} calendar`}><ul className="maps">{calendar.map(r => card(r.circuit, r.round))}</ul></Section>
      {rest.length > 0 && <Section tone="violet" title="Other tracks since 2014"><ul className="maps">{rest.map(c => card(c))}</ul></Section>}
    </>
  )
}

export function TrackPage({ id }: { id: string }) {
  const { circuits, facts, calendar, replays, teams, next } = useSite()
  const { data, failed } = useJson<All>('tracks')
  const c = circuits[id]
  if (!c) return <Missing />
  if (!data) return <Waiting failed={failed} />
  const t = data[id] ?? { shape: null, past: [], timed: [], picks: [] }
  const race = calendar.find(r => r.circuit === id)
  const past = t.past.toReversed()
  const poleWins = past.filter(r => r.pole === r.id).length
  const lowest = past.length ? past.reduce((a, b) => ((b.grid || 99) > (a.grid || 99) ? b : a)) : null
  const winners = [...Map.groupBy(past, r => r.id)].map(([driver, list]) => ({ driver, list })).sort((a, b) => b.list.length - a.list.length)
  const safety = t.timed.filter(r => r.safety).length
  const stops = t.timed.length ? t.timed.reduce((n, r) => n + r.stops, 0) / t.timed.length : 0
  const here = facts.filter(f => f.circuit === id)
  const score = wins(t.picks)
  const raced = Object.values(data).filter(x => x.past.length)
  const usual = raced.reduce((n, x) => n + x.moved! * x.past.length, 0) / raced.reduce((n, x) => n + x.past.length, 0)
  const same = t.picks.filter(p => p.model.id === p.first.id).length
  const picked = (p: Track['picks'][number]['model']) => <td><span className={p.won ? 'yes' : 'no'}><Icon name={p.won ? 'yes' : 'no'} /></span> {surname(p.name)}<span className="sr">{p.won ? ', right' : ', wrong'}</span></td>
  return (
    <>
      <Head title={c.name} intro={`${c.place}, ${c.country}.${race ? ` Next race: ${longDate(race.date)}.` : ''}`} />
      {t.shape && <div className="band"><div className="wrap panel green">
        <h2>One lap</h2>
        <p>The car slows down where real cars do, because the map comes from a real lap.</p>
        <CircuitMap shape={t.shape} height={440} lap colour={past[0] ? teams[past[0].team]?.colour : undefined} /><SpeedKey />
      </div></div>}
      {past.length > 0 ? <>
        <Section tone="gold" title="What to expect here">
          <div className="stats">
            <Stat value={share(poleWins, past.length)} label="races won from pole since 2014" />
            {lowest && lowest.grid > 1 && <Stat value={`P${lowest.grid}`} label={`lowest start for a winner, ${surname(lowest.name)} in ${lowest.season}`} />}
            {t.timed.length > 0 && <Stat value={share(safety, t.timed.length)} label="recent races with a safety car or stoppage" />}
            {t.timed.length > 0 && <Stat value={stops.toFixed(stops % 1 ? 1 : 0)} label="stops for a typical driver lately" />}
          </div>
          {next?.circuit === id && <p><a className="more" href="#race-next">See the forecast for this race</a></p>}
        </Section>
        {score.races > 0 && <Section title="Can the model beat the grid here?"
          intro={score.races === 1 ? 'Only one race so far, so read nothing into it yet.' : `The model's picks after qualifying, next to always picking the car that starts first. ${same === score.races ? `Both chose the same driver in all ${score.races} races.` : `They chose the same driver in ${same} of ${score.races} races.`} That is a small sample, so one result changes a lot.`}>
          <div className="stats">
            <Stat value={share(score.model, score.races)} label="winners picked by the model" />
            <Stat value={share(score.first, score.races)} label="won by the car starting first" />
            <Stat value={t.moved!.toFixed(1)} label={`places a typical car gains or loses here, against ${usual.toFixed(1)} at all tracks`} />
          </div>
          <table className="keep">
            <thead><tr><th>Year</th><th>Model picked</th><th>Started first</th></tr></thead>
            <tbody>{t.picks.toReversed().map(p => <tr key={`${p.season}-${p.round}`}><td><a href={`#race-${p.season}-${p.round}`}>{p.season}</a></td>{picked(p.model)}{picked(p.first)}</tr>)}</tbody>
          </table>
          <p><a className="more" href="#scorecard">Compare every track</a></p>
        </Section>}
        <Section tone="pink" title={`${surname(winners[0].list[0].name)} ${winners[0].list.length > 1 ? 'is the king of this track' : 'won here last'}`}>
          <ul className="asked">{winners.slice(0, 6).map(w => <li key={w.driver}><DriverLink id={w.driver} name={surname(w.list[0].name)} team={w.list[0].team} /><Bar value={w.list.length} max={winners[0].list.length} colour={teams[w.list[0].team]?.colour} /><b>{w.list.length}</b></li>)}</ul>
          <h3>Every winner since 2014</h3>
          <ol className="list">{past.map(r => (
            <li key={`${r.season}-${r.round}`}><span className="when">{r.season}</span>
              <span className="what"><DriverLink id={r.id} name={r.name} team={r.team} /><small>{r.grid === 1 ? 'Started first' : r.grid ? `Started P${r.grid}` : 'Started from the pit lane'}{r.race.includes(c.country) || past.filter(o => o.season === r.season).length === 1 ? '' : `, ${r.race}`}</small></span>
              <span className="tag">{replays[r.season]?.includes(r.round) && <a href={`#replay-${r.season}-${r.round}`}>Replay</a>}</span></li>
          ))}</ol>
        </Section>
      </> : <Section title="New to the list"><p>There has been no race here since 2014, so nobody has the edge on experience.</p></Section>}
      {here.length > 0 && <Section tone="violet" title={`More about ${c.short}`}><ul className="facts">{here.map(f => <li key={f.text}>{f.text}</li>)}</ul></Section>}
    </>
  )
}
