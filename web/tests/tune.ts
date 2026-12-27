/* Chooses the network's settings on 2022 to 2025, never the newest season: node tests/tune.ts */
import { readFileSync } from 'node:fs'
import { hits, Net, surprise, type Farm } from '../src/brain.ts'

const farm: Farm = JSON.parse(readFileSync(new URL('../public/data/colony.json', import.meta.url), 'utf8'))
const [SEEDS, EPOCHS, EVERY] = [[1, 2], 60, 10]
const only = process.argv[2]?.split(',').map(Number)

for (const places of [3]) for (const rate of [0.005, 0.01]) for (const memoryDecay of [0.05, 0.1, 0.3, 1]) {
  const decay = 0.3
  const curve = new Array(EPOCHS / EVERY).fill(0), right = [...curve]
  const years = only ?? [2022, 2023, 2024, 2025]
  for (const year of years) for (const first of SEEDS) {
    let seed = first * 7919
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    const check = farm.races.filter(r => r.season === year)
    const net = new Net(farm, farm.races.filter(r => r.season < year), random, { places, rate, decay, memoryDecay })
    for (let e = 1; e <= EPOCHS; e++) {
      for (const batch of net.epoch(8, random)) net.learn(batch)
      if (e % EVERY === 0) {
        curve[e / EVERY - 1] += surprise(check, net.score) / years.length / SEEDS.length
        right[e / EVERY - 1] += hits(check, net.score) / SEEDS.length
      }
    }
  }
  console.log(JSON.stringify({ places, rate, decay, memoryDecay, surprise: curve.map(v => +v.toFixed(3)), right }))
}
