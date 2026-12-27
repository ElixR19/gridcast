import { useState } from 'react'
import { num, slug, surname, useSite, type Driver } from './data'
import { Head, Section } from './pages'
import { Car, Helmet } from './pixels'

/* An arcade style select screen that compares two drivers. */

type Round = { label: string; a: number; b: number; low?: boolean }

function rounds(a: Driver, b: Driver, season: number): Round[] {
  const theirs = new Map(b.results.map(r => [r.round, r]))
  const both = a.results.flatMap(r => { const o = theirs.get(r.round); return o ? [[r, o] as const] : [] })
  const count = (test: (x: Driver['results'][0], y: Driver['results'][0]) => boolean) => [both.filter(([x, y]) => test(x, y)).length, both.filter(([x, y]) => test(y, x)).length]
  const [aheadA, aheadB] = count((x, y) => !(x.dnf && y.dnf) && x.finish < y.finish)
  const [gridA, gridB] = count((x, y) => (x.grid || 99) < (y.grid || 99))
  return [
    { label: `Finished ahead in ${season}`, a: aheadA, b: aheadB },
    { label: `Started ahead in ${season}`, a: gridA, b: gridB },
    { label: `${season} points`, a: a.year.points, b: b.year.points },
    { label: `${season} podiums`, a: a.year.podiums, b: b.year.podiums },
    { label: `${season} retirements`, a: a.year.dnfs, b: b.year.dnfs, low: true },
    { label: 'Wins since 2014', a: a.career.wins, b: b.career.wins },
    { label: 'Poles since 2014', a: a.career.poles, b: b.career.poles },
  ]
}
const winner = (r: Round) => (r.a === r.b ? 0 : r.a > r.b !== !!r.low ? 1 : 2)

export function Versus({ id }: { id?: string }) {
  const { drivers, teams, standings, season, next } = useSite()
  const grid = Object.entries(drivers).filter(([, d]) => d.racing).sort((a, b) => a[1].team.localeCompare(b[1].team))
  const order = standings.drivers.map(s => s.id).filter(d => drivers[d]?.racing)
  const [pair, setPair] = useState<[string, string]>(() => {
    const first = id && drivers[id] ? id : order[0]
    return [first, order.find(o => o !== first)!]
  })
  const [turn, setTurn] = useState<0 | 1>(id ? 1 : 0)
  const choose = (d: string) => {
    if (pair[1 - turn] === d) return
    setPair(turn ? [pair[0], d] : [d, pair[1]])
    setTurn(turn ? 0 : 1)
  }
  const [a, b] = pair.map(p => drivers[p])
  const fresh = [a, b].filter(d => !d.year.starts)
  const list = rounds(a, b, season).filter(r => r.a || r.b)
  const score = [1, 2].map(n => list.filter(r => winner(r) === n).length)
  const champ = score[0] === score[1] ? null : score[0] > score[1] ? a : b
  const chance = pair.map(p => next?.drivers.find(d => d.id === p)?.before)
  const random = () => { const mix = grid.map(g => g[0]).sort(() => Math.random() - 0.5); setPair([mix[0], mix[1]]) }
  return (
    <>
      <Head title="Select your drivers" intro="Two drivers enter. The record books decide." />
      <div className="band"><div className="wrap panel green">
        <div className="fighters">{[a, b].map((d, i) => (
          <button key={i} className={`fighter p${i + 1}`} aria-pressed={turn === i} onClick={() => setTurn(i as 0 | 1)}>
            <em>Player {i + 1}{turn === i ? ', pick now' : ''}</em>
            <Helmet colour={teams[d.team].colour} number={d.number} />
            <b>{surname(d.name)}</b><span>{teams[d.team].name}</span>
          </button>
        ))}<strong aria-hidden="true">VS</strong></div>
        <ul className="select">{grid.map(([key, d]) => (
          <li key={key}><button className={pair[0] === key ? 'p1' : pair[1] === key ? 'p2' : ''} aria-label={d.name} aria-pressed={pair.includes(key)} onClick={() => choose(key)}>
            <Helmet colour={teams[d.team].colour} number={d.number} /><span>{surname(d.name)}</span></button></li>
        ))}</ul>
        <button className="button plain" onClick={random}>Random match</button>
      </div></div>
      <Section tone="gold" title={champ ? `${surname(champ.name)} wins ${Math.max(...score)} to ${Math.min(...score)}` : `It's a draw, ${score[0]} each`}
        intro={fresh.length ? `${fresh.map(d => surname(d.name)).join(' and ')} did not race in ${season}, so there is less to go on.` : undefined}>
        <ol className="fight">{list.map(r => {
          const top = Math.max(r.a, r.b, 1), won = winner(r)
          return (
            <li key={r.label}>
              <b className={won === 1 ? 'yes' : ''}>{num(r.a)}</b>
              <span className="bar left"><i style={{ width: `${(r.a / top) * 100}%`, background: teams[a.team].colour }} /></span>
              <span className="what">{r.label}{r.low && <small>Fewer is better</small>}</span>
              <span className="bar"><i style={{ width: `${(r.b / top) * 100}%`, background: teams[b.team].colour }} /></span>
              <b className={won === 2 ? 'yes' : ''}>{num(r.b)}</b>
            </li>
          )
        })}</ol>
        <div className="face-off" aria-hidden="true"><span><Car colour={teams[a.team].colour} number={a.number} /></span><Car colour={teams[b.team].colour} number={b.number} /></div>
        <p>{chance.every(c => c !== undefined) && next && `For the next race, the model gives ${surname(a.name)} ${Math.max(1, Math.round(chance[0]! * 100))}% and ${surname(b.name)} ${Math.max(1, Math.round(chance[1]! * 100))}% to win. `}
          More on <a href={`#driver-${slug(pair[0])}`}>{surname(a.name)}</a> and <a href={`#driver-${slug(pair[1])}`}>{surname(b.name)}</a>.</p>
      </Section>
    </>
  )
}
