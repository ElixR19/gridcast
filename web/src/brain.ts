/* The two models behind the ant farm, small enough to run in the browser. */

/** [driver, team, finish, ...clues] */
export type Row = number[]
export type FarmRace = { season: number; round: number; race: string; rows: Row[] }
type Branch = [clue: number, below: number, yes: Tree, no: Tree]
export type Tree = number | Branch
export type Farm = {
  season: number; clues: string[]; heat: number; halfLife: number; trees: Tree[]
  drivers: [id: string, name: string][]; teams: [id: string, name: string][]; races: FarmRace[]
  next: (FarmRace & { hasQuali: boolean }) | null
}

/** Turn scores into shares of the field that add up to 1. */
export function shares(scores: ArrayLike<number>) {
  const top = Math.max(...Array.from(scores))
  const parts = Array.from(scores, s => Math.exp(s - top))
  const total = parts.reduce((a, b) => a + b)
  return parts.map(p => p / total)
}

const winner = (race: FarmRace) => race.rows.findIndex(r => r[2] === 1)

/** How wrong a model was: 0 if it was sure of every winner, and higher the less it expected them. */
export function surprise(races: FarmRace[], score: (race: FarmRace) => ArrayLike<number>) {
  return races.reduce((sum, r) => sum - Math.log(Math.max(shares(score(r))[winner(r)], 1e-9)), 0) / races.length
}

export function hits(races: FarmRace[], score: (race: FarmRace) => ArrayLike<number>) {
  return races.filter(r => { const s = Array.from(score(r)); return s.indexOf(Math.max(...s)) === winner(r) }).length
}

/* ---------- Trees ---------- */

/** Walk one driver down one tree. `path` lists the turns taken, true for yes. */
export function walk(tree: Tree, row: Row) {
  const path: boolean[] = []
  while (typeof tree !== 'number') {
    // XGBoost compares 32-bit numbers, so round the same way or some drivers take the wrong turn.
    const yes = Math.fround(row[3 + tree[0]]) < Math.fround(tree[1])
    path.push(yes)
    tree = yes ? tree[2] : tree[3]
  }
  return { path, value: tree }
}

/* ---------- Neural network ---------- */

export const [HIDDEN_1, HIDDEN_2, MEMORY] = [8, 6, 2]

type Layer = { value: Float64Array; grad: Float64Array; mean: Float64Array; square: Float64Array; decay: number; group: number }

export type Settings = { places: number; rate: number; decay: number; memoryDecay: number }
// Picked by web/tests/tune.ts on 2022 to 2025, each predicted from the seasons before it.
export const SETTINGS: Settings = { places: 3, rate: 0.005, decay: 0.3, memoryDecay: 0.3 }
export const EPOCHS = 40

/**
 * A network with two hidden layers. Its inputs are the clues, plus two numbers it makes up
 * for every driver and every team (an embedding). They start at random and move as it learns.
 */
export class Net {
  inputs: number
  drivers: Layer; teams: Layer
  w1: Layer; b1: Layer; w2: Layer; b2: Layer; out: Layer
  steps = 0
  private mean: number[]
  private spread: number[]
  private newest: number

  farm: Farm; races: FarmRace[]; set: Settings

  constructor(farm: Farm, races: FarmRace[], random: () => number = Math.random, set = SETTINGS) {
    this.farm = farm; this.races = races; this.set = set
    const clues = farm.clues.length
    this.inputs = clues + 2 * MEMORY
    const make = (size: number, scale: number, decay = set.decay, group = 1): Layer => ({
      value: Float64Array.from({ length: size }, () => (random() * 2 - 1) * scale),
      grad: new Float64Array(size), mean: new Float64Array(size), square: new Float64Array(size), decay, group,
    })
    this.drivers = make(farm.drivers.length * MEMORY, 0.3, set.memoryDecay, MEMORY)
    this.teams = make(farm.teams.length * MEMORY, 0.3, set.memoryDecay, MEMORY)
    this.w1 = make(this.inputs * HIDDEN_1, 0.5); this.b1 = make(HIDDEN_1, 0, 0)
    this.w2 = make(HIDDEN_1 * HIDDEN_2, 0.5); this.b2 = make(HIDDEN_2, 0, 0)
    this.out = make(HIDDEN_2, 0.3)
    // Somebody it never studies stays at zero, meaning "nothing known".
    const known = [0, 1].map(column => new Set(races.flatMap(r => r.rows.map(row => row[column]))))
    ;[this.drivers, this.teams].forEach((layer, n) => layer.value.forEach((_, i) => { if (!known[n].has(Math.floor(i / MEMORY))) layer.value[i] = 0 }))
    this.newest = Math.max(...races.map(r => r.season))
    const rows = races.flatMap(r => r.rows)
    this.mean = farm.clues.map((_, i) => rows.reduce((n, r) => n + r[3 + i], 0) / rows.length)
    this.spread = farm.clues.map((_, i) => Math.sqrt(rows.reduce((n, r) => n + (r[3 + i] - this.mean[i]) ** 2, 0) / rows.length) || 1)
  }

  /** One driver through every layer. */
  forward(row: Row) {
    const x = new Float64Array(this.inputs), h1 = new Float64Array(HIDDEN_1), h2 = new Float64Array(HIDDEN_2)
    const clues = this.mean.length
    for (let i = 0; i < clues; i++) x[i] = (row[3 + i] - this.mean[i]) / this.spread[i]
    for (let m = 0; m < MEMORY; m++) {
      x[clues + m] = this.drivers.value[row[0] * MEMORY + m]
      x[clues + MEMORY + m] = this.teams.value[row[1] * MEMORY + m]
    }
    for (let j = 0; j < HIDDEN_1; j++) {
      let sum = this.b1.value[j]
      for (let i = 0; i < x.length; i++) sum += x[i] * this.w1.value[i * HIDDEN_1 + j]
      h1[j] = Math.tanh(sum)
    }
    let score = 0
    for (let k = 0; k < HIDDEN_2; k++) {
      let sum = this.b2.value[k]
      for (let j = 0; j < HIDDEN_1; j++) sum += h1[j] * this.w2.value[j * HIDDEN_2 + k]
      h2[k] = Math.tanh(sum)
      score += h2[k] * this.out.value[k]
    }
    return { x, h1, h2, score }
  }

  score = (race: FarmRace) => race.rows.map(r => this.forward(r).score)

  /**
   * Guess the top three of some races, then send the mistakes back up through the layers.
   * Returns the blame for each driver of the last race: above 0 means it was rated too high.
   */
  learn(batch: FarmRace[]) {
    const blames = batch.map(race => this.backward(race, 0.5 ** ((this.newest - race.season) / this.farm.halfLife) / batch.length))
    this.steps++
    for (const layer of [this.drivers, this.teams, this.w1, this.b1, this.w2, this.b2, this.out]) this.nudge(layer)
    return blames.at(-1)!
  }

  backward(race: FarmRace, weight: number) {
    const passes = race.rows.map(r => this.forward(r))
    const blame = new Float64Array(race.rows.length)
    const left = race.rows.map((_, i) => i).sort((a, b) => race.rows[a][2] - race.rows[b][2])
    for (let place = 0; place < this.set.places && left.length > 1; place++) {
      shares(left.map(i => passes[i].score)).forEach((p, n) => { blame[left[n]] += p })
      blame[left.shift()!] -= 1
    }
    const clues = this.mean.length
    race.rows.forEach((row, r) => {
      const { x, h1, h2 } = passes[r]
      const d1 = new Float64Array(HIDDEN_1)
      const err = blame[r] * weight
      for (let k = 0; k < HIDDEN_2; k++) {
        this.out.grad[k] += err * h2[k]
        const d2 = err * this.out.value[k] * (1 - h2[k] ** 2)
        this.b2.grad[k] += d2
        for (let j = 0; j < HIDDEN_1; j++) {
          this.w2.grad[j * HIDDEN_2 + k] += d2 * h1[j]
          d1[j] += d2 * this.w2.value[j * HIDDEN_2 + k]
        }
      }
      for (let j = 0; j < HIDDEN_1; j++) {
        d1[j] *= 1 - h1[j] ** 2
        this.b1.grad[j] += d1[j]
        for (let i = 0; i < x.length; i++) {
          this.w1.grad[i * HIDDEN_1 + j] += d1[j] * x[i]
          const back = d1[j] * this.w1.value[i * HIDDEN_1 + j]
          if (i >= clues + MEMORY) this.teams.grad[row[1] * MEMORY + i - clues - MEMORY] += back
          else if (i >= clues) this.drivers.grad[row[0] * MEMORY + i - clues] += back
        }
      }
    })
    return blame
  }

  /** Adam: move each weight a little against its share of the mistake. */
  private nudge({ value, grad, mean, square, decay, group }: Layer) {
    const [a, b] = [0.9, 0.99]
    for (let i = 0; i < value.length; i++) {
      mean[i] = a * mean[i] + (1 - a) * grad[i]
      square[i] = b * square[i] + (1 - b) * grad[i] ** 2
    }
    for (let i = 0; i < value.length; i++) {
      // The two numbers of an embedding share one step size, so it can move in any direction.
      const start = i - (i % group)
      const size = group === 1 ? square[i] : Math.max(...square.subarray(start, start + group))
      const step = mean[i] / (1 - a ** this.steps) / (Math.sqrt(size / (1 - b ** this.steps)) + 1e-8)
      value[i] -= this.set.rate * (step + decay * value[i])
      grad[i] = 0
    }
  }

  /** One pass over every training race in a fresh random order. */
  *epoch(size = 8, random: () => number = Math.random) {
    const order = this.races.map(r => [random(), r] as const).sort((a, b) => a[0] - b[0]).map(o => o[1])
    for (let i = 0; i < order.length; i += size) yield order.slice(i, i + size)
  }
}
