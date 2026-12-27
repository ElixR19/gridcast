import { useSite } from './data'
import { Head } from './pages'
import { Icon } from './pixels'

export const GAMES = [
  ['farm', 'Ant farm', 'Watch data crawl through the model as it learns and predicts.', 'gold'],
  ['whatif', 'What-if machine', 'Move cars around the grid and see who wins now.', 'cyan'],
  ['replay', 'Race replay', 'Watch a real race again, lap by lap, from above.', 'pink'],
  ['versus', 'Driver select', 'Pick two drivers and see who comes out on top.', 'green'],
  ['beat', 'Beat the model', 'Ten mystery races. You against the machine.', 'violet'],
  ['title', 'Title simulator', 'Play a season 10,000 times and count the champions.', 'gold'],
  ['tyres', 'Tyre wall', 'Who stopped when, and whether it paid off.', 'pink'],
  ['tracks', 'Track maps', 'Every circuit, its fast parts and its winners.', 'green'],
] as const

export function Cabinets({ small }: { small?: boolean }) {
  return (
    <ul className={small ? 'cabinets small' : 'cabinets'}>{GAMES.map(([to, name, about, tone]) => (
      <li key={to}><a className={tone} href={`#${to}`}><Icon name={to} /><b>{name}</b><span>{about}</span></a></li>
    ))}</ul>
  )
}

export function Arcade() {
  const { season } = useSite()
  return (
    <>
      <Head title="The arcade" intro={`Eight ways to play with real race data, from 2014 to ${season}.`} />
      <div className="band"><div className="wrap"><Cabinets /></div></div>
    </>
  )
}
