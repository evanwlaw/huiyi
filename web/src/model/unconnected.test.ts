import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'

/** Every source file the app loads, starting from its entry. */
function filesOf(entry: string, seen = new Set<string>()): Set<string> {
  if (seen.has(entry)) return seen
  seen.add(entry)
  if (!/\.tsx?$/.test(entry)) return seen
  for (const [, name] of readFileSync(entry, 'utf-8').matchAll(/(?:from|import)\s*\(?\s*['"](\.[^'"]+)['"]/g)) filesOf(join(entry, '..', name), seen)
  return seen
}

// Remove this test in the pull request that switches the app to the new storage.
it('the app does not load the new storage or the move yet', () => {
  const names = [...filesOf('src/main.tsx')].map((file) => file.split('/').pop())
  expect(names).toContain('progressStore.ts') // the search finds what the app does load
  expect(names).not.toContain('eventStore.ts')
  expect(names).not.toContain('moveProgress.ts')
})
