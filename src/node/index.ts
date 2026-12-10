import { homedir } from 'node:os'
import type { CoreServices, NodePlugin, PluginAuditRegistry, PluginRequestContext } from 'acorn-plugin-types'
import { PLUGIN_ID, PROGRESS_CHANNEL, type CleanResult, type Disk, type DiskState, type Settings } from '../wire.ts'
import { clean } from './clean.ts'
import { helperRunner, type RunHelper } from './helper.ts'
import { distinctRoots, known, knownRoots, scan, withoutNever, type Row } from './scan.ts'
import { parseSettings, readSettings, writeSettings } from './settings.ts'

// The node half: routes, the last scan in memory, and which rows may be cleaned. The last scan lives
// only in memory, so a restart shows "Not scanned yet" rather than a list that may have gone stale.

type Core = Pick<CoreServices, 'tasks' | 'projects' | 'prefs'>

/** Paths named in one audit entry. The count and bytes cover every row. */
const AUDIT_PATHS = 20

const fail = (status: number, code: string, message: string) => Response.json({ error: { code, message } }, { status })

export function createHandler(deps: {
  core: Core
  run: RunHelper
  audit: Pick<PluginAuditRegistry, 'record'>
  send: (frame: { channel: string } & Record<string, unknown>) => void
  home: string
}) {
  const { core, run, home } = deps
  let status: DiskState['status'] = 'idle'
  let progress: string | null = null
  let rows: Row[] = []
  let scannedAt: number | null = null
  let disk: Disk | null = null
  let lastClean: CleanResult | null = null
  let error: string | null = null

  const step = (text: string | null) => {
    progress = text
    deps.send({ channel: PROGRESS_CHANNEL, status, progress })
  }

  /** Runs one scan or clean in the background, so the route can answer at once. */
  const background = (kind: 'scanning' | 'cleaning', work: () => Promise<void>) => {
    status = kind
    error = null
    void work()
      .catch((failure: unknown) => {
        error = failure instanceof Error ? failure.message : String(failure)
      })
      .finally(() => {
        status = 'idle'
        step(null)
      })
  }

  const state = async (userId: string): Promise<DiskState> => {
    const [settings, folders] = await Promise.all([readSettings(core.prefs, userId), known(core)])
    disk ??= await run<Disk>({ op: 'volume', path: home }).catch(() => null)
    return {
      status, progress, scannedAt, disk, lastClean, settings, error,
      findings: rows.map((row) => row.finding),
      knownRoots: knownRoots(folders),
    }
  }

  const roots = async (settings: Settings) => distinctRoots([...knownRoots(await known(core)), ...settings.roots])

  return async (request: Request, context: PluginRequestContext): Promise<Response> => {
    // Scanning reads where someone keeps their code, and cleaning deletes folders. Both are a
    // person's call, and an agent's task credential reaches plugin routes too.
    if (context.principal.kind !== 'device') return fail(403, 'forbidden', 'Only a paired device can use disk cleanup.')
    const { userId } = context.principal
    const { pathname } = new URL(request.url)
    const route = `${request.method} ${pathname}`

    if (route === 'GET /state') return Response.json(await state(userId))

    if (route === 'POST /scan') {
      if (status !== 'idle') return fail(409, 'busy', `A ${status === 'scanning' ? 'scan' : 'clean'} is already running.`)
      background('scanning', async () => {
        rows = []
        scannedAt = null
        const settings = await readSettings(core.prefs, userId)
        const folders = await known(core)
        const result = await scan({
          run, folders, home, never: settings.never, now: Date.now(), progress: step,
          roots: [...knownRoots(folders), ...settings.roots],
        })
        rows = result.rows
        disk = result.disk
        scannedAt = Date.now()
      })
      step('Starting')
      return Response.json(await state(userId), { status: 202 })
    }

    if (route === 'POST /clean') {
      if (status !== 'idle') return fail(409, 'busy', `A ${status === 'scanning' ? 'scan' : 'clean'} is already running.`)
      const body = (await request.json().catch(() => null)) as { ids?: unknown } | null
      const ids = body?.ids
      if (!Array.isArray(ids) || ids.length === 0 || !ids.every((id) => typeof id === 'string')) {
        return fail(400, 'bad_request', 'Send { ids } naming rows from the last scan.')
      }
      // Ids only, looked up in this scan's own rows. A path from the request is never used.
      const chosen = [...new Set(ids as string[])].map((id) => rows.find((row) => row.finding.id === id))
      if (chosen.some((row) => !row)) return fail(400, 'unknown_rows', 'Some rows are not in the last scan. Scan again.')
      if (chosen.some((row) => row!.finding.status === 'unavailable')) return fail(400, 'unavailable', 'Some rows can’t be cleaned on this machine.')
      background('cleaning', async () => {
        const settings = await readSettings(core.prefs, userId)
        const { result, cleanedIds } = await clean({ run, rows: chosen as Row[], roots: await roots(settings), home, progress: step })
        rows = rows.filter((row) => !cleanedIds.includes(row.finding.id))
        lastClean = result
        disk = await run<Disk>({ op: 'volume', path: home }).catch(() => disk)
        const cleanedPaths = (chosen as Row[]).filter((row) => cleanedIds.includes(row.finding.id)).map((row) => row.finding.path)
        deps.audit.record('clean', {
          details: {
            rows: result.cleaned,
            bytes: result.freed,
            skipped: result.skipped.length,
            paths: cleanedPaths.slice(0, AUDIT_PATHS).join('\n') + (cleanedPaths.length > AUDIT_PATHS ? `\n…and ${cleanedPaths.length - AUDIT_PATHS} more` : ''),
          },
        })
      })
      step('Starting')
      return Response.json(await state(userId), { status: 202 })
    }

    if (route === 'PUT /settings') {
      const settings = parseSettings(await request.json().catch(() => null))
      if (!settings) return fail(400, 'bad_request', 'Send { roots, never }, each a list of absolute paths.')
      await writeSettings(core.prefs, userId, settings)
      rows = withoutNever(rows, settings.never)
      return Response.json(await state(userId))
    }

    return fail(404, 'not_found', 'Not found')
  }
}

const plugin: NodePlugin = {
  name: PLUGIN_ID,
  init(ctx) {
    ctx.routes.fetch(createHandler({
      core: ctx.core,
      run: helperRunner(ctx.core.proc),
      audit: ctx.audit,
      send: (frame) => ctx.events.send(frame),
      home: homedir(),
    }))
  },
}

export default plugin
