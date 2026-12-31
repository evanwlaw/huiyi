import { describe, expect, it } from 'vitest'
import { href, parseRoute, type Route } from './route.ts'

describe('routes', () => {
  it('read every page from the hash, and anything else as home', () => {
    expect(parseRoute('')).toEqual({ page: 'home' })
    expect(parseRoute('#/')).toEqual({ page: 'home' })
    expect(parseRoute('#/nowhere')).toEqual({ page: 'home' })
    expect(parseRoute('#/word/%E9%93%B6%E8%A1%8C')).toEqual({ page: 'word', word: '银行' })
    expect(parseRoute('#/character/行')).toEqual({ page: 'character', character: '行' })
    expect(parseRoute('#/search?q=yin%20hang')).toEqual({ page: 'search', query: 'yin hang' })
    expect(parseRoute('#/about')).toEqual({ page: 'about' })
    expect(parseRoute('#/placement')).toEqual({ page: 'placement' })
    expect(parseRoute('#/settings')).toEqual({ page: 'settings' })
  })

  it('recovers from incomplete percent escapes in links', () => {
    expect(parseRoute('#/word/%E9%93')).toEqual({ page: 'home' })
    expect(parseRoute('#/character/%')).toEqual({ page: 'home' })
    expect(parseRoute('#/search?q=50%25')).toEqual({ page: 'search', query: '50%' })
  })

  it('round-trip through href', () => {
    const routes: Route[] = [
      { page: 'home' },
      { page: 'practice' },
      { page: 'search', query: '银行 hang' },
      { page: 'word', word: '银行' },
      { page: 'character', character: '行' },
      { page: 'about' },
      { page: 'sources' },
      { page: 'privacy' },
      { page: 'placement' },
      { page: 'settings' },
    ]
    for (const route of routes) expect(parseRoute(href(route))).toEqual(route)
  })
})

it('keeps the exact progress page and reading through a dictionary visit', () => {
  const from = { page: 'progress', topic: 'readingsIntroduced', part: 2, reading: '行|hang2' } as const
  for (const route of [from, { page: 'word', word: '银行', from } as const]) expect(parseRoute(href(route))).toEqual(route)
  expect(parseRoute('#/progress/unknown')).toEqual({ page: 'home' })
})

it('carries the reading a character was opened from, and drops any other hint', () => {
  const from = { page: 'progress', topic: 'readingsIntroduced', part: 2, reading: '行|hang2' } as const
  for (const route of [
    { page: 'character', character: '行', reading: 'hang2' },
    { page: 'word', word: '行', reading: 'heng2' },
    { page: 'character', character: '绿', reading: 'lü4' },
    { page: 'character', character: '行', reading: 'xing2', from },
    { page: 'word', word: '行', reading: 'hang2', from: { page: 'skipped' } },
  ] as const) expect(parseRoute(href(route))).toEqual(route)
  expect(href({ page: 'character', character: '行', reading: 'hang2' })).toBe('#/character/%E8%A1%8C?as=hang2')
  for (const hint of ['', 'HANG2', 'hang', 'hang6', '%3Cb%3E', 'hang2 xing2']) {
    expect(parseRoute('#/character/行?as=' + hint)).toEqual({ page: 'character', character: '行' })
  }
  expect(parseRoute('#/word/银行?as=hang2')).toEqual({ page: 'word', word: '银行' })
})
