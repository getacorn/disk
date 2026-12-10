import { existsSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PluginRequestContext } from 'acorn-plugin-types'
import { handle, type HelperRequest } from '../helper/handle.ts'
import type { DiskState } from '../wire.ts'
import { createHandler } from './index.ts'

// The routes against a fake core. The helper runs in this process instead of through the broker, and
// every folder it reads or deletes is a fixture under a temporary root.

let root: string
let home: string
let source: string
let task: string
const DAY = 24 * 60 * 60 * 1000
const audit = { record: vi.fn() }
const sent: unknown[] = []
const prefs = new Map<string, string>()

const core = {
  tasks: { active: async () => [{ id: 'task-1', title: 'Busy work', worktreePath: task }] },
  projects: {
    checkouts: async () => [{ id: 'p-old', path: join(source, 'old') }],
    byId: async (id: string) => ({ id, name: 'Old project' }),
  },
  prefs: {
    read: async (_user: string, key: string) => prefs.get(key) ?? null,
    write: async (_user: string, key: string, value: string) => void prefs.set(key, value),
  },
} as unknown as Parameters<typeof createHandler>[0]['core']

const run = async <T,>(request: HelperRequest) => JSON.parse(JSON.stringify(handle(request))) as T

const device = { principal: { kind: 'device', userId: 'owner' } } as PluginRequestContext
const agent = { principal: { kind: 'internal', scope: 'task', userId: 'owner' } } as PluginRequestContext

let route: ReturnType<typeof createHandler>
const call = (method: string, path: string, body?: unknown, context = device) =>
  route(new Request(`http://node${path}`, { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }), context)
const state = async () => (await (await call('GET', '/state')).json()) as DiskState
const idle = () => vi.waitFor(async () => expect((await state()).status).toBe('idle'), { timeout: 20_000 })

function write(path: string, megabytes: number) {
  mkdirSync(dirname(path), { recursive: true })
  const bytes = Buffer.alloc(megabytes * 1024 * 1024)
  for (let at = 0; at < bytes.length; at += 65536) crypto.getRandomValues(bytes.subarray(at, at + 65536))
  writeFileSync(path, bytes)
}

/** Set every modification time under `path`, and `path` itself, to `days` ago. */
function age(path: string, days: number) {
  const then = new Date(Date.now() - days * DAY)
  if (statSync(path).isDirectory()) for (const name of readdirSync(path)) age(join(path, name), days)
  utimesSync(path, then, then)
}

function project(path: string, days: number | null) {
  writeFileSync(join(path, 'package.json'), '{}')
  write(join(path, 'node_modules/blob'), 11)
  if (days !== null) age(path, days)
}

beforeAll(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'acorn-disk-routes-')))
  home = join(root, 'home')
  source = join(root, 'source')
  task = join(source, 'task')
  write(join(home, '.cargo/registry/cache/blob'), 11)
  age(home, 30)
})
afterAll(() => rmSync(root, { recursive: true, force: true }))

beforeEach(() => {
  rmSync(source, { recursive: true, force: true })
  for (const name of ['old', 'fresh', 'task', 'kept']) mkdirSync(join(source, name), { recursive: true })
  project(join(source, 'old'), 30)
  project(join(source, 'fresh'), null)
  project(task, 30)
  project(join(source, 'kept'), 30)
  prefs.clear()
  prefs.set('settings', JSON.stringify({ roots: [source], never: [join(source, 'kept')] }))
  audit.record.mockClear()
  sent.length = 0
  route = createHandler({ core, run, audit, send: (frame) => sent.push(frame), home })
})

describe('the routes', () => {
  it('answer only a paired device', async () => {
    for (const [method, path, body] of [['GET', '/state'], ['POST', '/scan'], ['POST', '/clean', { ids: ['x'] }], ['PUT', '/settings', { roots: [], never: [] }]] as const) {
      expect((await call(method, path, body, agent)).status, `${method} ${path}`).toBe(403)
    }
    expect((await state()).status).toBe('idle')
    expect(prefs.get('settings')).toContain('kept')
  })

  it('refuse a clean before any scan, and a row named by its path', async () => {
    expect((await call('POST', '/clean', { ids: ['project:' + join(source, 'old/node_modules')] })).status).toBe(400)
    await call('POST', '/scan')
    await idle()
    const refused = await call('POST', '/clean', { ids: [join(source, 'old/node_modules')] })
    expect(await refused.json()).toMatchObject({ error: { code: 'unknown_rows' } })
    expect(existsSync(join(source, 'old/node_modules'))).toBe(true)
  })

  it('refuse a second scan while one runs', async () => {
    expect((await call('POST', '/scan')).status).toBe(202)
    expect((await call('POST', '/scan')).status).toBe(409)
    await idle()
  })

  it('accept only absolute paths in settings', async () => {
    expect((await call('PUT', '/settings', { roots: ['relative/path'], never: [] })).status).toBe(400)
    expect((await call('PUT', '/settings', { roots: ['/a/'], never: [] })).status).toBe(200)
    expect((await state()).settings).toEqual({ roots: ['/a'], never: [] })
  })
})

describe('a scan', () => {
  it('finds rows under known and added folders, leaves never-clean out, and marks recent and active-task rows', async () => {
    await call('POST', '/scan')
    await idle()
    const { findings, scannedAt, disk } = await state()
    expect(scannedAt).not.toBeNull()
    expect(disk?.total).toBeGreaterThan(0)
    const byPath = Object.fromEntries(findings.map((row) => [row.path.slice(root.length + 1), row]))
    expect(Object.keys(byPath).sort()).toEqual([
      'home/.cargo/registry/cache', 'source/fresh/node_modules', 'source/old/node_modules', 'source/task/node_modules',
    ])
    expect(byPath['source/old/node_modules']).toMatchObject({ status: 'ready', owner: { project: 'Old project' }, kind: 'Node' })
    expect(byPath['source/fresh/node_modules']).toMatchObject({ status: 'recent', reason: 'Changed in the last seven days.' })
    expect(byPath['source/task/node_modules']).toMatchObject({ status: 'active-task', owner: { taskId: 'task-1', title: 'Busy work' } })
    expect(byPath['home/.cargo/registry/cache']).toMatchObject({ group: 'caches', status: 'ready', clean: 'delete' })
    expect(sent).toContainEqual(expect.objectContaining({ channel: 'plugin:disk:progress', progress: `Looking in ${source}` }))
  })

  it('drops a row whose path joins the never-clean list', async () => {
    await call('POST', '/scan')
    await idle()
    await call('PUT', '/settings', { roots: [source], never: [join(source, 'kept'), join(source, 'old')] })
    expect((await state()).findings.map((row) => row.path)).not.toContain(join(source, 'old/node_modules'))
  })
})

describe('a clean', () => {
  it('deletes the rows named, skips one that changed since the scan, and records it', async () => {
    await call('POST', '/scan')
    await idle()
    const old = `project:${join(source, 'old/node_modules')}`
    const fresh = `project:${join(source, 'fresh/node_modules')}`
    rmSync(join(source, 'fresh/package.json'))
    expect((await call('POST', '/clean', { ids: [old, fresh] })).status).toBe(202)
    await idle()

    expect(existsSync(join(source, 'old/node_modules'))).toBe(false)
    expect(existsSync(join(source, 'old/package.json'))).toBe(true)
    expect(existsSync(join(source, 'fresh/node_modules'))).toBe(true)
    const { lastClean, findings } = await state()
    expect(lastClean).toMatchObject({ cleaned: 1, skipped: [{ path: join(source, 'fresh/node_modules'), reason: 'It no longer looks like a build folder.' }] })
    expect(findings.map((row) => row.id)).not.toContain(old)
    expect(audit.record).toHaveBeenCalledWith('clean', { details: expect.objectContaining({ rows: 1, skipped: 1, paths: join(source, 'old/node_modules') }) })
  })
})
