import { afterEach, assert, mockHost, mountWorker, test } from 'orca/testing'
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readLocalBoard } from '../src/worker/local.ts'
import * as main from '../src/worker/main.ts'

const dirs: string[] = []

function tempWorkspace(): string {
  const dir = mkdtempSync(join(tmpdir(), 'ghboard-local-'))
  dirs.push(dir)
  return dir
}

function writeDoc(path: string, content: string, mtimeMs?: number): void {
  mkdirSync(join(path, '..'), { recursive: true })
  writeFileSync(path, content, 'utf8')
  if (mtimeMs !== undefined) {
    const time = new Date(mtimeMs)
    utimesSync(path, time, time)
  }
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

test('readLocalBoard scans feature dirs by mtime desc, skips misc dirs, and keeps empty spec/map groups', async () => {
  const ws = tempWorkspace()
  // Pure misc dir: no spec.md/map.md and no issues/*.md -> skipped
  writeDoc(join(ws, '.scratch', 'misc', 'notes.txt'), 'random notes', 3_000_000)

  // Older feature with map.md and 0 issues -> preserved as empty group
  writeDoc(join(ws, '.scratch', 'old-map', 'map.md'), '# Map\n', 1_000_000)

  // Newer feature with spec.md and 1 issue -> sorted first
  writeDoc(join(ws, '.scratch', 'auth', 'spec.md'), '# Auth Spec\n', 1_500_000)
  writeDoc(
    join(ws, '.scratch', 'auth', 'issues', '01-login.md'),
    '# 01: Login flow\n\nStatus: ready-for-agent\n',
    2_000_000
  )

  const model = await readLocalBoard({
    workspacePath: ws,
    workspaceName: 'my-app',
    includeClosed: false,
    fetchedAt: '2026-12-10T00:00:00Z'
  })

  assert.equal(model.source, 'local')
  assert.deepEqual(model.repo, { owner: 'local', name: 'my-app', url: '' })
  assert.deepEqual(model.prs, [])
  assert.deepEqual(model.prGroups, [])
  assert.deepEqual(model.prFocus, {})
  assert.equal(model.empty, false)
  assert.deepEqual(
    model.issueGroups.map((g) => ({
      key: g.key,
      title: g.title,
      docPath: g.docPath,
      docLabel: g.docLabel,
      count: g.issueNumbers.length
    })),
    [
      {
        key: 'feature:auth',
        title: 'auth',
        docPath: '.scratch/auth/spec.md',
        docLabel: 'spec.md',
        count: 1
      },
      {
        key: 'feature:old-map',
        title: 'old-map',
        docPath: '.scratch/old-map/map.md',
        docLabel: 'map.md',
        count: 0
      }
    ]
  )
})

test('readLocalBoard isolates #01 across feature directories and resolves same-dir blockers only', async () => {
  const ws = tempWorkspace()
  writeDoc(
    join(ws, '.scratch', 'auth', 'issues', '01-login.md'),
    '# 01: Login\n\nStatus: ready-for-agent\n',
    2_000_000
  )
  writeDoc(
    join(ws, '.scratch', 'auth', 'issues', '02-session.md'),
    '# 02: Session\n\nBlocked by: #01\n',
    2_000_000
  )
  writeDoc(
    join(ws, '.scratch', 'billing', 'issues', '01-pay.md'),
    '# 01: Pay\n\nStatus: claimed\n',
    1_000_000
  )
  writeDoc(
    join(ws, '.scratch', 'billing', 'issues', '02-invoice.md'),
    '# 02: Invoice\n\n**Blocked by:** 01-pay\n',
    1_000_000
  )

  const model = await readLocalBoard({
    workspacePath: ws,
    workspaceName: 'app',
    includeClosed: false
  })

  assert.equal(model.issues.length, 4)
  const numbers = model.issues.map((i) => i.number)
  assert.equal(new Set(numbers).size, 4, 'synthetic node numbers must be unique')

  const auth01 = model.issues.find((i) => i.localPath === '.scratch/auth/issues/01-login.md')!
  const auth02 = model.issues.find((i) => i.localPath === '.scratch/auth/issues/02-session.md')!
  const bill01 = model.issues.find((i) => i.localPath === '.scratch/billing/issues/01-pay.md')!
  const bill02 = model.issues.find((i) => i.localPath === '.scratch/billing/issues/02-invoice.md')!

  assert.equal(auth01.displayId, '#01')
  assert.equal(bill01.displayId, '#01')
  assert.deepEqual(auth02.blockedBy, [auth01.number])
  assert.deepEqual(auth01.blocking, [auth02.number])
  assert.deepEqual(bill02.blockedBy, [bill01.number])
  assert.deepEqual(bill01.blocking, [bill02.number])

  assert.deepEqual(
    model.edges.map((e) => [e.from, e.to]),
    [
      [auth01.number, auth02.number],
      [bill01.number, bill02.number]
    ]
  )
})

test('readLocalBoard parses Status, Type, checkboxes without auto-closing, and fallback titles', async () => {
  const ws = tempWorkspace()
  writeDoc(
    join(ws, '.scratch', 'feat', 'issues', '01-research.md'),
    [
      '# 01: Explore cache',
      '',
      '**Status:** in-review',
      '**Type:** research',
      '',
      '- [x] Check A',
      '- [x] Check B'
    ].join('\n')
  )
  writeDoc(
    join(ws, '.scratch', 'feat', 'issues', '02-proto.md'),
    [
      '# Prototype UI',
      '',
      'status: in_progress',
      'type: prototype',
      '',
      '- [x] Step 1',
      '- [ ] Step 2'
    ].join('\n')
  )
  writeDoc(
    join(ws, '.scratch', 'feat', 'issues', '03-done.md'),
    '# 03: Finished\n\nStatus: resolved\nType: task\n'
  )
  writeDoc(
    join(ws, '.scratch', 'feat', 'issues', '04-no-heading.md'),
    'Status: needs-triage\nType: grilling\n'
  )

  const openOnly = await readLocalBoard({
    workspacePath: ws,
    workspaceName: 'app',
    includeClosed: false
  })

  assert.deepEqual(openOnly.counts, { openIssues: 3, openPrs: 0, hiddenIssues: 1, hiddenPrs: 0 })

  const item1 = openOnly.issues.find((i) => i.displayId === '#01')!
  assert.equal(item1.title, 'Explore cache')
  assert.equal(item1.state, 'open', 'all [x] checkboxes must NOT auto-close')
  assert.equal(item1.workState, 'in_review')
  assert.deepEqual(item1.subIssueProgress, { done: 2, total: 2 })
  assert.deepEqual(
    item1.labels.map((l) => l.name),
    ['in-review', 'research']
  )
  for (const label of item1.labels) {
    assert.match(label.color, /^[0-9a-f]{6}$/i)
  }

  const item2 = openOnly.issues.find((i) => i.displayId === '#02')!
  assert.equal(item2.title, 'Prototype UI')
  assert.equal(item2.workState, 'in_progress')
  assert.deepEqual(item2.subIssueProgress, { done: 1, total: 2 })

  const item4 = openOnly.issues.find((i) => i.displayId === '#04')!
  assert.equal(item4.title, 'no-heading')
  assert.equal(item4.workState, 'todo')
  assert.equal(item4.subIssueProgress, undefined)

  const withClosed = await readLocalBoard({
    workspacePath: ws,
    workspaceName: 'app',
    includeClosed: true
  })
  assert.equal(withClosed.counts.hiddenIssues, 0)
  const item3 = withClosed.issues.find((i) => i.displayId === '#03')!
  assert.equal(item3.state, 'closed')
  assert.equal(item3.workState, 'closed')
})

test('readLocalBoard parses tolerant Blocked by formats, ignores prose #N, and layers waves', async () => {
  const ws = tempWorkspace()
  writeDoc(
    join(ws, '.scratch', 'waves', 'issues', '01-base.md'),
    '# 01: Base\n\nStatus: done\nBlocked by: None\n'
  )
  writeDoc(
    join(ws, '.scratch', 'waves', 'issues', '02-api.md'),
    '# 02: API\n\nStatus: ready-for-agent\nBlocked by: 01: Base\n'
  )
  writeDoc(
    join(ws, '.scratch', 'waves', 'issues', '03-ui.md'),
    '# 03: UI\n\nStatus: ready-for-human\n**Blocked by:** 02-api, 01\n\nSee #04 in notes.\n'
  )
  writeDoc(
    join(ws, '.scratch', 'waves', 'issues', '04-independent.md'),
    '# 04: Independent\n\nStatus: open\nBlocked by: 无\n'
  )

  const model = await readLocalBoard({
    workspacePath: ws,
    workspaceName: 'app',
    includeClosed: false
  })

  const n2 = model.issues.find((i) => i.displayId === '#02')!
  const n3 = model.issues.find((i) => i.displayId === '#03')!
  const n4 = model.issues.find((i) => i.displayId === '#04')!

  assert.equal(n3.workState, 'in_review')
  assert.equal(n3.blockedBy.includes(n4.number), false, 'body prose #04 must not be scanned')
  assert.deepEqual(model.issueWaveGroups?.[0]?.waves, [
    { index: 1, issueNumbers: [n2.number, n4.number] },
    { index: 2, issueNumbers: [n3.number] }
  ])
})

function hostForWorkspace(
  workspace: { id: string; path: string; name?: string; branch?: string },
  settings: Record<string, unknown> = {}
) {
  const host = mockHost({ settings })
  host.respond('workspace.readContext', {
    workspaceId: workspace.id,
    branch: workspace.branch ?? 'main',
    displayName: workspace.name ?? 'local-proj',
    terminals: []
  })
  host.respond('workspace.list', {
    workspaces: [
      {
        id: workspace.id,
        kind: 'folder',
        name: workspace.name ?? 'local-proj',
        path: workspace.path,
        branch: workspace.branch ?? null,
        hostId: 'local'
      }
    ],
    truncated: false
  })
  return host
}

test('board.get auto-falls back to .scratch/ when workspace has no remote and honors includeClosed', async () => {
  const ws = tempWorkspace()
  writeDoc(join(ws, '.scratch', 'auth', 'spec.md'), '# Auth\n', 2_000_000)
  writeDoc(
    join(ws, '.scratch', 'auth', 'issues', '01-login.md'),
    '# 01: Login\n\nStatus: closed\n',
    2_000_000
  )
  writeDoc(
    join(ws, '.scratch', 'auth', 'issues', '02-session.md'),
    '# 02: Session\n\nStatus: ready-for-agent\nBlocked by: #01\n',
    2_000_000
  )
  writeDoc(
    join(ws, '.scratch', 'billing', 'issues', '01-pay.md'),
    '# 01: Pay\n\nStatus: claimed\n',
    1_500_000
  )
  writeDoc(join(ws, '.scratch', 'notes-only', 'map.md'), '# Notes Map\n', 1_000_000)

  const worker = await mountWorker(main, {
    host: hostForWorkspace({ id: 'w-local', path: ws, name: 'local-proj', branch: 'feat/local' })
  })

  const openResult = await worker.request('board.get', { includeClosed: false })
  assert.equal(openResult.ok, true)
  if (!openResult.ok) return

  assert.equal(openResult.model.source, 'local')
  assert.deepEqual(openResult.model.repo, { owner: 'local', name: 'local-proj', url: '' })
  assert.equal(openResult.model.currentBranch, 'feat/local')
  assert.deepEqual(openResult.model.prs, [])
  assert.deepEqual(openResult.model.counts, {
    openIssues: 2,
    openPrs: 0,
    hiddenIssues: 1,
    hiddenPrs: 0
  })
  assert.equal(openResult.model.issueGroups.length, 3)
  assert.equal(openResult.model.issueGroups[2]?.key, 'feature:notes-only')
  assert.deepEqual(openResult.model.issueGroups[2]?.issueNumbers, [])

  const allResult = await worker.request('board.get', { includeClosed: true })
  assert.equal(allResult.ok, true)
  if (!allResult.ok) return
  assert.equal(allResult.model.issues.length, 3)
  assert.equal(allResult.model.counts.hiddenIssues, 0)
})

test('board.get keeps no_remote error when workspace has neither remote nor .scratch/', async () => {
  const ws = tempWorkspace()
  const worker = await mountWorker(main, {
    host: hostForWorkspace({ id: 'w-empty', path: ws })
  })

  const result = await worker.request('board.get', {})
  assert.equal(result.ok, false)
  if (result.ok) return
  assert.equal(result.error.code, 'no_remote')
})

test('board.get keeps GitHub mode when repoOverride is set even if .scratch/ exists', async () => {
  const ws = tempWorkspace()
  writeDoc(join(ws, '.scratch', 'auth', 'spec.md'), '# Auth\n')

  const worker = await mountWorker(main, {
    host: hostForWorkspace({ id: 'w-override', path: ws }, { repoOverride: 'acme/widgets' })
  })

  // No token is configured, so GitHub mode returns no_token rather than falling back to local.
  const result = await worker.request('board.get', {})
  assert.equal(result.ok, false)
  if (result.ok) return
  assert.equal(result.error.code, 'no_token')
})
