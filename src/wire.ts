// What the node half answers and the page reads. Plain data both ways, because it crosses a route and
// then a worker port.

export const PLUGIN_ID = 'disk'
const BASE = `/v1/p/${PLUGIN_ID}`
export const STATE_PATH = `${BASE}/state`
export const SCAN_PATH = `${BASE}/scan`
export const CLEAN_PATH = `${BASE}/clean`
export const SETTINGS_PATH = `${BASE}/settings`
export const PROGRESS_CHANNEL = `plugin:${PLUGIN_ID}:progress`

export type Group = 'projects' | 'caches' | 'xcode'

export type Owner = { taskId: string; title: string } | { project: string } | null

export type Finding = {
  /** Stable for one scan. */
  id: string
  group: Group
  /** `node_modules`, or `pnpm store`. */
  label: string
  /** `Node`, `Rust`, or the cache's note. */
  kind: string
  path: string
  /** What a delete frees. */
  bytes: number
  /** Hard-linked from somewhere else, so a delete doesn't free it. */
  sharedBytes: number
  /** Newest change in the project, or in the cache. */
  changedAt: number | null
  owner: Owner
  status: 'ready' | 'recent' | 'active-task' | 'unavailable'
  /** The sentence the row shows when it isn't `ready`. */
  reason: string | null
  clean: 'delete' | 'command'
  cost: string | null
}

export type Disk = { total: number; free: number }

export type Settings = {
  /** Extra folders to scan, beside the ones acorn knows. */
  roots: string[]
  /** Folders that never appear in a scan, nor anything under them. */
  never: string[]
}

export type Skipped = { path: string; reason: string }

export type CleanResult = {
  at: number
  /** Measured from the volume's free space, not added up from the estimates. */
  freed: number
  cleaned: number
  skipped: Skipped[]
}

export type DiskState = {
  status: 'idle' | 'scanning' | 'cleaning'
  /** Which step is running, while one is. */
  progress: string | null
  scannedAt: number | null
  findings: Finding[]
  disk: Disk | null
  lastClean: CleanResult | null
  settings: Settings
  /** The folders acorn knows: project checkouts and active task worktrees. */
  knownRoots: string[]
  /** The last scan or clean failed outright. */
  error: string | null
}

export type CleanRequest = { ids: string[] }
