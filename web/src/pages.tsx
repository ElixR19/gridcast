import { useEffect, useState, type ReactNode } from 'react'
import {
  daysUntil, longDate, num, pct, shortDate, slug, surname, useJson, useSite,
  type Entry, type Race, type Record_, type Site,
} from './data'
import { Cabinets } from './arcade'
import { Car, Grandstand, Icon, StartLights } from './pixels'
import { TrackByTrack } from './tracks'
import { Bar, Chip, DriverLink, PointsChart, Reasons, StartingGrid, Stat, Tabs, type Line } from './parts'

const raceLink = (r: { season: number; round: number }) => `#race-${r.season}-${r.round}`
const winChance = (d: Entry) => d.win ?? d.before
const winnerOf = (r: Race) => r.drivers.find(d => d.finish === 1)!
const sum = (rows: Record_[], key: keyof Record_) => rows.reduce((n, r) => n + r[key], 0)

export function Section({ title, intro, children, tone }: { title: string; intro?: ReactNode; children: ReactNode; tone?: string }) {
  return (
    <section className="band">
      <div className={`wrap panel ${tone ?? ''}`}>
        <h2>{title}</h2>
        {intro && <p className="intro">{intro}</p>}
        {children}
      </div>
    </section>
  )
}

export function Head({ title, intro, children }: { title: string; intro?: ReactNode; children?: ReactNode }) {
  useEffect(() => {
    document.title = `${title} | Gridcast`
    return () => { document.title = 'Gridcast race predictions' }
  }, [title])
  return (
    <header className="band head"><Grandstand />
      <div className="wrap"><h1>{title}</h1>{intro && <p className="intro">{intro}</p>}{children}</div>
    </header>
  )
}

export function Waiting({ failed }: { failed?: boolean }) {
  return <div className="band waiting"><p className="wrap panel">{failed ? 'These results did not load. Reload the page to try again.' : 'Loading…'}</p></div>
}

/* ---------- Home ---------- */

function headline(site: Site, race: Race) {
  const [a, b] = [...race.drivers].sort((x, y) => winChance(y) - winChance(x))
  const place = site.circuits[race.circuit].short
  const close = winChance(a) - winChance(b) < 0.05
  return {
    title: close ? `${surname(a.name)} and ${surname(b.name)} lead a close call for ${place}` : `${surname(a.name)} is the favourite for ${place}`,
    text: `${surname(a.name)} has a ${pct(winChance(a))} chance of winning and ${surname(b.name)} has ${pct(winChance(b))}.`,
  }
}

export function Home() {
  const site = useSite()
  const { next, season, record } = site
  const now = record[season]
  return (
    <>
      {next && <Hero site={site} next={next} />}
      <section className="band"><div className="wrap"><h2 className="marquee">Enter the arcade</h2><Cabinets small /></div></section>
      <Section tone="green" title={`The model called ${now.hits} of ${now.races} winners in ${season}`}
        intro={`That is its pick after qualifying. Always picking the car that starts first would have got ${now.gridHits}.`}>
        <Season season={season} />
        <p><a className="more" href="#scorecard">See the full scorecard</a></p>
      </Section>
      <Section tone="pink" title={titleStory(site)}><TitleChart kind="drivers" /><p><a className="more" href="#standings">See the standings</a></p></Section>
      <Fact />
    </>
  )
}

function Hero({ site, next }: { site: Site; next: Race }) {
  const { title, text } = headline(site, next)
  const days = daysUntil(next.date)
  const late = next.drivers[0].win !== undefined
  return (
    <section className="hero">
      <Grandstand />
      <p className="wordmark">Gridcast</p>
      <div className="wrap panel gold">
        <h1>{title}</h1>
        <div className="lead">
          <p className="intro">
            {text} {late ? 'This forecast includes qualifying.' : 'This is an early look based on past form. It gets much sharper after qualifying.'}
          </p>
          <div className="count"><StartLights /><strong>{days > 1 ? days : days === 1 ? '1' : 'Today'}</strong>
            <span>{days > 0 && (days === 1 ? 'day to go' : 'days to go')}<br />{longDate(next.date)}</span></div>
        </div>
      </div>
      <StartingGrid drivers={next.drivers} chance={winChance} />
      <div className="wrap"><a className="button big" href="#race-next">See every driver's chances</a></div>
    </section>
  )
}

function Season({ season }: { season: number }) {
  const { data, failed } = useJson<Race[]>(`races-${season}`)
  const { circuits } = useSite()
  if (!data) return <p>{failed ? 'These results did not load.' : 'Loading…'}</p>
  return (
    <ol className="calls">
      {data.map(r => {
        const hit = r.drivers[0].finish === 1
        return (
          <li key={r.round}>
            <a href={raceLink(r)} className={hit ? 'hit' : ''} title={`${r.race}: picked ${r.drivers[0].name}, won by ${winnerOf(r).name}`}>
              <Icon name={hit ? 'yes' : 'no'} /><span>{circuits[r.circuit].short.replace('the ', '')}</span>
            </a>
          </li>
        )
      })}
    </ol>
  )
}

function titleStory({ standings, drivers, season, calendar, coming }: Site) {
  const [a, b] = standings.drivers
  const gap = num(a.points - b.points)
  const over = coming > season || calendar.length === 0
  return over ? `${surname(drivers[a.id].name)} won the ${season} title by ${gap} points`
    : `${surname(drivers[a.id].name)} leads the ${season} title race by ${gap} points`
}

function TitleChart({ kind }: { kind: 'drivers' | 'teams' }) {
  const { progress, standings, drivers, teams } = useSite()
  const seen = new Set<string>()
  const lines: Line[] = standings[kind].slice(0, 6).map(s => {
    const team = kind === 'teams' ? s.id : (s as Site['standings']['drivers'][0]).team
    const dashed = seen.has(team)
    seen.add(team)
    return {
      id: s.id, dashed, colour: teams[team].colour, points: progress[kind][s.id],
      label: kind === 'teams' ? teams[s.id].name : surname(drivers[s.id].name),
    }
  })
  return <PointsChart lines={lines} races={progress.races} />
}

function Fact() {
  const { facts } = useSite()
  const [i, set] = useState(() => Math.floor(Math.random() * facts.length))
  return (
    <section className="band">
      <div className="wrap panel gold fact">
        <h2>Did you know?</h2>
        <p aria-live="polite">{facts[i].text}</p>
        <div className="row">
          <button className="button" onClick={() => set((i + 1 + Math.floor(Math.random() * (facts.length - 1))) % facts.length)}>Another one</button>
          <a href="#facts">All {facts.length} facts</a>
        </div>
      </div>
    </section>
  )
}

/* ---------- Races ---------- */

function SeasonTabs({ page, value, extra }: { page: string; value: number; extra?: number }) {
  const { record } = useSite()
  const years = [...(extra ? [extra] : []), ...Object.keys(record).map(Number).reverse().filter(y => y !== extra)]
  return <Tabs label="Season" value={value} options={years.map(y => [y, String(y)])} pick={y => { location.hash = `${page}-${y}` }} />
}

export function Races({ season }: { season?: number }) {
  const site = useSite()
  const year = season ?? site.season
  return (
    <>
      <Head title={`${year} races`}><SeasonTabs page="races" value={year} extra={site.coming} /></Head>
      <div className="band"><div className="wrap panel">
        {site.record[year] && <PastRaces season={year} />}
        {year === site.coming && <Upcoming />}
      </div></div>
    </>
  )
}

function Upcoming() {
  const { calendar, circuits, next } = useSite()
  return (
    <ol className="list">
      {calendar.filter(r => !next || r.round >= next.round).map(r => (
        <li key={r.round}>
          <span className="when">{shortDate(r.date)}</span>
          <span className="what">{r.round === next?.round ? <a href="#race-next">{r.race}</a> : r.race}
            <small>{circuits[r.circuit].name}, {circuits[r.circuit].country}</small></span>
          <span className="tag">{r.round === next?.round ? <a href="#race-next">See the forecast</a> : r.sprint ? 'Sprint weekend' : ''}</span>
        </li>
      ))}
    </ol>
  )
}

function PastRaces({ season }: { season: number }) {
  const { data, failed } = useJson<Race[]>(`races-${season}`)
  if (!data) return <Waiting failed={failed} />
  return (
    <div className="scroll"><table>
      <thead><tr><th>Race</th><th>Winner</th><th>Our pick after qualifying</th><th className="n">Chance we gave the winner</th></tr></thead>
      <tbody>{data.map(r => {
        const [pick, winner] = [r.drivers[0], winnerOf(r)]
        return (
          <tr key={r.round}>
            <td><a href={raceLink(r)}>{r.race}</a><small>{shortDate(r.date)}</small></td>
            <td><DriverLink {...winner} /></td>
            <td>{pick === winner ? <span className="yes"><Icon name="yes" /> Right</span> : <><span className="no"><Icon name="no" /></span> {pick.name}</>}</td>
            <td className="n">{pct(winner.win!)}</td>
          </tr>
        )
      })}</tbody>
    </table></div>
  )
}

export function RacePage({ season, round }: { season: number; round: number }) {
  const { data, failed } = useJson<Race[]>(`races-${season}`)
  const race = data?.find(r => r.round === round)
  if (data && !race) return <Missing />
  return race ? <RaceView race={race} key={`${season}-${round}`} /> : <Waiting failed={failed} />
}

export function NextRace() {
  const { next } = useSite()
  return next ? <RaceView race={next} /> : <Missing />
}

function story(race: Race) {
  const winner = winnerOf(race)
  const place = race.drivers.indexOf(winner)
  if (place === 0) return `The model picked ${surname(winner.name)}, who won. It gave them a ${pct(winner.win!)} chance.`
  return `${surname(winner.name)} won from ${winner.grid === 1 ? 'first' : `P${winner.grid}`} on the grid. The model had ${surname(race.drivers[0].name)} on ${pct(race.drivers[0].win!)} and gave ${surname(winner.name)} ${pct(winner.win!)}.`
}

function RaceView({ race }: { race: Race }) {
  const { circuits, facts, replays } = useSite()
  const late = race.drivers[0].win !== undefined
  const [stage, setStage] = useState<'before' | 'after'>(late ? 'after' : 'before')
  const [open, setOpen] = useState<string | null>(null)
  const win = (d: Entry) => (stage === 'after' ? d.win! : d.before)
  const podium = (d: Entry) => (stage === 'after' ? d.podium! : d.beforePodium)
  const rows = [...race.drivers].sort((a, b) => win(b) - win(a))
  const max = win(rows[0])
  const track = facts.filter(f => f.circuit === race.circuit)
  const pole = [...race.drivers].sort((a, b) => b.pole - a.pole)
  const poleMan = race.drivers.find(d => d.quali === 1)
  const c = circuits[race.circuit]
  return (
    <>
      <Head title={`${race.race} ${race.season}`} intro={race.upcoming
        ? `${longDate(race.date)}, ${c.name}. ${late ? 'Qualifying is done, so this is the final forecast.' : 'An early forecast from past form. It updates after qualifying.'}`
        : story(race)}>
        {late && <Tabs label="Forecast" value={stage} pick={setStage}
          options={[['before', 'Before the weekend'], ['after', 'After qualifying']]} />}
      </Head>
      <div className="band"><div className="wrap panel">
        <h2>Who wins?</h2>
        <p className="intro">Select a driver to see what helps and hurts their chances.</p>
        <ol className="odds">
          <li className="heads" aria-hidden="true"><span>Driver</span><span>Win</span><span /><span>Podium</span><span>{race.upcoming ? '' : 'Result'}</span></li>
          {rows.map(d => (
            <li key={d.id}>
              <button aria-expanded={open === d.id} onClick={() => setOpen(open === d.id ? null : d.id)}>
                <span className="who"><Chip team={d.team} />{d.name}</span>
                <b>{pct(win(d))}</b><Bar value={win(d)} max={max} />
                <span>{pct(podium(d))}</span>
                <span className={d.finish === 1 ? 'won' : ''}>{race.upcoming ? '' : d.dnf ? 'Out' : `P${d.finish}`}</span>
              </button>
              {open === d.id && <div className="detail"><Reasons why={stage === 'after' ? d.why! : d.whyBefore} />
                <p>Compared with an average car in this race. The effects multiply together, then every driver's total is scaled so the field adds up to 100%.</p></div>}
            </li>
          ))}
        </ol>
      </div></div>
      <Section tone="pink" title="Who takes pole?"
        intro={poleMan ? `${poleMan.name} was fastest in qualifying. The model gave them ${pct(poleMan.pole)} before the weekend.` : 'The five most likely, from past form.'}>
        <ol className="odds small">{pole.slice(0, 5).map(d => (
          <li key={d.id}><div><DriverLink {...d} /><b>{pct(d.pole)}</b><Bar value={d.pole} max={pole[0].pole} /></div></li>
        ))}</ol>
      </Section>
      {replays[race.season]?.includes(race.round) && <Section tone="green" title="Relive it"><p>
        <a className="more" href={`#replay-${race.season}-${race.round}`}>Watch the replay</a></p><p><a className="more" href={`#tyres-${race.season}-${race.round}`}>See the tyre strategies</a></p></Section>}
      {track.length > 0 && <Section tone="violet" title={`About ${c.short}`}><ul className="facts">{track.map(f => <li key={f.text}>{f.text}</li>)}</ul></Section>}
    </>
  )
}

/* ---------- Scorecard ---------- */

export function Scorecard({ season }: { season?: number }) {
  const site = useSite()
  const year = season && site.record[season] ? season : site.season
  const all = Object.values(site.record)
  const r = site.record[year]
  const [years, races] = [Object.keys(site.record), sum(all, 'races')]
  return (
    <>
      <Head title="How good are the predictions?"
        intro={`Across ${races} races since ${years[0]}, the model picked ${sum(all, 'hits')} winners after qualifying. Always picking the car that starts first got ${sum(all, 'gridHits')}. The winner was in its top three ${sum(all, 'top3')} times.`}>
        <SeasonTabs page="scorecard" value={year} />
      </Head>
      <div className="band"><div className="wrap panel">
        <h2>{year}, race by race</h2>
        <div className="stats">
          <Stat value={`${r.hits} of ${r.races}`} label="winners picked after qualifying" />
          <Stat value={`${r.gridHits} of ${r.races}`} label="for always picking the first car on the grid" />
          <Stat value={`${r.earlyHits} of ${r.races}`} label="winners picked before the weekend" />
          <Stat value={`${r.poleHits} of ${r.races}`} label="pole positions picked before the weekend" />
        </div>
        <Season season={year} />
        <Shocks season={year} />
      </div></div>
      <TrackByTrack />
      <Section tone="pink" title="Can you trust the percentages?"
        intro={`If the model says 30%, that should happen about 30% of the time. The solid bar is what the model said and the marker is how often it came true, over ${races} races.`}>
        <ul className="trust">{site.calibration.map(c => (
          <li key={c.said}>
            <span>Said {pct(c.said)}</span>
            <span className="bar"><i style={{ width: `${c.said * 100}%` }} /><u style={{ left: `${c.happened * 100}%` }} /></span>
            <span>Happened {pct(c.happened)}<small>{num(c.count)} forecasts</small></span>
          </li>
        ))}</ul>
      </Section>
      <Section tone="violet" title="How it works">
        <div className="prose">
          <p>The model learns from every race since 2014. It looks at qualifying pace, grid position, recent results, the car, and how often a driver retires.</p>
          <p>Each past race here was predicted using only the races before it. The settings were chosen on 2022 to 2025, so {site.season === 2026 ? '2026 is' : '2026 onwards are'} the fairest test.</p>
          <p>Before the weekend it only knows past form, so those picks are much weaker. It does not know about weather, upgrades or practice times yet.</p>
        </div>
      </Section>
    </>
  )
}

function Shocks({ season }: { season: number }) {
  const { data } = useJson<Race[]>(`races-${season}`)
  if (!data) return null
  const byChance = [...data].sort((a, b) => winnerOf(a).win! - winnerOf(b).win!)
  const line = (r: Race) => <li key={r.round}><strong>{pct(winnerOf(r).win!)}</strong><span>{winnerOf(r).name}<a href={raceLink(r)}>{r.race}</a></span></li>
  return (
    <div className="two">
      <div><h3>Biggest surprises</h3><ul className="calllist">{byChance.slice(0, 3).map(line)}</ul></div>
      <div><h3>Most confident and right</h3><ul className="calllist">{byChance.filter(r => r.drivers[0].finish === 1).slice(-3).reverse().map(line)}</ul></div>
    </div>
  )
}

/* ---------- Standings ---------- */

export function Standings() {
  const site = useSite()
  const [kind, setKind] = useState<'drivers' | 'teams'>('drivers')
  const top = site.standings[kind][0].points
  return (
    <>
      <Head title={titleStory(site)}>
        <Tabs label="Championship" value={kind} pick={setKind} options={[['drivers', 'Drivers'], ['teams', 'Teams']]} />
      </Head>
      <div className="band"><div className="wrap panel"><h2>Points through the season</h2><TitleChart kind={kind} /></div></div>
      <Section tone="pink" title={kind === 'drivers' ? 'Drivers' : 'Teams'}>
        <ol className="table">
          {site.standings[kind].map((s, i) => {
            const team = kind === 'teams' ? s.id : (s as Site['standings']['drivers'][0]).team
            return (
              <li key={s.id}>
                <span className="pos">{i + 1}</span>
                {kind === 'teams' ? <a className="who" href={`#team-${slug(s.id)}`}><Chip team={s.id} />{site.teams[s.id].name}</a>
                  : <DriverLink id={s.id} name={site.drivers[s.id].name} team={team} />}
                <Bar value={s.points} max={top} colour={site.teams[team].colour} />
                <b>{num(s.points)}</b><span className="wins">{s.wins ? `${s.wins} ${s.wins === 1 ? 'win' : 'wins'}` : ''}</span>
              </li>
            )
          })}
        </ol>
      </Section>
    </>
  )
}

/* ---------- Drivers and teams ---------- */

export function Drivers() {
  const { drivers, teams, coming } = useSite()
  const order = Object.keys(teams).filter(t => teams[t].drivers?.length)
  return (
    <>
      <Head title={`The ${coming} drivers`} intro={`Every confirmed race seat for ${coming}, by team.`} />
      <div className="band"><div className="wrap panel"><ul className="people">
        {order.flatMap(t => teams[t].drivers!.map(id => (
          <li key={id}><a href={`#driver-${slug(id)}`} style={{ borderColor: teams[t].colour }}>
            <em>{drivers[id].number}</em><b>{drivers[id].name}</b><span>{teams[t].name}</span>
          </a></li>
        )))}
      </ul></div></div>
    </>
  )
}

export function DriverPage({ id }: { id: string }) {
  const { drivers, teams, circuits, season, standings, next, progress } = useSite()
  const d = drivers[id]
  if (!d) return <Missing />
  const place = standings.drivers.findIndex(s => s.id === id) + 1
  const ahead = next?.drivers.find(x => x.id === id)
  const mate = d.mate && drivers[d.mate.mate]
  return (
    <>
      <header className="band head profile"><Grandstand /><div className="wrap">
        <div><h1>{d.name}</h1>
          <p className="intro">{[d.racing ? <a key="t" href={`#team-${slug(d.team)}`}>{teams[d.team].name}</a> : 'No race seat next season', d.nationality].map((x, i) => <span key={i}>{i ? ' · ' : ''}{x}</span>)}
            {ahead && next && <><br />{pct(winChance(ahead))} to win the {next.race}</>}{d.racing && <><br /><a href={`#versus-${slug(id)}`}>Compare with another driver</a></>}</p></div>
        <Car colour={teams[d.team].colour} number={d.number} />
      </div></header>
      <div className="band"><div className="wrap panel">
        <h2>{season} season</h2>
        <div className="stats">
          <Stat value={place ? `P${place}` : '–'} label="in the championship" />
          <Stat value={num(d.year.points)} label="points" />
          <Stat value={d.year.wins} label="wins" /><Stat value={d.year.podiums} label="podiums" />
          <Stat value={d.year.poles} label="poles" /><Stat value={d.year.dnfs} label="retirements" />
        </div>
        {d.results.length > 0 && <><h3>Finishing positions</h3>
          <ol className="form">{d.results.map(r => (
            <li key={r.round} title={`${circuits[progress.races[r.round - 1]].short}: started ${r.grid || 'from the pit lane'}, ${r.dnf ? 'retired' : `finished ${r.finish}`}`}>
              <a href={`#race-${season}-${r.round}`}><b className={r.dnf ? 'out' : r.finish <= 3 ? 'podium' : ''}>{r.dnf ? 'Out' : r.finish}</b>
                <span>{circuits[progress.races[r.round - 1]].short.replace('the ', '')}</span></a></li>
          ))}</ol></>}
        {mate && d.mate && <><h3>Against teammate {mate.name}</h3>
          <Duel label="Qualifying" score={d.mate.quali} names={[d.name, mate.name]} colour={teams[d.team].colour} />
          <Duel label="Race" score={d.mate.race} names={[d.name, mate.name]} colour={teams[d.team].colour} /></>}
      </div></div>
      <Section tone="pink" title="Since 2014">
        <div className="stats">
          <Stat value={d.career.starts} label="starts" /><Stat value={d.career.wins} label="wins" />
          <Stat value={d.career.podiums} label="podiums" /><Stat value={d.career.poles} label="poles" />
        </div>
        {d.bestTrack && <p>Best track: {circuits[d.bestTrack.circuit].name}, with an average finish of {d.bestTrack.average} over {d.bestTrack.races} finishes.</p>}
      </Section>
    </>
  )
}

function Duel({ label, score, names, colour }: { label: string; score: [number, number]; names: string[]; colour: string }) {
  const total = score[0] + score[1] || 1
  return (
    <div className="duel"><span>{label}</span>
      <div><b>{surname(names[0])} {score[0]}</b><span className="bar"><i style={{ width: `${(score[0] / total) * 100}%`, background: colour }} /></span><b>{score[1]} {surname(names[1])}</b></div>
    </div>
  )
}

export function Teams() {
  const { teams, standings, season } = useSite()
  return (
    <>
      <Head title="Teams and cars" intro={`The ${season} cars, in championship order.`} />
      <div className="band"><div className="wrap panel"><ul className="cars">
        {standings.teams.map(({ id, points }) => (
          <li key={id}><a href={`#team-${slug(id)}`}>
            <Car colour={teams[id].colour} />
            <b>{teams[id].name}</b><span>{teams[id].car}, {teams[id].power} engine</span><span>{num(points)} points</span>
          </a></li>
        ))}
      </ul></div></div>
    </>
  )
}

export function TeamPage({ id }: { id: string }) {
  const { teams, drivers, standings, season, coming } = useSite()
  const t = teams[id]
  if (!t?.car || !t.year || !t.all) return <Missing />
  const place = standings.teams.findIndex(s => s.id === id) + 1
  return (
    <>
      <header className="band head profile"><Grandstand /><div className="wrap">
        <div><h1>{t.name}</h1><p className="intro">P{place} in {season} with {num(standings.teams[place - 1].points)} points</p></div>
        <Car colour={t.colour} />
      </div></header>
      <div className="band"><div className="wrap panel">
        <h2>The car: {t.car}</h2>
        <p className="intro">{t.note} It uses a {t.power} engine.</p>
        <div className="stats">
          <Stat value={t.year.wins} label={`wins in ${season}`} /><Stat value={t.year.podiums} label="podiums" />
          <Stat value={t.year.poles} label="poles" />
          <Stat value={t.year.dnfs} label={`retirements from ${t.year.starts} starts`} />
        </div>
        <h3>{coming} drivers</h3>
        <ul className="people">{t.drivers!.map(d => (
          <li key={d}><a href={`#driver-${slug(d)}`} style={{ borderColor: t.colour }}><em>{drivers[d].number}</em><b>{drivers[d].name}</b>
            <span>{num(drivers[d].year.points)} points in {season}</span></a></li>
        ))}</ul>
      </div></div>
      <Section tone="pink" title={`As ${t.name} since 2014`}>
        <div className="stats"><Stat value={t.all.wins} label="wins" /><Stat value={t.all.podiums} label="podiums" />
          <Stat value={t.all.poles} label="poles" /><Stat value={num(t.all.points)} label="points" /></div>
      </Section>
    </>
  )
}

/* ---------- Facts ---------- */

export function Facts() {
  const { facts, circuits, season } = useSite()
  const tracks = [...new Set(facts.map(f => f.circuit).filter(c => c !== null))].sort((a, b) => circuits[a].country.localeCompare(circuits[b].country))
  const [track, setTrack] = useState('')
  const shown = facts.filter(f => (f.circuit ?? '') === track)
  return (
    <>
      <Head title="Fun facts" intro="All worked out from race results since 2014.">
        <label className="pick">Show facts about
          <select id="fact-track" value={track} onChange={e => setTrack(e.target.value)}>
            <option value="">The {season} season and records</option>
            {tracks.map(c => <option key={c} value={c}>{circuits[c].country}: {circuits[c].name}</option>)}
          </select></label>
      </Head>
      <div className="band"><div className="wrap panel"><ul className="facts">{shown.map(f => <li key={f.text}>{f.text}</li>)}</ul></div></div>
    </>
  )
}

export function Missing() {
  return <Head title="That page isn't here" intro={<a href="#">Go to the home page</a>} />
}
