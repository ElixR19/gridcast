import { useEffect, useMemo, useState } from 'react'
import { num, pct, surname, useJson, useSite, type Race, type Site } from './data'
import { Head, Section, Waiting } from './pages'
import { Bar, Chip, DriverLink, Tabs } from './parts'
import { blankTally, play, type Entrant, type Tally } from './season-sim'

const SEASONS = 10000

/** Who is racing, what they have so far, and the races still to come. */
function setup(site: Site, past: Race[] | undefined, after: number | null) {
  const { next, progress, season, coming, calendar, sprints } = site
  const live = after === null
  const race = live ? next : past?.[after]
  if (!race) return null
  const done = live ? (coming === season ? progress.races.length : 0) : after
  const field: Entrant[] = race.drivers.map(d => ({
    id: d.id, team: d.team, score: Math.log(Math.max(d.before, 0.0001)), risk: d.risk, points: done ? progress.drivers[d.id]?.[done - 1] ?? 0 : 0,
  }))
  const left = live ? calendar.filter(r => r.round >= race.round).map(r => r.sprint) : past!.slice(after).map(r => sprints.includes(r.round))
  return { field, left, names: new Map(race.drivers.map(d => [d.id, d.name])) }
}

export function TitleSim() {
  const site = useSite()
  const { season, coming, next, circuits } = site
  const { data: past } = useJson<Race[]>(`races-${season}`)
  const [mode, setMode] = useState<'next' | 'past'>(next ? 'next' : 'past')
  const [after, setAfter] = useState(0)
  const [kind, setKind] = useState<'drivers' | 'teams'>('drivers')
  const [again, setAgain] = useState(0)
  const plan = useMemo(() => setup(site, past, mode === 'next' ? null : after), [site, past, mode, after])
  const [tally, setTally] = useState<Tally | null>(null)

  useEffect(() => {
    if (!plan) return
    const sums = blankTally(plan.field)
    let frame = 0
    const loop = () => {
      const stop = performance.now() + 12
      while (sums.seasons < SEASONS && performance.now() < stop) play(plan.field, plan.left, 50, sums)
      setTally({ ...sums })
      if (sums.seasons < SEASONS) frame = requestAnimationFrame(loop)
    }
    frame = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(frame)
  }, [plan, again])

  const year = mode === 'next' ? coming : season
  const rows = plan && tally && tally.titles.length === plan.field.length && (kind === 'drivers'
    ? plan.field.map((d, i) => ({ id: d.id, team: d.team, name: plan.names.get(d.id)!, odds: tally.titles[i] / tally.seasons, points: tally.points[i] / tally.seasons }))
    : Object.keys(tally.teamPoints).map(t => ({ id: t, team: t, name: site.teams[t].name, odds: (tally.teamTitles[t] ?? 0) / tally.seasons, points: tally.teamPoints[t] / tally.seasons }))
  ).sort((a, b) => b.odds - a.odds || b.points - a.points)
  const champion = site.standings[kind][0].id
  const real = rows && mode === 'past' && rows.find(r => r.id === champion)
  return (
    <>
      <Head title="Title simulator" intro={`Every race is a roll of loaded dice. We play the whole season ${num(SEASONS)} times and count who ends up champion.`}>
        {next && coming !== season && <Tabs label="Season" value={mode} pick={setMode} options={[['next', `${coming} season`], ['past', `Replay ${season}`]]} />}
      </Head>
      {!rows ? <Waiting /> : (
        <div className="band"><div className="wrap panel gold">
          {mode === 'past' && past && <label className="slide">
            {after === 0 ? `Before the first race of ${season}` : `After ${after} of ${past.length} races, ${circuits[past[after - 1].circuit].short.replace('the ', '')}`}
            <input id="title-after" type="range" min="0" max={past.length - 1} value={after} onChange={e => setAfter(Number(e.target.value))} />
          </label>}
          <h2>{kind === 'drivers' ? surname(rows[0].name) : rows[0].name} wins {pct(rows[0].odds)} of the time</h2>
          <p>{num(tally!.seasons)} seasons played, {plan!.left.length} {plan!.left.length === 1 ? 'race' : 'races'} in each.
            {real && ` ${real.name} really won the ${season} title. The simulator gave them ${pct(real.odds)} at this point.`}</p>
          <Tabs label="Championship" value={kind} pick={setKind} options={[['drivers', 'Drivers'], ['teams', 'Teams']]} />
          <ol className="odds sim">
            <li className="heads" aria-hidden="true"><span>{kind === 'drivers' ? 'Driver' : 'Team'}</span><span>Title</span><span /><span>Average points</span></li>
            {rows.map(r => (
              <li key={r.id}><div>
                {kind === 'drivers' ? <DriverLink id={r.id} name={r.name} team={r.team} /> : <span className="who"><Chip team={r.team} />{r.name}</span>}
                <b>{r.odds ? pct(r.odds) : '0'}</b><Bar value={r.odds} max={Math.max(rows[0].odds, 0.2)} colour={site.teams[r.team]?.colour} /><span>{Math.round(r.points)}</span>
              </div></li>
            ))}
          </ol>
          <button className="button" onClick={() => setAgain(again + 1)}>Play them again</button>
        </div></div>
      )}
      <Section tone="violet" title="How the dice are loaded">
        <div className="prose">
          <p>Each driver's strength comes from our early race forecast. Every race draws a random finishing order that favours the strong, and drivers can retire.</p>
          <p>Form on day one is only a guess, so each played season also nudges every team and driver up or down. We checked this on the last 11 titles, and the favourite before the first race won seven of them.</p>
          <p>It does not know about upgrades, injuries or driver changes{mode === 'next' ? `, so ${year} will hold surprises` : ''}.</p>
        </div>
      </Section>
    </>
  )
}
