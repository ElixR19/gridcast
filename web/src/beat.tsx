import { useEffect, useState } from 'react'
import { getJson, longDate, pct, recall, remember, surname, useSite, type Entry, type Race } from './data'
import { Head, Section, Waiting } from './pages'
import { Chip, Stat, Tabs } from './parts'
import { Car, Icon } from './pixels'

/* Guess the winner of ten hidden races against the model, and make picks for the next real one. */

const ROUNDS = 10
const pointsFor = (d: Entry) => (d.finish === 1 ? 3 : d.finish! <= 3 ? 1 : 0)
type Best = { you: number; model: number; games: number; won: number }
type Picks = Record<string, { race: string; win: string; pole: string; modelWin: string; modelPole: string }>

export function Beat() {
  const [game, setGame] = useState(0)
  return (
    <>
      <Head title="Beat the model" intro="Ten real races with the year hidden. You see the starting grid. Who won?" />
      <Game key={game} again={() => setGame(game + 1)} />
      <NextPicks />
    </>
  )
}

function Game({ again }: { again: () => void }) {
  const { record, circuits, teams } = useSite()
  const [races, setRaces] = useState<Race[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [at, setAt] = useState(0)
  const [pick, setPick] = useState<string | null>(null)
  const [score, setScore] = useState({ you: 0, model: 0 })
  const [best, setBest] = useState<Best>(() => recall('beat', { you: 0, model: 0, games: 0, won: 0 }))

  useEffect(() => {
    let live = true
    Promise.all(Object.keys(record).map(y => getJson<Race[]>(`races-${y}`))).then(all => {
      const pool = all.flat()
      const chosen: Race[] = []
      while (chosen.length < ROUNDS) chosen.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0])
      if (live) setRaces(chosen)
    }, () => live && setFailed(true))
    return () => { live = false }
  }, [record])
  if (!races) return <Waiting failed={failed} />

  if (at === ROUNDS) {
    const word = score.you > score.model ? 'You beat the model' : score.you === score.model ? 'A dead heat' : 'The model wins this time'
    return (
      <div className="band"><div className="wrap panel gold">
        <h2>{word}, {score.you} to {score.model}</h2>
        <div className="stats"><Stat value={score.you} label="your points" /><Stat value={score.model} label="the model's points" />
          <Stat value={best.you} label="your best score on this device" /><Stat value={`${best.won} of ${best.games}`} label="games you have won" /></div>
        <button className="button" onClick={again}>Play again</button>
      </div></div>
    )
  }

  const race = races[at]
  const grid = race.drivers.toSorted((a, b) => (a.grid || 99) - (b.grid || 99))
  const model = race.drivers.reduce((a, b) => (b.win! > a.win! ? b : a))
  const winner = race.drivers.find(d => d.finish === 1)!
  const mine = race.drivers.find(d => d.id === pick)
  const answer = (id: string) => {
    if (pick) return
    setPick(id)
    const next = { you: score.you + pointsFor(race.drivers.find(d => d.id === id)!), model: score.model + pointsFor(model) }
    setScore(next)
    if (at === ROUNDS - 1) {
      const kept = { you: Math.max(best.you, next.you), model: next.model, games: best.games + 1, won: best.won + Number(next.you > next.model) }
      setBest(kept)
      remember('beat', kept)
    }
  }
  return (
    <div className="band"><div className="wrap panel violet">
      <div className="scoreline"><span>You <b>{score.you}</b></span><span>Round {at + 1} of {ROUNDS}</span><span>Model <b>{score.model}</b></span></div>
      <h2>{pick ? `${race.race} ${race.season}` : `A race in ${circuits[race.circuit].country}`}</h2>
      <p aria-live="polite">{!mine ? 'Pick the winner. 3 points if you are right, 1 if your driver finished second or third.'
        : `${surname(winner.name)} won from P${winner.grid || 'the pit lane'}. You get ${pointsFor(mine)}. The model picked ${surname(model.name)} with ${pct(model.win!)} and gets ${pointsFor(model)}.`}</p>
      {pick && <p><button className="button" onClick={() => { setAt(at + 1); setPick(null) }}>{at === ROUNDS - 1 ? 'See the result' : 'Next race'}</button></p>}
      <ol className="choices">{grid.map((d, i) => (
        <li key={d.id}><button disabled={!!pick} className={!pick ? '' : d === winner ? 'hit' : d.id === pick ? 'miss' : 'faint'} onClick={() => answer(d.id)}>
          <em>P{i + 1}</em><Car colour={teams[d.team]?.colour} /><b>{surname(d.name)}</b>
          {pick && <span>{d === winner && <Icon name="yes" />}{d.dnf ? 'Out' : `Finished ${d.finish}`}{d === model ? ', model pick' : ''}{d.id === pick ? ', your pick' : ''}</span>}
        </button></li>
      ))}</ol>
    </div></div>
  )
}

/** Picks for the coming race stay on this device and get marked once the result is in. */
function NextPicks() {
  const { next, record } = useSite()
  const [picks, setPicks] = useState<Picks>(() => recall('picks', {}))
  const [results, setResults] = useState<Record<string, Race>>({})
  const [kind, setKind] = useState<'win' | 'pole'>('win')
  useEffect(() => {
    const years = [...new Set(Object.keys(picks).map(k => k.split('-')[0]))].filter(y => record[y])
    Promise.all(years.map(y => getJson<Race[]>(`races-${y}`))).then(all => setResults(Object.fromEntries(all.flat().map(r => [`${r.season}-${r.round}`, r]))), () => {})
  }, [])
  const best = (key: 'before' | 'pole') => next!.drivers.reduce((a, b) => (b[key] > a[key] ? b : a)).id
  const key = next && `${next.season}-${next.round}`
  const mine = key ? picks[key] : undefined
  const save = (id: string) => {
    const all = { ...picks, [key!]: { race: next!.race, win: '', pole: '', ...mine, [kind]: id, modelWin: best('before'), modelPole: best('pole') } }
    setPicks(all)
    remember('picks', all)
  }
  const marked = Object.entries(picks).filter(([k]) => results[k]).map(([k, p]) => {
    const race = results[k], won = race.drivers.find(d => d.finish === 1)!, pole = race.drivers.find(d => d.quali === 1)
    return { k, ...p, you: Number(p.win === won.id) + Number(p.pole === pole?.id), model: Number(p.modelWin === won.id) + Number(p.modelPole === pole?.id), won: won.name, first: pole?.name }
  })
  const name = (id?: string) => next?.drivers.find(d => d.id === id)?.name
  if (!next) return null
  return (
    <Section tone="green" title={`Your picks for ${next.race} ${next.season}`} intro={`Lock in a winner and a pole sitter before ${longDate(next.date)}. They stay on this device, so come back after the race.`}>
      <Tabs label="Pick" value={kind} pick={setKind} options={[['win', `Winner: ${mine?.win ? surname(name(mine.win) ?? '') : '?'}`], ['pole', `Pole: ${mine?.pole ? surname(name(mine.pole) ?? '') : '?'}`]]} />
      <ul className="names">{next.drivers.map(d => <li key={d.id}><button aria-pressed={mine?.[kind] === d.id} onClick={() => save(d.id)}><Chip team={d.team} />{surname(d.name)}</button></li>)}</ul>
      <p>The model says {surname(name(best('before'))!)} to win and {surname(name(best('pole'))!)} for pole.</p>
      {marked.length > 0 && <><h3>How you did</h3><ul className="list">{marked.map(m => <li key={m.k}><span className="when">{m.you} to {m.model}</span><span className="what">{m.race}<small>{m.won} won{m.first && `, ${m.first} took pole`}</small></span><span className="tag">{m.you > m.model ? 'You win' : m.you < m.model ? 'Model wins' : 'Draw'}</span></li>)}</ul></>}
    </Section>
  )
}
