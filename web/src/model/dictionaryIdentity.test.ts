// Synthetic registry: real characters, but the sense tokens and glosses are
// invented for these tests and are not reviewed dictionary bindings.

import { describe, expect, it } from 'vitest'
import { createIdentityResolver, type CatalogRow } from './dictionaryIdentity.ts'

const V1 = 'huiyi-lookup-v1'
const V2 = 'huiyi-lookup-v2'

const binding = (head: string, form: string, pinyin: string, sense: string, gloss: string) => ({
  ref: [V2, head, form, pinyin, 'entry', sense],
  target: { word: head, pinyin, sense },
  aliases: [...new Set([head, form])],
  legacy: [V1, head, form, pinyin, 'entry', gloss],
})

const registry = () => ({
  format: V2,
  bindings: [
    binding('长', '長', 'chang2', 'lengthy', 'test gloss: not short'),
    binding('长', '長', 'zhang3', 'grow', 'test gloss: get bigger'),
    binding('里', '裡', 'li3', 'inside', 'test gloss: within'),
    binding('里', '里', 'li3', 'distance', 'test gloss: a length'),
    binding('门', '門', 'men2', 'door', 'test gloss: way in'),
  ],
  retired: [] as string[][],
  searchOnly: [{ query: '们', head: '门' }],
})

const row = (head: string, form: string, pinyin: string, category: CatalogRow['category'] = 'entry'): CatalogRow => ({ head, form, pinyin, category })
const course = [
  row('长', '長', 'chang2'),
  row('长', '長', 'zhang3'),
  row('里', '裡', 'li3'),
  row('里', '里', 'li3'),
  row('里', '里', 'Li3', 'surname'),
  row('青', '青', 'qing1'),
]
const optional = [row('门', '門', 'men2')]
const all = [...course, ...optional]

const long = { status: 'active', ref: [V2, '长', '長', 'chang2', 'entry', 'lengthy'], target: { word: '长', pinyin: 'chang2', sense: 'lengthy' } }
const door = registry().bindings[4]
const doorInputs = [door.ref, door.legacy, door.target, { ...door.target, word: '門' }]

/** Unresolved and retired results must hand back the very object they were given. */
function expectKept(resolve: (input: unknown) => unknown, input: unknown, status: 'unresolved' | 'retired') {
  const result = resolve(input) as { original: unknown }
  expect(result).toEqual({ status, original: input })
  expect(result.original).toBe(input)
}

describe('active senses', () => {
  const resolve = createIdentityResolver(registry(), all)

  it('gives one shared target for the reference, the frozen v1 location and both spellings', () => {
    const results = [
      [V2, '长', '長', 'chang2', 'entry', 'lengthy'],
      [V1, '长', '長', 'chang2', 'entry', 'test gloss: not short'],
      { word: '长', pinyin: 'chang2', sense: 'lengthy' },
      { sense: 'lengthy', pinyin: 'chang2', word: '長' },
    ].map(resolve)
    for (const result of results) {
      expect(result).toEqual(long)
      expect(result).toBe(results[0])
    }
  })

  it('keeps readings and same-sounding forms apart', () => {
    expect(resolve({ word: '长', pinyin: 'zhang3', sense: 'grow' })).toMatchObject({ status: 'active', target: { pinyin: 'zhang3' } })
    expect(resolve({ word: '里', pinyin: 'li3', sense: 'inside' })).toMatchObject({ ref: [V2, '里', '裡', 'li3', 'entry', 'inside'] })
    expect(resolve({ word: '里', pinyin: 'li3', sense: 'distance' })).toMatchObject({ ref: [V2, '里', '里', 'li3', 'entry', 'distance'] })
    for (const input of [
      { word: '长', pinyin: 'chang2', sense: 'grow' },
      { word: '长', pinyin: 'Chang2', sense: 'lengthy' },
      { word: '长', pinyin: 'cháng', sense: 'lengthy' },
      { word: '裡', pinyin: 'li3', sense: 'distance' },
      [V2, '里', '里', 'li3', 'entry', 'inside'],
      [V2, '长', '長', 'chang2', 'surname', 'lengthy'],
    ]) expectKept(resolve, input, 'unresolved')
  })

  it('does not depend on catalog order', () => {
    expect(createIdentityResolver(registry(), [...all].reverse())(long.ref)).toEqual(long)
  })

  it('cannot be changed by editing the registry or a result afterwards', () => {
    const source = registry()
    const own = createIdentityResolver(source, all)
    source.bindings[0].target.sense = 'edited'
    source.bindings[0].ref[5] = 'edited'
    source.retired.push([V2, '长'])
    const result = own(long.ref)
    expect(result).toEqual(long)
    if (result.status !== 'active') throw new Error('not active')
    expect(Object.isFrozen(result) && Object.isFrozen(result.ref) && Object.isFrozen(result.target)).toBe(true)
  })
})

describe('words and readings', () => {
  const resolve = createIdentityResolver(registry(), all)

  it('are recognized from both versions but never name a sense', () => {
    for (const version of [V1, V2]) {
      expect(resolve([version, '青'])).toEqual({ status: 'word', ref: [V2, '青'] })
      expect(resolve([version, '里', '里', 'Li3', 'surname'])).toEqual({ status: 'reading', ref: [V2, '里', '里', 'Li3', 'surname'] })
    }
  })

  it('need an exact head or row', () => {
    for (const input of [[V2, '長'], [V2, '请'], [V2, '里', '裡', 'Li3', 'surname'], [V2, '青', '青', 'qing1', 'surname']]) expectKept(resolve, input, 'unresolved')
  })
})

describe('changed wording', () => {
  const resolve = createIdentityResolver(registry(), all)

  it('accepts only the frozen v1 gloss, not a rewording, a neighbour or the token', () => {
    for (const gloss of ['test gloss: not  short', 'Test gloss: not short', 'long', 'lengthy', 'test gloss: get bigger']) {
      expectKept(resolve, [V1, '长', '長', 'chang2', 'entry', gloss], 'unresolved')
    }
    expectKept(resolve, [V2, '长', '長', 'chang2', 'entry', 'test gloss: not short'], 'unresolved')
  })
})

describe('missing packs', () => {
  it('leaves a sense unresolved until its row is loaded', () => {
    const before = createIdentityResolver(registry(), course)
    const after = createIdentityResolver(registry(), all)
    for (const input of doorInputs) {
      expectKept(before, input, 'unresolved')
      expect(after(input)).toMatchObject({ status: 'active', target: door.target })
    }
    expect(before(long.ref)).toEqual(long)
  })

  it('needs the exact row, not only the head', () => {
    for (const near of [row('门', '门', 'men2'), row('门', '門', 'Men2'), row('门', '門', 'men2', 'surname')]) {
      const resolve = createIdentityResolver(registry(), [near])
      for (const input of doorInputs) expectKept(resolve, input, 'unresolved')
    }
  })

  it('treats a repeated row as ambiguous', () => {
    const resolve = createIdentityResolver(registry(), [...all, ...optional])
    for (const input of [...doorInputs, door.ref.slice(0, 5)]) expectKept(resolve, input, 'unresolved')
  })
})

describe('retirement', () => {
  for (const [name, size] of [['sense', 6], ['reading', 5], ['word', 2]] as const) {
    it(`of a ${name} covers every way to name the sense, with or without its pack`, () => {
      const source = { ...registry(), retired: [door.ref.slice(0, size)] }
      for (const catalog of [course, all]) {
        const resolve = createIdentityResolver(source, catalog)
        for (const input of doorInputs) expectKept(resolve, input, 'retired')
        expect(resolve(long.ref)).toEqual(long)
      }
      const resolve = createIdentityResolver(source, all)
      expect(resolve([V1, '门']).status).toBe(size === 2 ? 'retired' : 'word')
      expect(resolve(door.legacy.slice(0, 5)).status).toBe(size === 6 ? 'reading' : 'retired')
    })
  }

  it('of a surname reading leaves the ordinary readings', () => {
    const surname = [V2, '里', '里', 'Li3', 'surname']
    const resolve = createIdentityResolver({ ...registry(), retired: [surname] }, all)
    expectKept(resolve, surname, 'retired')
    expect(resolve({ word: '里', pinyin: 'li3', sense: 'distance' }).status).toBe('active')
  })

  it('of one form leaves the other form with the same spelling and sound', () => {
    const resolve = createIdentityResolver({ ...registry(), retired: [[V2, '里', '裡', 'li3', 'entry']] }, all)
    expect(resolve({ word: '里', pinyin: 'li3', sense: 'inside' }).status).toBe('retired')
    expect(resolve({ word: '里', pinyin: 'li3', sense: 'distance' }).status).toBe('active')
  })
})

describe('inputs that name nothing', () => {
  const resolve = createIdentityResolver(registry(), all)

  it('keeps malformed and unknown inputs as they were', () => {
    for (const input of [
      null, undefined, 0, true, '', 'read|长|chang2', JSON.stringify(long.ref), {}, [], [V2], ['huiyi-lookup-v3', '长'],
      long.ref.slice(0, 3), long.ref.slice(0, 4), [...long.ref, 'more'], [V2, 1], [V2, ['长']], new Array(2),
      { word: '长', pinyin: 'chang2' }, { word: ['长'], pinyin: 'chang2', sense: 'lengthy' },
      { ...long.target, reference: long.ref }, { ...long.target, word: 'constructor' }, [V2, '__proto__'],
    ]) expectKept(resolve, input, 'unresolved')
  })

  it('gives a search redirect no identity', () => {
    expectKept(resolve, { word: '们', pinyin: 'men2', sense: 'door' }, 'unresolved')
    expectKept(resolve, [V2, '们'], 'unresolved')
  })
})

describe('registry checks', () => {
  type Registry = ReturnType<typeof registry>
  const build = (change: (source: Registry) => void) => () => {
    const source = registry()
    change(source)
    return createIdentityResolver(source, all)
  }

  it('accepts the unchanged registry and an empty one', () => {
    expect(build(() => {})).not.toThrow()
    expect(build((source) => { source.bindings = [] })).not.toThrow()
  })

  const cases: [string, (source: Registry) => void][] = [
    ['another format', (s) => { s.format = 'huiyi-lookup-v3' }],
    ['bindings that are not a list', (s) => { s.bindings = {} as never }],
    ['a missing retirement list', (s) => { delete (s as Partial<Registry>).retired }],
    ['a missing redirect list', (s) => { delete (s as Partial<Registry>).searchOnly }],
    ['a binding that is null', (s) => { s.bindings[0] = null as never }],
    ['a short reference', (s) => { s.bindings[0].ref.pop() }],
    ['a v1 reference', (s) => { s.bindings[0].ref[0] = V1 }],
    ['an unknown category', (s) => { s.bindings[0].ref[4] = s.bindings[0].legacy[4] = 'name' }],
    ['pinyin with tone marks', (s) => { s.bindings[0].ref[3] = s.bindings[0].legacy[3] = s.bindings[0].target.pinyin = 'cháng' }],
    ['a sense that is not a token', (s) => { s.bindings[0].ref[5] = s.bindings[0].target.sense = 'not short' }],
    ['a target for another reading', (s) => { s.bindings[0].target.pinyin = 'zhang3' }],
    ['a target with extra fields', (s) => { Object.assign(s.bindings[0].target, { lesson: 1 }) }],
    ['a legacy location on another row', (s) => { s.bindings[0].legacy[3] = 'zhang3' }],
    ['a blank legacy gloss', (s) => { s.bindings[0].legacy[5] = ' ' }],
    ['no aliases', (s) => { s.bindings[0].aliases = [] }],
    ['aliases without the head', (s) => { s.bindings[0].aliases = ['長'] }],
    ['a repeated alias', (s) => { s.bindings[0].aliases.push('长') }],
    ['an alias that is neither spelling of the row', (s) => { s.bindings[4].aliases.push('问') }],
    ['an alias that is only a search redirect', (s) => { s.searchOnly.push({ query: '門', head: '门' }) }],
    ['a malformed redirect', (s) => { s.searchOnly.push({ query: '问' } as never) }],
    ['the same binding twice', (s) => { s.bindings.push(registry().bindings[0]) }],
    ['one spelling, sound and token for two forms', (s) => { s.bindings.push(binding('里', '里', 'li3', 'inside', 'test gloss: other')) }],
    ['two senses for one legacy location', (s) => { s.bindings.push(binding('长', '長', 'chang2', 'other', 'test gloss: not short')) }],
    ['a reused retired sense', (s) => { s.retired = [door.ref]; s.bindings.push(binding('门', '門', 'men2', 'door', 'test gloss: new use')) }],
    ['a v1 retirement', (s) => { s.retired = [[V1, '门']] }],
    ['a retirement of the wrong length', (s) => { s.retired = [[V2, '门', '門']] }],
    ['a retired reading with tone marks', (s) => { s.retired = [[V2, '门', '門', 'mén', 'entry']] }],
    ['a retired reading without a tone number', (s) => { s.retired = [[V2, '门', '門', 'men', 'entry']] }],
    ['a retired reading of an unknown category', (s) => { s.retired = [[V2, '门', '門', 'men2', 'bogus']] }],
    ['a retired sense whose binding was removed', (s) => { s.retired = [door.ref]; s.bindings.pop() }],
  ]
  it.each(cases)('rejects %s', (_name, change) => {
    expect(build(change)).toThrow('Dictionary identity registry')
  })

  it('rejects values that are not a registry', () => {
    for (const value of [null, undefined, [], 'text']) expect(() => createIdentityResolver(value, all)).toThrow('Dictionary identity registry')
  })
})
