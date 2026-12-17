import { test } from 'node:test'
import assert from 'node:assert/strict'
import { checkPrBody } from '../scripts/check-pr-body.mjs'

const GOOD = `## Summary

给看板加一个只读的 PR 正文模板检查。

## Evidence

- **Before:** PR 正文缺段也能直接合并。
- **After:** \`node scripts/check-pr-body.mjs\` 报出缺失的标题。

## Merge Danger

**Door:** two-way

只新增脚本、测试与工作流，回滚一次提交即可恢复。

**Blast Radius:** localized

只影响 PR 正文检查，不触碰插件运行时。
`

test('合规样例通过', () => {
  const result = checkPrBody(GOOD)
  assert.equal(result.ok, true, JSON.stringify(result.issues))
})

test('缺少段落会失败并指出缺哪段', () => {
  const body = GOOD.replace(/## Evidence[\s\S]*?(?=## Merge Danger)/, '')
  const result = checkPrBody(body)
  assert.equal(result.ok, false)
  assert.ok(result.issues.some((i) => i.code === 'missing-heading' && i.message.includes('## Evidence')))
})

test('段落顺序错误会失败', () => {
  const body = `## Summary

内容。

## Merge Danger

**Door:** two-way

**Blast Radius:** localized

## Evidence

- after
`
  const result = checkPrBody(body)
  assert.equal(result.ok, false)
  assert.ok(result.issues.some((i) => i.code === 'heading-order'))
})

test('空段落会失败', () => {
  const body = GOOD.replace(/## Evidence[\s\S]*?(?=## Merge Danger)/, '## Evidence\n\n')
  const result = checkPrBody(body)
  assert.equal(result.ok, false)
  assert.ok(result.issues.some((i) => i.code === 'empty-section' && i.section === 'Evidence'))
})

test('缺少 Door 或 Blast Radius 会失败', () => {
  const missingDoor = GOOD.replace('**Door:** two-way', '')
  const r1 = checkPrBody(missingDoor)
  assert.equal(r1.ok, false)
  assert.ok(r1.issues.some((i) => i.code === 'missing-field' && i.message.includes('**Door:**')))

  const missingBlast = GOOD.replace('**Blast Radius:** localized', '')
  const r2 = checkPrBody(missingBlast)
  assert.equal(r2.ok, false)
  assert.ok(r2.issues.some((i) => i.code === 'missing-field' && i.message.includes('**Blast Radius:**')))
})

test('代码围栏里的伪标题不算数', () => {
  const body = GOOD.replace(/## Evidence[\s\S]*?(?=## Merge Danger)/, '')
  const body2 = body.replace(
    '## Merge Danger',
    '```markdown\n## Evidence\n```\n\n## Merge Danger'
  )
  const result = checkPrBody(body2)
  assert.equal(result.ok, false)
  assert.ok(result.issues.some((i) => i.code === 'missing-heading' && i.section === 'Evidence'))
})
