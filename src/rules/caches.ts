// Package manager caches and Xcode data in the home folder. Each row is a known location, how to clean
// it, and what cleaning costs the person. Where the owner has its own clean command, that's what runs:
// it knows its cache's layout and locks. A row whose command isn't installed is shown as unavailable,
// never deleted by hand.

export type CacheRule = {
  id: string
  group: 'caches' | 'xcode'
  label: string
  platforms: NodeJS.Platform[]
  /** `~` is the home folder. The first that exists is the one measured. */
  paths: string[]
  clean:
    | { kind: 'delete' } // remove the folder's contents
    | { kind: 'command'; file: string; args: string[] }
  cost: string
}

const UNIX: NodeJS.Platform[] = ['darwin', 'linux']
const MAC: NodeJS.Platform[] = ['darwin']

export const CACHE_RULES: CacheRule[] = [
  {
    id: 'pnpm-store',
    group: 'caches',
    label: 'pnpm store',
    platforms: UNIX,
    paths: ['~/Library/pnpm/store', '~/.local/share/pnpm/store'],
    clean: { kind: 'command', file: 'pnpm', args: ['store', 'prune'] },
    cost: 'Removes only packages no project links to, so it usually frees less than the store’s size.',
  },
  {
    id: 'npm-cache',
    group: 'caches',
    label: 'npm cache',
    platforms: UNIX,
    paths: ['~/.npm/_cacache'],
    clean: { kind: 'command', file: 'npm', args: ['cache', 'clean', '--force'] },
    cost: 'Packages download again on the next install.',
  },
  {
    id: 'yarn-cache',
    group: 'caches',
    label: 'Yarn cache',
    platforms: UNIX,
    paths: ['~/Library/Caches/Yarn', '~/.cache/yarn'],
    clean: { kind: 'command', file: 'yarn', args: ['cache', 'clean'] },
    cost: 'Packages download again on the next install.',
  },
  {
    id: 'bun-cache',
    group: 'caches',
    label: 'Bun cache',
    platforms: UNIX,
    paths: ['~/.bun/install/cache'],
    clean: { kind: 'command', file: 'bun', args: ['pm', 'cache', 'rm'] },
    cost: 'Packages download again on the next install.',
  },
  {
    id: 'pip-cache',
    group: 'caches',
    label: 'pip cache',
    platforms: UNIX,
    paths: ['~/Library/Caches/pip', '~/.cache/pip'],
    // `pip3`, because macOS and most Linux distributions install pip under that name only.
    clean: { kind: 'command', file: 'pip3', args: ['cache', 'purge'] },
    cost: 'Python packages download again on the next install.',
  },
  {
    id: 'uv-cache',
    group: 'caches',
    label: 'uv cache',
    platforms: UNIX,
    paths: ['~/.cache/uv'],
    clean: { kind: 'command', file: 'uv', args: ['cache', 'prune'] },
    cost: 'Removes only entries uv no longer uses, so it can free less than the cache’s size.',
  },
  {
    id: 'homebrew-cache',
    group: 'caches',
    label: 'Homebrew downloads',
    platforms: MAC,
    paths: ['~/Library/Caches/Homebrew'],
    clean: { kind: 'command', file: 'brew', args: ['cleanup', '-s'] },
    cost: 'Also removes old versions of installed formulae. Downloads happen again on the next install.',
  },
  {
    id: 'go-build-cache',
    group: 'caches',
    label: 'Go build cache',
    platforms: UNIX,
    // shortcut: Go's default locations, not `go env GOCACHE`; read that if someone moves the cache.
    paths: ['~/Library/Caches/go-build', '~/.cache/go-build'],
    clean: { kind: 'command', file: 'go', args: ['clean', '-cache'] },
    cost: 'The next Go build compiles everything again.',
  },
  {
    id: 'cargo-registry-cache',
    group: 'caches',
    label: 'Cargo registry cache',
    platforms: UNIX,
    paths: ['~/.cargo/registry/cache'],
    clean: { kind: 'delete' },
    cost: 'Crates download again on the next build that needs them.',
  },
  {
    id: 'gradle-caches',
    group: 'caches',
    label: 'Gradle caches',
    platforms: UNIX,
    paths: ['~/.gradle/caches'],
    clean: { kind: 'delete' },
    cost: 'Dependencies download again on the next Gradle build.',
  },
  {
    id: 'playwright-browsers',
    group: 'caches',
    label: 'Playwright browsers',
    platforms: UNIX,
    paths: ['~/Library/Caches/ms-playwright', '~/.cache/ms-playwright'],
    clean: { kind: 'delete' },
    cost: 'Run `playwright install` again before the next browser test.',
  },
  {
    id: 'xcode-derived-data',
    group: 'xcode',
    label: 'Xcode derived data',
    platforms: MAC,
    paths: ['~/Library/Developer/Xcode/DerivedData'],
    clean: { kind: 'delete' },
    cost: 'Each project builds from scratch next time, and indexing runs again.',
  },
  {
    id: 'ios-device-support',
    group: 'xcode',
    label: 'iOS device support',
    platforms: MAC,
    paths: ['~/Library/Developer/Xcode/iOS DeviceSupport'],
    clean: { kind: 'delete' },
    cost: 'Xcode copies symbols again the next time you connect each device.',
  },
  {
    id: 'simulator-caches',
    group: 'xcode',
    label: 'Simulator caches',
    platforms: MAC,
    paths: ['~/Library/Developer/CoreSimulator/Caches'],
    clean: { kind: 'delete' },
    cost: 'Simulators rebuild their caches the next time they start.',
  },
]
