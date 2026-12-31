import { expect, it } from 'vitest'
import { familiarityView, mergeReports } from './model/familiarity.ts'
import { readFamiliarityPack } from './familiarityPack.ts'
import { DATA } from './model/testing.ts'

// Synthetic senses keep the validator covered without a private registry.
const rows = [
  { head: '行', form: '行', pinyin: 'hang2', display: 'háng', sense: 'business' },
  { head: '行', form: '行', pinyin: 'xing2', display: 'xíng', sense: 'walk' },
  { head: '后', form: '後', pinyin: 'hou4', display: 'hòu', sense: 'after' },
  { head: '后', form: '后', pinyin: 'hou4', display: 'hòu', sense: 'queen' },
]
const snapshot = 'a'.repeat(64)
const bindings = rows.map(({ head, form, pinyin, sense }) => ({
  ref: ['huiyi-lookup-v2', head, form, pinyin, 'entry', sense],
  target: { word: head, pinyin, sense },
  aliases: [...new Set([head, form])],
  legacy: ['huiyi-lookup-v1', head, form, pinyin, 'entry', sense],
}))
const pack = {
  snapshot,
  registry: { format: 'huiyi-lookup-v2', snapshot, bindings, retired: [], searchOnly: [] },
  rows: rows.map(row => ({ ...row, category: 'entry' })),
  senses: bindings.map(({ ref, target }) => ({ ref, label: target.sense })),
}
const words = new Map(DATA.words)
for (const simplified of ['行', '后']) {
  const entries = rows.filter(row => row.head === simplified).map(row => ({
    traditional: row.form, pinyin: row.pinyin, display: row.display,
    is_surname: false, proper_name: false, definitions: [row.sense],
  }))
  words.set(simplified, { ...DATA.words.get('了')!, simplified, entries })
}
const data = { ...DATA, words }

it('keeps reading and traditional-form distinctions in a verified pack', () => {
  const loaded = readFamiliarityPack(pack, data)
  expect(loaded?.forWord('行').map(s => [s.target.pinyin, s.label])).toEqual([['hang2', 'business'], ['xing2', 'walk']])
  expect(loaded?.forWord('后').map(s => [s.form, s.label])).toEqual([['後', 'after'], ['后', 'queen']])
})

it('rejects a different snapshot or a repeated row', () => {
  expect(readFamiliarityPack({ ...pack, snapshot: 'b'.repeat(64) }, data)).toBeUndefined()
  expect(readFamiliarityPack({ ...pack, rows: [...pack.rows, pack.rows[0]] }, data)).toBeUndefined()
})

it('rejects a course whose form or category differs from the supplied catalog', () => {
  const word = words.get('后')!
  for (const change of [{ traditional: '后' }, { is_surname: true }]) {
    const entries = [{ ...word.entries[0], ...change }, word.entries[1]]
    const altered = new Map(words).set('后', { ...word, entries })
    expect(readFamiliarityPack(pack, { ...data, words: altered })).toBeUndefined()
  }
})

it('binds a lesson only to its exact form even when two senses sound alike', () => {
  const lesson = { ...DATA.lessons[0], word: '后', pinyin: 'hou4' }
  const course = {
    ...data,
    words: new Map(words).set('后', { ...words.get('后')!, traditional: '後', pinyin: lesson.pinyin }),
    lessonByAnchor: new Map([['后|hou4', lesson.number]]),
  }
  const attach = (label: string) => readFamiliarityPack({
    ...pack, senses: pack.senses.map(s => s.label === label ? { ...s, lesson: true } : s),
  }, course)
  expect(attach('after')?.forLesson(lesson)?.target.sense).toBe('after')
  expect(attach('queen')).toBeUndefined()
})

it('refuses duplicate or retired senses and mismatched display readings', () => {
  expect(readFamiliarityPack({ ...pack, senses: [...pack.senses, pack.senses[0]] }, data)).toBeUndefined()
  const registry = { ...pack.registry, retired: [bindings[0].ref] }
  expect(readFamiliarityPack({ ...pack, registry }, data)).toBeUndefined()
  const [first, ...rest] = pack.rows
  expect(readFamiliarityPack({ ...pack, rows: [{ ...first, display: 'xíng' }, ...rest] }, data)).toBeUndefined()
})

it('keeps the marking page groups in file order and rejects an unknown group', () => {
  const grouped = { ...pack, groups: ['后', '行'], senses: pack.senses.map(sense => ({ ...sense, group: sense.ref[1] })) }
  const loaded = readFamiliarityPack(grouped, data)
  expect(loaded?.groups.map(group => [group.character, group.senses.map(sense => sense.label)])).toEqual([
    ['后', ['after', 'queen']], ['行', ['business', 'walk']],
  ])
  expect(readFamiliarityPack(pack, data)?.groups).toEqual([])
  expect(readFamiliarityPack({ ...grouped, groups: ['行'] }, data)).toBeUndefined()
})

it('keeps a mark, and its undo, when the reading of its word is corrected', () => {
  // As if 后 hòu had been taught as hou5; 行 has two real readings and no correction.
  const corrected = { ...data, corrected: new Map([['后', new Map([['hou5', 'hou4']])]]) }
  const { resolve } = readFamiliarityPack(pack, corrected)!
  const now = { word: '后', pinyin: 'hou4', sense: 'after' }
  const mark = { id: 'old', author: 'me', target: { ...now, pinyin: 'hou5' }, after: [], value: 'use' }
  const saved = { version: 1 as const, records: [mark] }
  const view = familiarityView(saved, resolve)
  expect(view.warnings).toEqual([])
  expect(view.answer(now)).toBe('use')
  const change = view.edit('me', now, 'new')!
  const after = familiarityView(mergeReports(saved, { version: 1, records: [change] }), resolve)
  expect(after.answer(now)).toBe('new')
  expect(after.undo('me', now).value).toBe('use')
  expect(resolve({ word: '行', pinyin: 'heng2', sense: 'walk' }).status).toBe('unresolved')
})
