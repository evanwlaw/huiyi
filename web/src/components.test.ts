import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { answerSyllables, Entries, entryGroups } from './components.tsx'
import { exampleDefinitions } from './examples.tsx'
import { DATA } from './model/testing.ts'
import type { LessonWord } from './model/types.ts'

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
    const html = renderToStaticMarkup(createElement(Entries, { word: word('的') }))
    expect(html).toMatch(/^<details class="entries">/)
    expect(html).toContain('Other pronunciations: <span lang="zh-Latn-pinyin">dī · dí · dì</span>')
    // Each definition is its own list item.
    expect(html).toContain('<li>(bound form) a taxi; a cab (abbr. for 的士[di1 shi4])</li>')
    // A traditional form is tagged only where it differs from the word.
    expect(renderToStaticMarkup(createElement(Entries, { word: word('了') }))).toContain('<span class="tag" lang="zh-TW">瞭</span>')
    expect(html).not.toContain('class="tag"')
  })
})

describe('mini dictionary', () => {
  it('uses the taught lexical reading even with other readings or tone changes', () => {
    const entry = word('了')
    expect(exampleDefinitions(entry)).toEqual(entry.entries.filter((e) => e.pinyin === 'le5').flatMap((e) => e.definitions))
    expect(exampleDefinitions({ ...entry, entries: [] })).toEqual([entry.meaning])
    expect(exampleDefinitions({ ...entry, pinyin: 'unknown' })).toEqual([entry.meaning])
  })
})
