import { handle, type HelperRequest } from './handle.ts'

// One JSON request on stdin, one JSON answer on stdout.
let input = ''
process.stdin.setEncoding('utf8')
process.stdin.on('data', (chunk) => (input += chunk))
process.stdin.on('end', () => {
  try {
    process.stdout.write(JSON.stringify({ ok: true, value: handle(JSON.parse(input) as HelperRequest) }))
  } catch (error) {
    process.stdout.write(JSON.stringify({ ok: false, error: error instanceof Error ? error.message : String(error) }))
  }
})
