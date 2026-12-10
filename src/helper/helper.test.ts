import { execFileSync } from 'node:child_process'
import { existsSync, linkSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, renameSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { CACHE_RULES } from '../rules/caches.ts'
import { PROJECT_RULES } from '../rules/projects.ts'
import { measure } from './measure.ts'
import { remove } from './remove.ts'
import { scanCaches } from './scanCaches.ts'
import { findBuildFolders, identity, scanProjects } from './scanProjects.ts'

// Every test builds its own folders under a fresh temporary root, and every delete targets them.

const MB = 1024 * 1024
let root: string

/** Write `files`, each a relative path and a size in megabytes (0 for an empty file). */
function build(files: Record<string, number>) {
  for (const [relative, megabytes] of Object.entries(files)) {
    const path = join(root, relative)
    mkdirSync(dirname(path), { recursive: true })
    // Random bytes, so no filesystem stores them sparsely or compressed.
    writeFileSync(path, megabytes ? randomBytes(megabytes) : '')
  }
}

function randomBytes(megabytes: number): Buffer {
  const chunk = Buffer.alloc(65536)
  const out = Buffer.alloc(megabytes * MB)
  for (let at = 0; at < out.length; at += chunk.length) {
    crypto.getRandomValues(chunk)
    chunk.copy(out, at)
  }
  return out
}

const found = (never: string[] = []) => findBuildFolders(root, never).map((path) => path.slice(root.length + 1)).sort()

beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'acorn-disk-')))
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

describe('rules', () => {
  it('names evidence for every build folder, so a bare name never matches', () => {
    for (const rule of PROJECT_RULES) expect(Boolean(rule.nextTo?.length || rule.contains?.length), rule.target).toBe(true)
  })

  it('never runs a command with elevated rights', () => {
    for (const rule of CACHE_RULES) {
      if (rule.clean.kind === 'command') expect(['sudo', 'doas', 'su', 'pkexec']).not.toContain(rule.clean.file)
    }
  })

  it('keeps every cache inside the home folder', () => {
    for (const rule of CACHE_RULES) for (const path of rule.paths) expect(path.startsWith('~/'), path).toBe(true)
  })
})

describe('finding build folders', () => {
  it('needs the evidence its rule names', () => {
    build({
      'web/package.json': 0, 'web/node_modules/a.js': 0,
      'loose/node_modules/a.js': 0,
      'py/.venv/pyvenv.cfg': 0, 'notvenv/.venv/a.py': 0,
      'rust/Cargo.toml': 0, 'rust/target/a': 0,
      'plain/target/a': 0,
    })
    expect(found()).toEqual(['py/.venv', 'rust/target', 'web/node_modules'])
  })

  it('never enters a match, a link, .git, Library, or a never-clean folder', () => {
    build({
      'app/package.json': 0, 'app/node_modules/dep/package.json': 0, 'app/node_modules/dep/node_modules/x.js': 0,
      'repo/.git/package.json': 0, 'repo/.git/node_modules/x.js': 0,
      'Library/package.json': 0, 'Library/node_modules/x.js': 0,
      'kept/package.json': 0, 'kept/node_modules/x.js': 0,
      'kept/inner/package.json': 0, 'kept/inner/node_modules/x.js': 0,
    })
    symlinkSync(join(root, 'app'), join(root, 'linked-app'))
    expect(found([join(root, 'kept')])).toEqual(['app/node_modules'])
  })

  it('stops eight folders below the root', () => {
    build({ 'a/b/c/d/e/f/g/package.json': 0, 'a/b/c/d/e/f/g/node_modules/x': 0, 'a/b/c/d/e/f/g/h/package.json': 0, 'a/b/c/d/e/f/g/h/node_modules/x': 0 })
    expect(found()).toEqual(['a/b/c/d/e/f/g/node_modules'])
  })
})

describe('scanning projects', () => {
  it('drops small folders and folders holding files git tracks', () => {
    build({
      'big/package.json': 0, 'big/node_modules/blob': 11,
      'small/package.json': 0, 'small/node_modules/blob': 1,
      'tracked/package.json': 0, 'tracked/node_modules/blob': 11,
    })
    execFileSync('git', ['init', '-q', join(root, 'tracked')])
    execFileSync('git', ['add', '-f', 'node_modules/blob'], { cwd: join(root, 'tracked') })
    const rows = scanProjects(root, [])
    expect(rows.map((row) => row.path)).toEqual([join(root, 'big/node_modules')])
    expect(rows[0]).toMatchObject({ root, ecosystem: 'Node', target: 'node_modules', sharedBytes: 0 })
    expect(rows[0]!.bytes).toBeGreaterThanOrEqual(11 * MB)
  })
})

describe('measuring', () => {
  it('counts a file linked from outside the folder as shared, and one linked only inside as reclaimable', () => {
    build({ 'store/shared': 2, 'folder/own': 1, 'folder/twice-a': 1 })
    linkSync(join(root, 'store/shared'), join(root, 'folder/shared'))
    linkSync(join(root, 'folder/twice-a'), join(root, 'folder/twice-b'))
    const { bytes, sharedBytes } = measure(join(root, 'folder'))
    expect(sharedBytes).toBeGreaterThanOrEqual(2 * MB)
    expect(sharedBytes).toBeLessThan(2.1 * MB)
    expect(bytes).toBeGreaterThanOrEqual(2 * MB) // own and the pair, the pair once
    expect(bytes).toBeLessThan(2.1 * MB)
  })

  it('counts single-link files in a pnpm node_modules as shared, because pnpm may have cloned them', () => {
    build({ 'nm/.modules.yaml': 0, 'nm/.pnpm/dep@1/node_modules/dep/index.js': 2, 'nm/hoisted/index.js': 1 })
    const { bytes, sharedBytes } = measure(join(root, 'nm'))
    expect(sharedBytes).toBeGreaterThanOrEqual(3 * MB)
    expect(bytes).toBeLessThan(0.1 * MB)
  })
})

describe('removing', () => {
  const item = (path: string, ruleId: string | null = null) => ({ path, ruleId, ...identity(path) })

  beforeEach(() => build({ 'app/package.json': 0, 'app/node_modules/x.js': 0 }))

  it('deletes a build folder that still passes every check', () => {
    expect(remove(item(join(root, 'app/node_modules')), [root], root)).toEqual({ ok: true })
    expect(existsSync(join(root, 'app/node_modules'))).toBe(false)
    expect(existsSync(join(root, 'app/package.json'))).toBe(true)
  })

  it('skips a folder that is gone, a link, or a different folder in the same place', () => {
    const path = join(root, 'app/node_modules')
    const scanned = item(path)
    rmSync(path, { recursive: true })
    expect(remove(scanned, [root], root)).toMatchObject({ ok: false, reason: 'It no longer exists.' })

    build({ 'elsewhere/x.js': 0 })
    symlinkSync(join(root, 'elsewhere'), path)
    expect(remove(scanned, [root], root)).toMatchObject({ ok: false, reason: 'It is no longer a real folder.' })
    unlinkSync(path)

    build({ 'swap/x.js': 0 })
    renameSync(join(root, 'swap'), path)
    expect(remove(scanned, [root], root)).toMatchObject({ ok: false, reason: 'A different folder has taken its place since the scan.' })
    expect(existsSync(join(root, 'elsewhere/x.js'))).toBe(true)
    expect(existsSync(path)).toBe(true)
  })

  it('skips a folder that no longer matches its rule, holds tracked files, or left the scanned folders', () => {
    const path = join(root, 'app/node_modules')
    rmSync(join(root, 'app/package.json'))
    expect(remove(item(path), [root], root)).toMatchObject({ ok: false, reason: 'It no longer looks like a build folder.' })
    build({ 'app/package.json': 0 })

    expect(remove(item(path), [join(root, 'other')], root)).toMatchObject({ ok: false, reason: 'It is no longer under a folder being scanned.' })

    execFileSync('git', ['init', '-q', join(root, 'app')])
    execFileSync('git', ['add', '-f', 'node_modules/x.js'], { cwd: join(root, 'app') })
    expect(remove(item(path), [root], root)).toMatchObject({ ok: false, reason: 'Git now tracks files inside it.' })
    expect(existsSync(join(path, 'x.js'))).toBe(true)
  })

  it('empties a cache folder in its known place and keeps the folder', () => {
    build({ '.cargo/registry/cache/index/crate.crate': 0 })
    const cache = join(root, '.cargo/registry/cache')
    expect(remove(item(cache, 'cargo-registry-cache'), [], root)).toEqual({ ok: true })
    expect(readdirSync(cache)).toEqual([])
  })

  it('skips a cache somewhere its rule does not name, or whose command is not installed', () => {
    build({ 'odd/cache/x': 0, 'Library/pnpm/store/x': 0 })
    expect(remove(item(join(root, 'odd/cache'), 'cargo-registry-cache'), [], root))
      .toMatchObject({ ok: false, reason: 'It is no longer a known cache location.' })
    const path = process.env.PATH
    process.env.PATH = ''
    try {
      expect(remove(item(join(root, 'Library/pnpm/store'), 'pnpm-store'), [], root))
        .toMatchObject({ ok: false, reason: 'pnpm is not installed.' })
    } finally {
      process.env.PATH = path
    }
    expect(existsSync(join(root, 'Library/pnpm/store/x'))).toBe(true)
  })
})

describe('scanning caches', () => {
  it('finds a known cache under the home folder and marks one whose command is missing', () => {
    build({ 'Library/pnpm/store/blob': 11, '.cargo/registry/cache/blob': 11, '.npm/_cacache/blob': 1 })
    const path = process.env.PATH
    process.env.PATH = ''
    try {
      const rows = scanCaches(root)
      expect(rows.map((row) => [row.ruleId, row.unavailable])).toEqual([['pnpm-store', true], ['cargo-registry-cache', false]])
    } finally {
      process.env.PATH = path
    }
  })
})
