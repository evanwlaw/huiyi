import { expect, it } from 'vitest'
import { createIdentityResolver } from './dictionaryIdentity.ts'
import { familiarityView, mergeReports, readReports } from './familiarity.ts'

const target = { word: '尴尬', pinyin: 'gan1 ga4', sense: 'awkward' }
const alias = { ...target, word: '尷尬' }
const ref = ['huiyi-lookup-v2', target.word, alias.word, target.pinyin, 'entry', target.sense]
const registry = {
  format: ref[0], retired: [], searchOnly: [],
  bindings: [{ ref, target, aliases: [target.word, alias.word], legacy: ['huiyi-lookup-v1', ...ref.slice(1, 5), 'awkward'] }],
}
const catalog = [{ head: target.word, form: alias.word, pinyin: target.pinyin, category: 'entry' as const }]
const resolver = () => createIdentityResolver(registry, catalog)
const section = (records: unknown[]) => readReports({ version: 1, records })!

it('preserves spelling, appends corrections and undo, and treats Skip as no edit', () => {
  const first = familiarityView(undefined, resolver()).edit('a', alias, 'sounds')!
  expect(first.target).toEqual(alias)
  const prior = familiarityView(section([first]), resolver())
  expect(prior.answer(target)).toBe('sounds')
  expect(prior.edit('a', alias, undefined)).toBeUndefined()
  const correction = prior.edit('a', target, 'understand')!
  const corrected = familiarityView(section([correction, first]), resolver())
  expect(corrected.answer(alias)).toBe('understand')
  expect(() => corrected.undo('b', alias)).toThrow()
  expect(familiarityView(section([first, correction, corrected.undo('a', alias)]), resolver()).answer(target)).toBe('sounds')
})

it('converges in either import order with 0 to 100 unrelated reports and resolves conflict explicitly', () => {
  const start = familiarityView(undefined, resolver())
  const left = start.edit('a', alias, 'use')!
  const right = start.edit('b', target, null)!
  for (let n = 0; n <= 100; n++) {
    const unrelated = Array.from({ length: n }, (_, i) => ({ ...left, id: 'unrelated-' + i, target: { ...target, sense: 'missing-' + i } }))
    const a = section([left, ...unrelated])
    const b = section([right])
    for (const all of [mergeReports(a, b), mergeReports(b, a)]) {
      const conflict = familiarityView(all, resolver())
      expect(conflict.answer(target)).toBeUndefined()
      expect(() => conflict.undo('a', target)).toThrow()
      const resolution = conflict.edit('a', target, 'understand')!
      expect(new Set(resolution.after)).toEqual(new Set([left.id, right.id]))
      expect(familiarityView(mergeReports(all, section([resolution])), resolver()).answer(alias)).toBe('understand')
      expect(mergeReports(all, all)).toEqual(all)
    }
  }
  expect(familiarityView(section([left, { ...right, value: 'use' }]), resolver()).answer(target)).toBe('use')
})

it('isolates conflicting bodies, cycles and dependents and revalidates unavailable readings', () => {
  const valid = familiarityView(undefined, resolver()).edit('a', alias, 'use')!
  const reports = section([
    valid, { ...valid, id: 'dup' }, { ...valid, id: 'dup', value: 'new' },
    { ...valid, id: 'dependent', after: ['dup'] },
    { ...valid, id: 'cycle', after: ['cycle'] },
    { ...valid, id: 'opaque', target: { ...target, sense: 'missing' }, after: [valid.id] },
  ])
  const active = familiarityView(reports, resolver())
  expect(active.answer(target)).toBe('use')
  expect(active.warnings).toHaveLength(4)
  expect(familiarityView(reports, createIdentityResolver(registry, [])).answer(alias)).toBeUndefined()
  expect(familiarityView(reports, createIdentityResolver({ ...registry, retired: [ref.slice(0, 5)] }, catalog)).answer(target)).toBeUndefined()
  expect(familiarityView(reports, resolver()).answer(alias)).toBe('use')
})
