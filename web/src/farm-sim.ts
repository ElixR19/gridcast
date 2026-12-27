import { SPREAD } from './farm-draw'
import { EPOCHS, HIDDEN_1, HIDDEN_2, hits, MEMORY, Net, shares, surprise, walk, type Farm, type FarmRace, type Row } from './brain'

/* The ant farm's clock. It runs the real models and keeps track of where the ants are. */

export type Colony = 'trees' | 'net'
export type Run = 'train' | 'test'
export type Point = [learned: number, studied: number, unseen: number]

const BATCH = 8
const pickBy = (weights: number[]) => {
  let left = Math.random() * weights.reduce((a, b) => a + b, 0)
  return Math.max(0, weights.findIndex(w => (left -= w) <= 0))
}

export class Sim {
  farm: Farm
  past: FarmRace[]; unseen: FarmRace[]
  colony: Colony = 'trees'
  run: Run = 'train'
  race!: FarmRace
  /** Position in race.rows of the driver being followed. */
  focus = 0
  /** Ants walk down, the answer is shown, then in training the mistakes walk back up. */
  phase: 'down' | 'answer' | 'up' | 'end' = 'down'
  wave = 0
  loop = 0
  /** Trees dug (or used), or batches of races studied. */
  done = 0
  /** The tree the ants are walking through. */
  tree = 0
  playing = true
  speed = 1
  /** Goes up whenever the tunnels may have changed. */
  version = 0
  net!: Net
  trainedNet = false
  curves: Record<Colony, Point[]> = { trees: [], net: [] }
  /** Unseen races tried so far, and whether the pick won. */
  results: Record<Colony, Map<number, boolean>> = { trees: new Map(), net: new Map() }
  routes: number[][] = []
  private target = 0
  private clock = 0
  private stepping = false
  private runs = 0
  private batches: Iterator<FarmRace[]> | null = null
  private last: FarmRace[] = []
  private totals = new Map<FarmRace, Float64Array>()
  private counted = 0
  private onBeat: () => void
  private sinceBeat = 0

  constructor(farm: Farm, onBeat: () => void) {
    this.farm = farm
    this.onBeat = onBeat
    this.past = farm.races.filter(r => r.season < farm.season)
    this.unseen = farm.races.filter(r => r.season === farm.season)
    this.start('trees', 'train')
  }

  get segments() { return this.colony === 'trees' ? 5 : 4 }
  get total() { return this.colony === 'trees' ? this.farm.trees.length : EPOCHS * Math.ceil(this.past.length / BATCH) }
  get slow() { return this.run === 'train' ? this.loop < 2 : this.runs === 0 && this.loop < 2 }

  start(colony: Colony, run: Run) {
    Object.assign(this, { colony, run, phase: 'down', wave: 0, loop: 0, done: 0, tree: 0, target: 1, clock: 0, runs: 0, counted: 0 })
    if (run === 'train') {
      this.curves[colony] = []
      if (colony === 'net') { this.freshNet(); this.last = this.nextBatch() }
      this.load(colony === 'net' ? this.last.at(-1)! : this.past[Math.floor(Math.random() * this.past.length)])
      this.totals.clear()
      this.mark()
    } else {
      if (colony === 'net' && !this.trainedNet) { this.freshNet(); while (this.net.steps < this.total) this.net.learn(this.nextBatch()); this.trainedNet = true }
      this.results[colony] = new Map()
      this.load(this.unseen[0])
    }
    this.beat()
  }

  /** Test one unseen race, picked by the visitor. */
  open(index: number) {
    this.runs = 0
    this.nextRace(index)
    this.beat()
  }

  follow(index: number) {
    this.focus = index
    this.beat()
  }

  step() {
    this.playing = false
    if (this.phase === 'end') return
    this.stepping = true
  }

  private nextRace(index: number) {
    Object.assign(this, { phase: 'down', wave: 0, loop: 0, done: 0, tree: 0, target: 1, clock: 0 })
    this.load(this.unseen[index])
  }

  private freshNet() {
    this.net = new Net(this.farm, this.past)
    this.trainedNet = false
    this.batches = null
  }

  private nextBatch(): FarmRace[] {
    const next = this.batches?.next()
    if (next && !next.done) return next.value
    this.batches = this.net.epoch(BATCH)
    return this.batches.next().value!
  }

  private load(race: FarmRace) {
    const was = this.race?.rows[this.focus]?.[0]
    this.race = race
    const same = race.rows.findIndex(r => r[0] === was)
    const front = this.farm.clues.indexOf('grid') + 3
    // Follow the car that starts first, unless the visitor is following someone who is in this race.
    this.focus = this.run === 'test' && same >= 0 && this.runs > 0 ? same : race.rows.reduce((best, r, i) => (r[front] < race.rows[best][front] ? i : best), 0)
    this.plan()
  }

  /** Choose which tunnels each ant takes. In a tree the route is fixed by the driver's clues. */
  private plan() {
    this.version++
    if (this.colony === 'trees') {
      const tree = this.farm.trees[this.tree]
      this.routes = this.race.rows.map(row => {
        const [a, b] = walk(tree, row).path
        return [typeof tree === 'number' ? 0 : tree[0], 0, a ? 0 : 1, (a ? 0 : 2) + (b ?? true ? 0 : 1)]
      })
      return
    }
    // Busy tunnels are the ones that carry the most signal for that driver.
    const { w1, w2, inputs } = this.net
    this.routes = this.race.rows.flatMap(row => {
      const { x, h1, h2 } = this.net.forward(row)
      return [0, 1, 2].map(() => {
        const from = Array.from(x, (v, i) => Math.abs(v) * w1.value.subarray(i * HIDDEN_1, (i + 1) * HIDDEN_1).reduce((n, w) => n + Math.abs(w), 0))
        const i = pickBy(from)
        const j = pickBy(Array.from(h1, (v, n) => Math.abs(v * w1.value[i * HIDDEN_1 + n])))
        const k = pickBy(Array.from(h2, (v, n) => Math.abs(v * w2.value[j * HIDDEN_2 + n])))
        const clues = inputs - 2 * MEMORY
        return [i < clues ? i : clues + Math.floor((i - clues) / MEMORY), j, k]
      })
    })
  }

  /** Every driver's chance right now, or null while the network has not answered yet. */
  chances(): number[] | null {
    if (this.colony === 'net') return this.phase === 'down' ? null : shares(this.net.score(this.race))
    return shares(this.race.rows.map(row => this.treeScore(row, this.done)))
  }

  treeScore(row: Row, count: number) {
    let sum = 0
    for (let t = 0; t < count; t++) sum += walk(this.farm.trees[t], row).value
    return sum * this.farm.heat
  }

  /** What one tree adds to a driver's score. */
  leaf = (tree: number, row: Row) => walk(this.farm.trees[tree], row).value

  /** Add a point to the learning curve. */
  private mark() {
    let score = (race: FarmRace): ArrayLike<number> => this.net.score(race)
    if (this.colony === 'trees') {
      const { trees, races, heat } = this.farm
      for (const race of races) {
        const sums = this.totals.get(race) ?? new Float64Array(race.rows.length)
        race.rows.forEach((row, i) => { for (let t = this.counted; t < this.done; t++) sums[i] += heat * walk(trees[t], row).value })
        this.totals.set(race, sums)
      }
      this.counted = this.done
      score = race => this.totals.get(race)!
    }
    this.curves[this.colony].push([this.done, surprise(this.past, score), surprise(this.unseen, score)])
  }

  /** Learn up to `goal`, so the tunnels change a little on every frame. */
  private learn(goal: number) {
    const from = this.done
    while (this.done < goal) {
      if (this.colony === 'net' && this.run === 'train') { this.net.learn(this.last); this.last = this.nextBatch() }
      this.done++
    }
    if (this.done === from) return
    this.version++
    const point = this.curves[this.colony].at(-1)
    if (this.run === 'train' && (!point || this.done - point[0] >= this.total / 60 || this.done === this.total || this.done < 6)) this.mark()
  }

  tick(seconds: number) {
    if (!this.playing && !this.stepping) return
    if (this.phase === 'end') return
    const before = this.stage
    const dt = Math.min(seconds, 0.1) * this.speed
    const pace = !this.slow ? 0.4 : this.loop === 0 ? 1.5 : 0.8
    const reach = this.segments + SPREAD
    if (this.phase === 'down') {
      this.wave = Math.min(reach, this.wave + dt / pace)
      const later = this.run === 'test' && this.colony === 'trees' && this.target > this.tree + 1
      if (later) this.learn(Math.floor(this.tree + (this.target - this.tree) * (this.wave / reach)))
      if (this.wave === reach) {
        if (this.colony === 'trees') this.learn(this.run === 'test' ? this.target : this.tree + 1)
        const more = this.run === 'test' && this.colony === 'trees' && this.done < this.total
        if (more) this.again()
        else { this.phase = 'answer'; this.clock = 0; if (this.run === 'test') this.score() }
      }
    } else if (this.phase === 'answer') {
      this.clock += dt
      if (this.clock > (this.run === 'test' ? (this.runs === 0 ? 4 : 1.6) : this.slow ? 2.4 : 0.3)) {
        if (this.run === 'train') this.phase = 'up'
        else {
          const next = this.unseen.findIndex((_, i) => !this.results[this.colony].has(i))
          this.runs++
          if (next < 0) this.phase = 'end'
          else this.nextRace(next)
        }
      }
    } else {
      this.wave = Math.max(0, this.wave - dt / (pace * 0.7))
      this.learn(Math.floor(this.tree + 1 + (this.target - this.tree - 1) * (1 - this.wave / reach)))
      if (this.wave === 0) {
        this.learn(this.target)
        if (this.done >= this.total) { this.phase = 'end'; if (this.colony === 'net') this.trainedNet = true }
        else {
          this.race = this.colony === 'net' ? this.last.at(-1)! : this.past[Math.floor(Math.random() * this.past.length)]
          this.again()
          this.load(this.race)
        }
      }
    }
    if (this.stepping && this.stage !== before) this.stepping = false
    this.sinceBeat += seconds
    if (this.stage !== before || this.sinceBeat > 0.15) this.beat()
  }

  /** Next lap for the ants. Each one covers more trees or races than the last. */
  private again() {
    this.loop++
    this.wave = 0
    this.phase = 'down'
    this.tree = this.done
    const laps = this.run === 'train' ? 16 : this.runs === 0 ? 6 : 3
    this.target = Math.min(this.total, Math.max(this.done + 1, Math.round(this.total ** (this.loop / (laps - 1)))))
    this.plan()
  }

  private score() {
    const at = this.unseen.indexOf(this.race)
    const chances = this.chances()!
    this.results[this.colony].set(at, this.race.rows[chances.indexOf(Math.max(...chances))][2] === 1)
  }

  get stage() { return `${this.phase}${this.phase === 'down' || this.phase === 'up' ? Math.min(Math.floor(this.wave), this.segments - 1) : ''}-${this.loop}-${this.race.season}-${this.race.round}` }

  /** Unseen winners picked by the finished model. */
  finalHits(colony: Colony) {
    return hits(this.unseen, colony === 'net' ? this.net.score : r => r.rows.map(row => this.treeScore(row, this.farm.trees.length)))
  }

  private beat() {
    this.sinceBeat = 0
    this.onBeat()
  }
}
