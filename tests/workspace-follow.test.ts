import { assert, test } from 'orca/testing'
import { shouldFollowWorkspace } from '../src/ui/workspace-follow.ts'

test('a different workspace with no override moves the board to it', () => {
  assert.equal(shouldFollowWorkspace('w1', 'w2', ''), true)
})

test('the same workspace keeps the board where it is', () => {
  assert.equal(shouldFollowWorkspace('w1', 'w1', ''), false)
})

test('an override keeps the board on the fixed repo', () => {
  assert.equal(shouldFollowWorkspace('w1', 'w2', 'acme/widgets'), false)
})

test('losing the workspace re-requests so the empty state can appear', () => {
  assert.equal(shouldFollowWorkspace('w1', null, ''), true)
})

test('a blank override counts as no override', () => {
  assert.equal(shouldFollowWorkspace('w1', 'w2', '   '), true)
})
