/* node --test tests/brain.test.ts */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { EPOCHS, hits, Net, shares, surprise, walk, type Farm } from '../src/brain.ts'

const farm: Farm = JSON.parse(readFileSync(new URL('../public/data/colony.json', import.meta.url), 'utf8'))
const [past, unseen] = [farm.races.filter(r => r.season < farm.season), farm.races.filter(r => r.season === farm.season)]
const seeded = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647

test('the network sends its mistakes back correctly', () => {
  const net = new Net(farm, past, seeded(5))
  for (const batch of net.epoch(8, seeded(6))) net.learn(batch)
  const race = past[40]
  // The loss that learn() reduces: how unexpected each of the top three was, given who was left.
  const loss = () => {
    const rows = race.rows.map((r, i) => [r[2], net.forward(race.rows[i]).score]).sort((a, b) => a[0] - b[0]).map(r => r[1])
    return [0, 1, 2].reduce((n, place) => n - Math.log(shares(rows.slice(place))[0]), 0)
  }
  net.backward(race, 1)
  for (const layer of [net.w1, net.b1, net.w2, net.b2, net.out, net.drivers, net.teams]) {
    const i = layer.grad.reduce((best, g, n) => (Math.abs(g) > Math.abs(layer.grad[best]) ? n : best), 0)
    const [was, step] = [layer.value[i], 1e-5]
    layer.value[i] = was + step; const up = loss()
    layer.value[i] = was - step; const down = loss()
    layer.value[i] = was
    assert.ok(Math.abs((up - down) / (2 * step) - layer.grad[i]) < 1e-5)
  }
})

test('both models learn, and beat a blind guess on unseen races', () => {
  const blind = surprise(unseen, r => r.rows.map(() => 0))
  const trees = (r: Farm['races'][0]) => r.rows.map(row => farm.heat * farm.trees.reduce<number>((n, t) => n + walk(t, row).value, 0))
  const net = new Net(farm, past, seeded(11))
  const before = surprise(past, net.score)
  for (let e = 0; e < EPOCHS; e++) for (const batch of net.epoch(8, seeded(e + 20))) net.learn(batch)
  console.log({ blind, trees: surprise(unseen, trees), treeHits: hits(unseen, trees), net: surprise(unseen, net.score), netHits: hits(unseen, net.score), of: unseen.length })
  assert.ok(surprise(past, net.score) < before / 1.5)
  assert.ok(surprise(unseen, net.score) < blind / 1.5)
  assert.ok(surprise(unseen, trees) < blind / 1.5)
})
