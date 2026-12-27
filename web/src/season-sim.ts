/* Plays out a season many times. Each driver's strength comes from the early race forecast. */

export type Entrant = { id: string; team: string; score: number; risk: number; points: number }
export type Tally = { seasons: number; titles: number[]; points: number[]; teamTitles: Record<string, number>; teamPoints: Record<string, number> }

const RACE = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1]
const SPRINT = [8, 7, 6, 5, 4, 3, 2, 1]
// Form at the start of a season is only a guess, so every played season shifts teams and drivers a little.
// The size was checked against the 2016 to 2026 titles, see pipeline/title_check.py.
const SHIFT = 0.5

const bell = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random())

export const blankTally = (field: Entrant[]): Tally => ({ seasons: 0, titles: field.map(() => 0), points: field.map(() => 0), teamTitles: {}, teamPoints: {} })

/** Play `count` more seasons and add them to the tally. `sprints` says, for each race left, if it also has a sprint. */
export function play(field: Entrant[], sprints: boolean[], count: number, tally: Tally) {
  const n = field.length
  const teams = [...new Set(field.map(d => d.team))]
  const team = field.map(d => teams.indexOf(d.team))
  const speed = new Float64Array(n), draw = new Float64Array(n), total = new Float64Array(n)
  const heat = (prizes: number[]) => {
    // A random draw added to each strength gives finishing orders that match the model's chances.
    for (let i = 0; i < n; i++) draw[i] = Math.random() < field[i].risk ? -Infinity : speed[i] - Math.log(-Math.log(Math.random()))
    for (const prize of prizes) {
      let best = 0
      for (let i = 1; i < n; i++) if (draw[i] > draw[best]) best = i
      if (draw[best] === -Infinity) break
      total[best] += prize
      draw[best] = -Infinity
    }
  }
  for (let s = 0; s < count; s++) {
    const shift = teams.map(() => bell() * SHIFT)
    for (let i = 0; i < n; i++) { speed[i] = field[i].score + shift[team[i]] + bell() * SHIFT; total[i] = field[i].points }
    for (const sprint of sprints) { heat(RACE); if (sprint) heat(SPRINT) }
    let best = 0
    const sums = teams.map(() => 0)
    for (let i = 0; i < n; i++) { if (total[i] > total[best]) best = i; tally.points[i] += total[i]; sums[team[i]] += total[i] }
    tally.titles[best]++
    const top = teams[sums.indexOf(Math.max(...sums))]
    tally.teamTitles[top] = (tally.teamTitles[top] ?? 0) + 1
    teams.forEach((t, k) => { tally.teamPoints[t] = (tally.teamPoints[t] ?? 0) + sums[k] })
  }
  tally.seasons += count
}
