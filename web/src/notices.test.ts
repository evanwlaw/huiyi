import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it } from 'vitest'
import { noticesOf } from '../scripts/offlineBuild.ts'

const root = mkdtempSync(join(tmpdir(), 'huiyi-notices-'))
afterEach(() => rmSync(root, { recursive: true, force: true }))

const library = (name: string, license?: string) => {
  const folder = join(root, 'node_modules', name)
  mkdirSync(join(folder, 'dist'), { recursive: true })
  writeFileSync(join(folder, 'package.json'), JSON.stringify({ name, version: '1.2.3' }))
  if (license) writeFileSync(join(folder, 'LICENSE'), license)
  return join(folder, 'dist/index.js')
}

it('gives each library in the build once, and stops the build for one without a license', () => {
  const modules = [library('plain', 'Copyright A'), '\0' + library('@scope/part', 'Copyright B') + '?commonjs-module', join(root, 'node_modules/plain/other.js'), join(root, 'src/App.tsx'), '\0virtual']
  const text = noticesOf(modules)
  expect([...text.matchAll(/^(\S+) 1\.2\.3$/gm)].map((match) => match[1])).toEqual(['@scope/part', 'plain'])
  expect(text).toContain('Copyright A')
  expect(text).toContain('Copyright B')
  expect(() => noticesOf([...modules, library('bare')])).toThrow(/bare has no license file/)
})
