// Build folders a project can rebuild, and the evidence each one needs before it counts.
//
// Adapted from npkill's profiles table (src/core/constants/profiles.constants.ts), MIT licensed,
// copyright (c) 2025 Estefanía García Gallardo and Juan Torres Gómez. Changes: every rule names
// evidence, because a bare name isn't enough here; `nextTo` and `contains` each mean any one of the
// names listed; and rules whose delete loses something a build doesn't bring back are left out: Unity's
// `Library`, Unreal's and Godot's editor caches, and Terraform's `.terraform`.

export type ProjectRule = {
  /** Shown as the row's kind. */
  ecosystem: string
  /** The folder's exact name. */
  target: string
  /** Any one of these must sit beside it. */
  nextTo?: string[]
  /** Any one of these must be inside it. */
  contains?: string[]
}

export const PROJECT_RULES: ProjectRule[] = [
  { ecosystem: 'Node', target: 'node_modules', nextTo: ['package.json'] },
  { ecosystem: 'Node', target: '.angular', nextTo: ['angular.json'] },
  { ecosystem: 'Node', target: '.nx', nextTo: ['nx.json'] },
  { ecosystem: 'Node', target: '.next', nextTo: ['package.json'] },
  { ecosystem: 'Node', target: '.nuxt', nextTo: ['package.json'] },
  { ecosystem: 'Node', target: '.output', contains: ['nitro.json'] },
  { ecosystem: 'Node', target: '.svelte-kit', nextTo: ['package.json'] },
  { ecosystem: 'Node', target: '.turbo', nextTo: ['turbo.json', 'turbo.jsonc'] },
  { ecosystem: 'Node', target: '.parcel-cache', nextTo: ['package.json'] },
  { ecosystem: 'Node', target: 'storybook-static', nextTo: ['package.json'], contains: ['iframe.html'] },
  { ecosystem: 'Node', target: '.docusaurus', contains: ['DONT-EDIT-THIS-FOLDER'] },
  { ecosystem: 'Node', target: 'coverage', contains: ['coverage-final.json', 'lcov.info', 'clover.xml'] },
  { ecosystem: 'Python', target: '.venv', contains: ['pyvenv.cfg'] },
  { ecosystem: 'Python', target: 'venv', contains: ['pyvenv.cfg'] },
  { ecosystem: 'Python', target: 'env', contains: ['pyvenv.cfg'] },
  { ecosystem: 'Python', target: '.pytest_cache', contains: ['CACHEDIR.TAG'] },
  { ecosystem: 'Python', target: '.mypy_cache', contains: ['CACHEDIR.TAG'] },
  { ecosystem: 'Python', target: '.ruff_cache', contains: ['CACHEDIR.TAG'] },
  { ecosystem: 'Python', target: '.tox', nextTo: ['tox.ini', 'tox.toml', 'pyproject.toml', 'setup.cfg'] },
  { ecosystem: 'Python', target: '.nox', nextTo: ['noxfile.py'] },
  { ecosystem: 'Java', target: 'target', nextTo: ['pom.xml'] },
  { ecosystem: 'Gradle', target: 'build', nextTo: ['build.gradle', 'build.gradle.kts'] },
  { ecosystem: 'Gradle', target: '.gradle', nextTo: ['settings.gradle', 'settings.gradle.kts', 'build.gradle', 'build.gradle.kts'] },
  { ecosystem: 'Android', target: '.cxx', nextTo: ['build.gradle', 'build.gradle.kts'] },
  { ecosystem: '.NET', target: 'obj', contains: ['project.assets.json'] },
  { ecosystem: 'Rust', target: 'target', nextTo: ['Cargo.toml'] },
  { ecosystem: 'Elixir', target: '_build', nextTo: ['mix.exs'] },
  { ecosystem: 'Elixir', target: 'deps', nextTo: ['mix.exs'] },
  { ecosystem: 'Elixir', target: '.elixir_ls', nextTo: ['mix.exs'] },
  { ecosystem: 'Haskell', target: 'dist-newstyle', contains: ['cache'] },
  { ecosystem: 'Haskell', target: '.stack-work', nextTo: ['stack.yaml'] },
  { ecosystem: 'Scala', target: 'target', nextTo: ['build.sbt', 'build.properties'] },
  { ecosystem: 'Scala', target: '.bloop', nextTo: ['build.sbt'] },
  { ecosystem: 'Scala', target: '.metals', nextTo: ['build.sbt'] },
  { ecosystem: 'C++', target: 'CMakeFiles', nextTo: ['CMakeCache.txt', 'cmake_install.cmake'] },
  { ecosystem: 'C++', target: 'cmake-build-debug', contains: ['CMakeCache.txt'] },
  { ecosystem: 'C++', target: 'cmake-build-release', contains: ['CMakeCache.txt'] },
  { ecosystem: 'Clojure', target: '.cpcache', nextTo: ['deps.edn'] },
  { ecosystem: 'Elm', target: 'elm-stuff', nextTo: ['elm.json'] },
  { ecosystem: 'PHP', target: 'vendor', nextTo: ['composer.json'], contains: ['autoload.php'] },
  { ecosystem: 'Dart', target: '.dart_tool', nextTo: ['pubspec.yaml'] },
  { ecosystem: 'Dart', target: 'build', nextTo: ['pubspec.yaml'] },
  { ecosystem: 'Swift', target: '.build', nextTo: ['Package.swift'] },
  { ecosystem: 'Zig', target: '.zig-cache', nextTo: ['build.zig'] },
  { ecosystem: 'Zig', target: 'zig-cache', nextTo: ['build.zig'] },
  { ecosystem: 'Zig', target: 'zig-out', nextTo: ['build.zig'] },
]
