import type { Row, Tree } from './brain'
import { pct } from './data'

/* The model's inputs in plain words. Shared by the ant farm and the what-if machine. */

type Clue = { short: string; name: string; about: string; say: (v: number) => string; ask: (limit: number) => string }
const one = (v: number) => (Math.abs(v) < 0.05 ? '0' : v.toFixed(1))
const gap = (v: number) => `${Math.abs(v).toFixed(2)}%`

export const CLUES: Record<string, Clue> = {
  drv_points: {
    short: 'Form', name: 'Recent points', about: 'Points per race lately, with the newest races counting most.',
    say: v => `${one(v * 25)} a race`, ask: t => `Scoring under ${one(t * 25)} points a race?`,
  },
  team_points: {
    short: 'Car', name: 'Car strength', about: "Points per car for the whole team lately, which shows how good the car is.",
    say: v => `${one(v * 25)} a car`, ask: t => `Car scoring under ${one(t * 25)} points a race?`,
  },
  champ_share: {
    short: 'Title', name: 'Title position', about: "The driver's points as a share of the championship leader's.",
    say: v => `${Math.round(v * 100)}%`, ask: t => `Under ${pct(t)} of the leader's points?`,
  },
  drv_vs_mate: {
    short: 'Mate', name: 'Against teammate', about: 'Usual gap to the teammate in qualifying. Same car, so it shows the driver.',
    say: v => (Math.abs(v) < 0.005 ? 'Level' : `${gap(v)} ${v < 0 ? 'faster' : 'slower'}`),
    ask: t => (t <= 0 ? `Over ${gap(t)} faster than teammate?` : `Less than ${gap(t)} slower than teammate?`),
  },
  drv_dnf: {
    short: 'Fails', name: 'Retirements', about: 'How often the driver has failed to finish lately.',
    say: v => `${Math.round(v * 100)}%`, ask: t => `Retires from under ${pct(t)} of races?`,
  },
  quali_gap: {
    short: 'Pace', name: 'Qualifying pace', about: 'How far off the fastest lap the driver was in qualifying.',
    say: v => (v < 0.005 ? 'Fastest' : `+${gap(v)}`), ask: t => `Within ${gap(t)} of the fastest lap?`,
  },
  grid: {
    short: 'Grid', name: 'Starting place', about: 'Where the car starts. The most useful clue of all.',
    say: v => `P${Math.round(Math.exp(v))}`,
    ask: t => { const n = Math.round(Math.exp(t)) - 1; return n <= 1 ? 'Starts first?' : `Starts in the top ${n}?` },
  },
  front_row: {
    short: 'Row 1', name: 'Front row', about: 'Whether the car starts first or second, with clear road ahead.',
    say: v => (v ? 'Yes' : 'No'), ask: () => 'Starts behind the front row?',
  },
  grid_loss: {
    short: 'Drop', name: 'Grid penalty', about: 'Places lost between qualifying and the grid. A fast car starting low can climb.',
    say: v => (v ? `${v} places` : 'None'), ask: t => (t <= 1 ? 'No grid penalty?' : `Dropped under ${Math.ceil(t)} grid places?`),
  },
}

export const question = (tree: Tree, clues: string[]) =>
  typeof tree === 'number' ? 'No more questions' : CLUES[clues[tree[0]]].ask(tree[1])

export const clueText = (row: Row, i: number, clues: string[]) => CLUES[clues[i]].say(row[3 + i])
