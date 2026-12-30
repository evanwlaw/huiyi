import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { answerSyllables, Definitions, Entries, entryGroups, otherCharacterReadings } from './components.tsx'
import { exampleDefinitions } from './examples.tsx'
import { emptyState } from './model/learner.ts'
import { DATA } from './model/testing.ts'
import type { Entry, LessonWord } from './model/types.ts'
import { WordPage } from './pages.tsx'

const word = (simplified: string): LessonWord => DATA.words.get(simplified)!

it('aligns the displayed syllables by character and falls back for unsplittable readings', () => {
  expect(answerSyllables({ simplified: '不是', display: 'bú shì' })).toEqual(['bú', 'shì'])
  expect(answerSyllables({ simplified: '花儿', display: 'huār' })).toBeNull()
})

describe('dictionary entries', () => {
  it('group by reading, the word’s own reading first', () => {
    const groups = entryGroups(word('了'))
    expect(groups.map((group) => group.display)).toEqual(['le', 'liǎo', 'liào'])
    // Both liǎo entries (了 and 瞭) sit under one reading.
    expect(groups[1].entries.map((entry) => entry.traditional)).toEqual(['了', '瞭'])
  })

  it('put the own reading first even when the dictionary lists it later', () => {
    const 行: LessonWord = {
      ...word('了'),
      simplified: '行',
      pinyin: 'xing2',
      display: 'xíng',
      entries: [
        { pinyin: 'hang2', display: 'háng', traditional: '行', definitions: ['row'], proper_name: false, is_surname: false },
        { pinyin: 'xing2', display: 'xíng', traditional: '行', definitions: ['to walk', 'OK'], proper_name: false, is_surname: false },
      ],
    }
    expect(entryGroups(行).map((group) => group.display)).toEqual(['xíng', 'háng'])
  })

  it('stay collapsed under a summary that names the other readings', () => {
    const html = renderToStaticMarkup(createElement(Entries, { word: word('的'), data: DATA }))
    expect(html).toMatch(/^<details class="entries">/)
    expect(html).toContain('Other pronunciations: <span lang="zh-Latn-pinyin">dī · dí · dì</span>')
    // Each definition is its own list item.
    expect(html).toContain('<li>(bound form) a taxi; a cab (abbr. for 的士[di1 shi4])</li>')
    // A traditional form is tagged only where it differs from the word.
    expect(renderToStaticMarkup(createElement(Entries, { word: word('了'), data: DATA }))).toContain('<span class="tag" lang="zh-TW">瞭</span>')
    expect(html).not.toContain('class="tag"')
  })
})

it('names the character readings the closed line prints, and none for a word without other readings', () => {
  const entry = (pinyin: string, display: string) => ({ pinyin, display, traditional: '', definitions: [], proper_name: false, is_surname: false })
  const 多少: LessonWord = { ...word('了'), simplified: '多少', pinyin: 'duo1 shao5', display: 'duō shao', entries: [entry('duo1 shao5', 'duō shao'), entry('duo1 shao3', 'duō shǎo')] }
  expect(otherCharacterReadings(多少)).toEqual(['少|shao3']) // 多 duō is the word’s own
  expect(otherCharacterReadings({ ...多少, entries: 多少.entries.slice(0, 1) })).toEqual([])
  expect(otherCharacterReadings(word('了'))).toEqual(['了|liao3', '了|liao4'])
})

describe('definitions on the full entry', () => {
  const entry = { pinyin: 'fa4', display: 'fà', traditional: '髮', definitions: ['hair'], proper_name: false, is_surname: false }
  const html = (entries: Entry[], meaning: string, forms: string[]) => renderToStaticMarkup(createElement(Definitions, { entries, meaning, forms }))

  it('are open, and say only what the meaning above does not', () => {
    expect(html([{ ...entry, definitions: ['hair', 'Taiwan pr. [fa3]'] }], 'hair', ['髮'])).toContain('<ol class="definitions" lang="en"><li>Taiwan pr. fǎ</li></ol>')
    expect(html([entry], 'hair', ['髮'])).toBe('')
    expect(html([], 'hair', [])).toBe('')
  })

  it('put the shown form before its variants', () => {
    const shown = html([{ ...entry, traditional: '噹', definitions: ['ding dong'] }, { ...entry, traditional: '當', definitions: ['manage'] }], 'when', ['當'])
    expect(shown.indexOf('manage')).toBeLessThan(shown.indexOf('噹'))
  })

  it('put names after ordinary senses', () => {
    const shown = html([{ ...entry, definitions: ['a title'], proper_name: true }, { ...entry, definitions: ['a school'] }], 'hair', ['髮'])
    expect(shown.indexOf('a school')).toBeLessThan(shown.indexOf('a title'))
  })

  it('keep a record together with the form or name that tells it apart', () => {
    expect(html([entry], 'hair', ['发'])).toMatch(/髮.*<li>hair<\/li>/)
    expect(html([{ ...entry, is_surname: true }], 'hair', ['髮'])).toMatch(/surname.*<li>hair<\/li>/)
    // Two forms of one reading: each names its own definitions.
    const both = html(word('了').entries.filter((each) => each.pinyin === 'liao3'), 'understand (了解), finish', ['了', '瞭'])
    expect(both.match(/<span class="tag" lang="zh-TW">[了瞭]<\/span>/g)).toHaveLength(2)
  })
})

it('places a supplied familiarity control once, under the word and reading it is about and outside any disclosure', () => {
  const page = (familiarity?: (word: string, reading: string) => string) => renderToStaticMarkup(createElement(WordPage, { data: DATA, state: emptyState(), word: '了', onSkip: null, familiarity }))
  const rendered = page((word, reading) => word === '了' && reading === 'liao3' ? 'FAMILIARITY' : '')
  const [before, after, ...more] = rendered.split('FAMILIARITY')
  expect(more).toEqual([])
  expect(before.split('data-reading-row="').at(-1)).toMatch(/^liao3"/)
  expect(rendered).not.toContain('<details')
  expect(after).toContain('Reading it')
  expect(page()).toBe(before + after)
})

describe('mini dictionary', () => {
  it('uses the taught lexical reading even with other readings or tone changes', () => {
    const entry = word('了')
    expect(exampleDefinitions(entry)).toEqual(entry.entries.filter((e) => e.pinyin === 'le5').flatMap((e) => e.definitions))
    expect(exampleDefinitions({ ...entry, entries: [] })).toEqual([entry.meaning])
    expect(exampleDefinitions({ ...entry, pinyin: 'unknown' })).toEqual([entry.meaning])
  })
})
