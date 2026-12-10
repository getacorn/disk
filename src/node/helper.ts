import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { CoreProcService } from 'acorn-plugin-types'
import type { HelperRequest } from '../helper/handle.ts'

// The node half runs in a worker that can read only its own package, so the disk work happens in
// dist/helper.js, a plain Node process the host's process broker starts outside the worker.

const HELPER = fileURLToPath(new URL('./helper.js', import.meta.url))
/** One step: walking one large folder, or an owner's clean command, which waits ten minutes itself. */
const TIMEOUT_MS = 15 * 60_000
const MAX_OUTPUT_BYTES = 8 << 20

export type RunHelper = <T>(request: HelperRequest) => Promise<T>

export const helperRunner = (proc: Pick<CoreProcService, 'runProcess'>): RunHelper => async <T>(request: HelperRequest) => {
  const result = await proc.runProcess({
    file: process.execPath,
    args: [HELPER],
    cwd: dirname(HELPER),
    stdin: JSON.stringify(request),
    timeoutMs: TIMEOUT_MS,
    maxOutputBytes: MAX_OUTPUT_BYTES,
  })
  if (result.spawnError) throw new Error(`The disk helper could not start: ${result.spawnError}`)
  if (result.timedOut) throw new Error('The disk helper took longer than 15 minutes on one step.')
  if (result.truncated) throw new Error('The disk helper answered with more output than expected.')
  let answer: { ok: true; value: T } | { ok: false; error: string }
  try {
    answer = JSON.parse(result.stdout)
  } catch {
    throw new Error(`The disk helper stopped: ${result.stderr.trim().split('\n')[0] || `exit ${result.code}`}`)
  }
  if (!answer.ok) throw new Error(answer.error)
  return answer.value
}
