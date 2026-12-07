import { assert, test } from 'orca/testing'
import { buildIssueWaves, type WaveIssueInput } from '../src/worker/build.ts'
import type { IssueWaveGroup } from '../src/worker/model.ts'

function item(
  number: number,
  blockedBy: number[] = [],
  overrides: Partial<WaveIssueInput> = {}
): WaveIssueInput {
  return {
    number,
    state: 'open',
    blockedBy,
    root: number,
    epic: false,
    groupTitle: `#${number}`,
    ...overrides
  }
}

function groupOf(groups: IssueWaveGroup[], number: number): IssueWaveGroup {
  const found = groups.find((group) => group.waves.some((wave) => wave.issueNumbers.includes(number)))
  assert.ok(found, `issue #${number} is in no wave group`)
  return found as IssueWaveGroup
}

/** Just the wave boundaries: [[numbers in wave 1], [numbers in wave 2], ...]. */
function waveNumbers(groups: IssueWaveGroup[]): number[][] {
  const waves = new Map<number, number[]>()
  for (const group of groups) {
    for (const wave of group.waves) {
      waves.set(wave.index, [...(waves.get(wave.index) ?? []), ...wave.issueNumbers])
    }
  }
  return [...waves.entries()]
    .sort(([a], [b]) => a - b)
    .map(([, numbers]) => numbers.sort((a, b) => a - b))
}

test('a blocking chain becomes one issue per wave', () => {
  const groups = buildIssueWaves([item(3, [2]), item(2, [1]), item(1)])

  assert.deepEqual(waveNumbers(groups), [[1], [2], [3]])
  assert.deepEqual(groups.map((group) => [group.key, group.kind, group.title]), [
    ['orphan', 'orphan', '未归入 epic']
  ])
})

test('parallel branches share a wave and merge into the next one', () => {
  const groups = buildIssueWaves([item(4, [2]), item(3, [1]), item(2), item(1)])

  assert.deepEqual(waveNumbers(groups), [
    [1, 2],
    [3, 4]
  ])
})

test('cross-epic blocking participates in the global layering', () => {
  const groups = buildIssueWaves([
    item(101, [], { root: 100, epic: true, groupTitle: 'Epic A' }),
    item(100, [], { root: 100, epic: true, groupTitle: 'Epic A' }),
    item(201, [101], { root: 200, epic: true, groupTitle: 'Epic B' }),
    item(200, [], { root: 200, epic: true, groupTitle: 'Epic B' })
  ])

  // The epic roots #100 and #200 are titles, so they take no wave slot.
  assert.deepEqual(waveNumbers(groups), [[101], [201]])
  const epicA = groups.find((group) => group.key === 'epic:100')
  const epicB = groups.find((group) => group.key === 'epic:200')
  assert.deepEqual(epicA?.waves, [{ index: 1, issueNumbers: [101] }])
  assert.deepEqual(epicB?.waves, [{ index: 2, issueNumbers: [201] }])
})

test('an epic root becomes the block title and never occupies a wave', () => {
  const groups = buildIssueWaves([
    item(100, [], { root: 100, epic: true, groupTitle: 'Epic' }),
    item(101, [100], { root: 100, epic: true, groupTitle: 'Epic' }),
    item(102, [101], { root: 100, epic: true, groupTitle: 'Epic' })
  ])

  assert.deepEqual(waveNumbers(groups), [[101], [102]])
  assert.equal(groups.length, 1)
  assert.equal(groups[0].key, 'epic:100')
  assert.equal(groups[0].title, 'Epic')
  assert.equal(
    groups[0].waves.some((wave) => wave.issueNumbers.includes(100)),
    false
  )
})

test('a visible closed blocker is already satisfied', () => {
  const groups = buildIssueWaves([
    item(1, [], { state: 'closed' }),
    item(2, [1])
  ])

  assert.deepEqual(waveNumbers(groups), [[1, 2]])
})

test('a blocker filtered out of the visible set counts as closed', () => {
  const groups = buildIssueWaves([item(2, [1])])

  assert.deepEqual(waveNumbers(groups), [[2]])
})

test('a blocking cycle is emptied into one wave and flagged, never looping', () => {
  const groups = buildIssueWaves([item(9), item(3, [2]), item(2, [1]), item(1, [2])])

  assert.deepEqual(waveNumbers(groups), [[9], [1, 2, 3]])
  const cycleWave = groups
    .flatMap((group) => group.waves)
    .find((wave) => wave.issueNumbers.includes(1))
  assert.equal(cycleWave?.cycle, true)
  assert.equal(cycleWave?.index, 2)
})

test('each wave sorts its issue numbers ascending, regardless of input order', () => {
  const groups = buildIssueWaves([item(30), item(10), item(20), item(15, [40]), item(40)])

  assert.deepEqual(waveNumbers(groups), [
    [10, 20, 30, 40],
    [15]
  ])
})

test('epic groups sort by root, orphans go last, and empty waves are skipped', () => {
  const groups = buildIssueWaves([
    item(300, [], { root: 300, epic: true, groupTitle: 'Gamma' }),
    item(201, [101], { root: 200, epic: true, groupTitle: 'Beta' }),
    item(101, [], { root: 100, epic: true, groupTitle: 'Alpha' }),
    item(400),
    item(100, [], { root: 100, epic: true, groupTitle: 'Alpha' }),
    item(200, [], { root: 200, epic: true, groupTitle: 'Beta' }),
    item(301, [], { root: 300, epic: true, groupTitle: 'Gamma' })
  ])

  assert.deepEqual(
    groups.map((group) => ({ key: group.key, title: group.title, kind: group.kind })),
    [
      { key: 'epic:100', title: 'Alpha', kind: 'epic' },
      { key: 'epic:200', title: 'Beta', kind: 'epic' },
      { key: 'epic:300', title: 'Gamma', kind: 'epic' },
      { key: 'orphan', title: '未归入 epic', kind: 'orphan' }
    ]
  )
  // Beta has no issue in the global first wave, so its list starts at index 2.
  assert.deepEqual(groups.find((group) => group.key === 'epic:200')?.waves, [
    { index: 2, issueNumbers: [201] }
  ])
  assert.deepEqual(groups.find((group) => group.key === 'epic:300')?.waves, [
    { index: 1, issueNumbers: [301] }
  ])
  assert.deepEqual(groups.find((group) => group.key === 'orphan')?.waves, [
    { index: 1, issueNumbers: [400] }
  ])
})

test('a closed issue joins the first wave without blocking anyone', () => {
  const groups = buildIssueWaves([
    item(1),
    item(2, [1]),
    item(3, [], { state: 'closed', root: 2, epic: false, groupTitle: '#3' })
  ])

  assert.deepEqual(waveNumbers(groups), [[1, 3], [2]])
  assert.equal(groupOf(groups, 3).waves[0].index, 1)
})
