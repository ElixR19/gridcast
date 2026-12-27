import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { SiteContext, useJson, type Site } from './data'
import { DriverPage, Drivers, Facts, Home, Missing, NextRace, RacePage, Races, Scorecard, Standings, TeamPage, Teams } from './pages'
import { Icon } from './pixels'
import './style.css'

const NAV = [['races', 'Races'], ['scorecard', 'Scorecard'], ['standings', 'Standings'], ['drivers', 'Drivers'], ['teams', 'Teams and cars'], ['facts', 'Fun facts']] as const

function Page({ path }: { path: string }) {
  const [name, a, b] = path.split('-')
  const id = path.slice(name.length + 1).replaceAll('-', '_')
  switch (name) {
    case '': return <Home />
    case 'races': return <Races season={Number(a) || undefined} />
    case 'race': return a === 'next' ? <NextRace /> : <RacePage season={Number(a)} round={Number(b)} />
    case 'scorecard': return <Scorecard season={Number(a) || undefined} />
    case 'standings': return <Standings />
    case 'drivers': return <Drivers />
    case 'driver': return <DriverPage id={id} />
    case 'teams': return <Teams />
    case 'team': return <TeamPage id={id} />
    case 'facts': return <Facts />
    default: return <Missing />
  }
}

function App() {
  const { data, failed } = useJson<Site>('site')
  const [path, setPath] = useState(location.hash.slice(1))
  useEffect(() => {
    const go = () => { setPath(location.hash.slice(1)); scrollTo(0, 0) }
    addEventListener('hashchange', go)
    return () => removeEventListener('hashchange', go)
  }, [])
  if (!data) return <p className="loading">{failed ? 'The race data did not load. Reload the page to try again.' : 'Loading the grid…'}</p>
  const section = path.split('-')[0].replace(/^(race|driver|team)$/, '$1s')
  return (
    <SiteContext value={data}>
      <nav aria-label="Main">
        <a className="logo" href="#" aria-current={path ? undefined : 'page'}>Gridcast</a>
        <div className="scroll">{NAV.map(([to, text]) => <a key={to} href={`#${to}`} aria-current={section === to ? 'page' : undefined}><Icon name={to} />{text}</a>)}</div>
      </nav>
      <main><Page path={path} /></main>
      <footer className="band"><div className="wrap">
        <p>Results data from <a href="https://github.com/jolpica/jolpica-f1">Jolpica</a>, shared under CC BY-NC-SA 4.0. Updated {new Date(data.updated).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}.</p>
        <p>This website is unofficial and is not associated in any way with the Formula 1 companies. F1, FORMULA ONE, FORMULA 1, FIA FORMULA ONE WORLD CHAMPIONSHIP, GRAND PRIX and related marks are trade marks of Formula One Licensing B.V.</p>
        <p>Predictions are for fun. Please don't bet on them.</p>
      </div></footer>
    </SiteContext>
  )
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
