import { CircuitMap, SpeedKey } from './circuit'
import { longDate, slug, surname, useJson, useSite, type Track } from './data'
import { Head, Missing, Section, Waiting } from './pages'
import { Bar, DriverLink, Stat } from './parts'

type All = Record<string, Track>
const share = (n: number, of: number) => `${n} of ${of}`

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
  const t = data[id] ?? { shape: null, past: [], timed: [] }
  const race = calendar.find(r => r.circuit === id)
  const past = t.past.toReversed()
  const poleWins = past.filter(r => r.pole === r.id).length
  const lowest = past.length ? past.reduce((a, b) => ((b.grid || 99) > (a.grid || 99) ? b : a)) : null
  const wins = [...Map.groupBy(past, r => r.id)].map(([driver, list]) => ({ driver, list })).sort((a, b) => b.list.length - a.list.length)
  const safety = t.timed.filter(r => r.safety).length
  const stops = t.timed.length ? t.timed.reduce((n, r) => n + r.stops, 0) / t.timed.length : 0
  const here = facts.filter(f => f.circuit === id)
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
        <Section tone="pink" title={`${surname(wins[0].list[0].name)} ${wins[0].list.length > 1 ? 'is the king of this track' : 'won here last'}`}>
          <ul className="asked">{wins.slice(0, 6).map(w => <li key={w.driver}><DriverLink id={w.driver} name={surname(w.list[0].name)} team={w.list[0].team} /><Bar value={w.list.length} max={wins[0].list.length} colour={teams[w.list[0].team]?.colour} /><b>{w.list.length}</b></li>)}</ul>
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
