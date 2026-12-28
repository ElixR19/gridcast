import { createContext, useContext, useEffect, useState } from 'react'

export type Why = Record<string, number>
export type Entry = {
  id: string; name: string; code: string; team: string
  quali?: number; grid?: number; finish?: number; dnf?: boolean
  before: number; beforePodium: number; pole: number; whyBefore: Why; risk: number
  win?: number; podium?: number; why?: Why
}
export type Race = {
  season: number; round: number; race: string; date: string; circuit: string; upcoming: boolean; drivers: Entry[]
}
export type Totals = { starts: number; wins: number; podiums: number; poles: number; points: number; dnfs: number }
export type Driver = {
  name: string; code: string; number: string | null; nationality: string | null; born: string | null
  team: string; racing: boolean; career: Totals; year: Totals
  results: { round: number; finish: number; dnf: boolean; grid: number }[]
  bestTrack: { circuit: string; average: number; races: number } | null
  mate?: { mate: string; quali: [number, number]; race: [number, number] }
}
export type Team = {
  name: string; colour: string; car?: string; power?: string; note?: string
  all?: Totals; year?: Totals; drivers?: string[]
}
export type Record_ = {
  races: number; hits: number; top3: number; gridHits: number; earlyHits: number; poleHits: number
}
export type Site = {
  updated: string; season: number; coming: number; next: Race | null
  calendar: { round: number; race: string; date: string; time: string | null; circuit: string; sprint: boolean }[]
  circuits: Record<string, { name: string; short: string; place: string; country: string }>
  drivers: Record<string, Driver>; teams: Record<string, Team>
  standings: {
    drivers: { id: string; team: string; points: number; wins: number }[]
    teams: { id: string; points: number; wins: number }[]
  }
  progress: { races: string[]; drivers: Record<string, number[]>; teams: Record<string, number[]> }
  record: Record<string, Record_>
  calibration: { said: number; happened: number; count: number }[]
  facts: { circuit: string | null; text: string }[]
  replays: Record<string, number[]>; sprints: number[]
}
export type LapCar = {
  id: string; name: string; code: string; number: string; team: string
  grid: number; finish: number; status: string; dnf: boolean
  /** Seconds since the start at which each lap was finished. */
  laps: number[]
  tyres: [compound: string, from: number, to: number, age: number][]
  stops: [lap: number, still: number | null, lane: number | null][]
}
export type LapRace = {
  season: number; round: number; race: string; date: string; circuit: string; cars: LapCar[]
  cautions: [kind: 'SC' | 'VSC' | 'RED', from: number, to: number][]
  weather: { air: number | null; track: number | null; rain: boolean }
}
export type Shape = [x: number, y: number][]
type Pick = { id: string; name: string; team: string; won: boolean }
export type Track = {
  shape: Shape | null; timed: { safety: boolean; rain: boolean; stops: number }[]
  past: { season: number; round: number; race: string; id: string; name: string; team: string; grid: number; laps: number; pole: string | null }[]
  picks: { season: number; round: number; race: string; model: Pick; first: Pick }[]; moved?: number
}

export const SiteContext = createContext<Site>(null!)
export const useSite = () => useContext(SiteContext)

/** Small things kept on the visitor's own device. Falls back to memory where storage is blocked. */
const memory: Record<string, string> = {}
export function remember(key: string, value: unknown) {
  memory[key] = JSON.stringify(value)
  try { localStorage.setItem(`gridcast.${key}`, memory[key]) } catch { /* private window or a sandboxed preview */ }
}
export function recall<T>(key: string, fallback: T): T {
  let text: string | null | undefined = memory[key]
  try { text ??= localStorage.getItem(`gridcast.${key}`) } catch { /* as above */ }
  try { return text ? JSON.parse(text) : fallback } catch { return fallback }
}

const cache = new Map<string, Promise<unknown>>()
export function getJson<T>(name: string): Promise<T> {
  if (!cache.has(name)) {
    const request = fetch(`${import.meta.env.BASE_URL}data/${name}.json`).then(r => {
      if (!r.ok) throw new Error(`${name}.json answered ${r.status}`)
      return r.json()
    })
    request.catch(() => cache.delete(name))
    cache.set(name, request)
  }
  return cache.get(name) as Promise<T>
}

export function useJson<T>(name: string) {
  const [state, set] = useState<{ name: string; data?: T; failed?: boolean }>({ name })
  useEffect(() => {
    let live = true
    getJson<T>(name).then(data => live && set({ name, data }), () => live && set({ name, failed: true }))
    return () => { live = false }
  }, [name])
  return state.name === name ? state : { name }
}

export const slug = (id: string) => id.replaceAll('_', '-')
export const surname = (name: string) => name.split(' ').slice(1).join(' ').replace('Kimi ', '')
// Nothing is impossible or certain in a forecast, so the ends read <1% and >99%.
export const pct = (p: number) => (p < 0.01 ? '<1%' : p > 0.99 ? '>99%' : `${Math.round(p * 100)}%`)
export const code = (name: string) => surname(name).normalize('NFD').replace(/[^a-z]/gi, '').slice(0, 3).toUpperCase()
export const num = (n: number) => n.toLocaleString('en-GB', { maximumFractionDigits: 1 })

const day = (iso: string) => new Date(`${iso}T12:00:00`) // noon, so no time zone moves the date
export const shortDate = (iso: string) => day(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
export const longDate = (iso: string) =>
  day(iso).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
export const daysUntil = (iso: string) => {
  const today = new Date()
  today.setHours(12, 0, 0, 0)
  return Math.round((day(iso).getTime() - today.getTime()) / 864e5)
}
