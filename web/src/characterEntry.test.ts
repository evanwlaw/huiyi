import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { loadData } from '../scripts/data.ts'
import { emptyState } from './model/learner.ts'
import { DATA } from './model/testing.ts'
import type { AppData } from './model/types.ts'
import { CharacterPage, WordPage } from './pages.tsx'
import { toneMarks } from './references.ts'

const asWord = (data: AppData, word: string, reading?: string, familiarity?: (word: string, reading: string) => string) =>
  renderToStaticMarkup(createElement(WordPage, { data, state: emptyState(), word, reading, familiarity, onSkip: async () => true }))
const asCharacter = (data: AppData, character: string, reading?: string, familiarity?: (word: string, reading: string) => string) =>
  renderToStaticMarkup(createElement(CharacterPage, { data, state: emptyState(), character, reading, familiarity, onSkip: async () => true }))
const lead = (html: string) => /<h1.*?<rt[^>]*>([^<]*)<\/rt>/.exec(html)?.[1]

describe('one entry for a character', () => {
  it('is the same from either address, for every reading', () => {
    for (const reading of [undefined, 'le5', 'liao3', 'liao4', 'xing2']) expect(asWord(DATA, '了', reading)).toBe(asCharacter(DATA, '了', reading))
  })

  it('keeps reports with their reading and Skip with the course word in either order', () => {
    const report = (word: string, reading: string) => word === '了' && reading === 'le5' ? 'FAMILIARITY' : ''
    for (const reading of [undefined, 'liao3', 'liao4']) {
      for (const html of [asWord(DATA, '了', reading, report), asCharacter(DATA, '了', reading, report)]) {
        expect(lead(html)).toBe(reading === 'liao3' ? 'liǎo' : reading === 'liao4' ? 'liào' : 'le')
        expect(html.split('FAMILIARITY')).toHaveLength(2)
        expect(html).not.toContain('<details')
        expect(html.split('FAMILIARITY')[0].split('data-reading-row="').at(-1)).toMatch(/^le5"/)
        const course = /<section class="course".*?<\/section>/.exec(html)![0]
        expect(course).not.toContain('FAMILIARITY')
        expect(course).toContain('aria-label="Skip this word 了 le"')
        expect(course).toContain('Reading it')
        expect(html.match(/data-testid="skip-word"|Reading it/g)).toHaveLength(2)
        expect(html).toContain('id="skip-means"')
      }
    }
  })
})

/** What the markup shows, as text. Nothing on an entry may be closed or hidden, so all of it is on screen. */
function shownText(html: string): string {
  expect(html).not.toMatch(/<details|<dialog|<[^>"]*("[^"]*"[^>"]*)* hidden[=> ]|display:/)
  return html.replace(/<[^>]*>/g, ' ').replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/\s+/g, ' ')
}

/** The parts of a raw definition that are missing from the text: its English, its hanzi in both scripts, its pinyin. */
function lost(definition: string, text: string): string[] {
  const pinyin = [...definition.matchAll(/\[([^\]]*[1-5])\]/g)].map(([, numbers]) => toneMarks(numbers.replace(/u\s*:\s*/g, 'ü')).replace(/ ,/g, ','))
  const hanzi = definition.match(/[\p{Script=Han}，]+/gu) ?? []
  const english = definition.replace(/\[[^\]]*[1-5]\]/g, '\n').replace(/[\p{Script=Han}，|]+/gu, '\n').replace(/\bCL:/g, '\n').split(/\n|; /).map((part) => part.trim()).filter((part) => /[a-z]/i.test(part))
  return [...pinyin, ...hanzi, ...english].filter((part) => !text.toLowerCase().includes(part.toLowerCase()))
}

// The whole lesson export, where it is available (HUIYI_DATA).
describe.skipIf(!process.env.HUIYI_DATA)('the lesson export', () => {
  it('has one complete entry per character, from both addresses and every reading', () => {
    const data = loadData()
    let both = 0
    let only = 0
    for (const record of data.characters.values()) {
      const character = record.simplified
      const word = data.words.get(character)
      if (word) both++
      else only++
      for (const reading of [undefined, ...record.readings.map((each) => each.pinyin)]) {
        const html = asCharacter(data, character, reading)
        expect(asWord(data, character, reading), character).toBe(html)
        const shown = record.readings.find((each) => each.pinyin === (reading ?? word?.pinyin.toLowerCase())) ?? record.readings[0]
        expect(lead(html)?.toLowerCase(), character).toBe(shown.display)
        // Every reading is on the page once: the one asked for, the course word, then the rest.
        const rows = [...html.matchAll(/data-reading-row="([^"]+)"/g)].map((match) => match[1])
        const own = word?.pinyin.toLowerCase()
        expect([...rows].sort(), character).toEqual(record.readings.map((each) => each.pinyin).sort())
        expect(rows.slice(0, 2), character).toEqual([...new Set([shown.pinyin, own ?? rows[1]])].concat(rows.slice(1)).slice(0, Math.min(2, rows.length)))
        expect(html.split(`href="#/word/${encodeURIComponent(character)}"`), character + ' links to itself').toHaveLength(1)
        expect(html.match(/<h1/g), character).toHaveLength(1)
        expect(html.match(/data-testid="skip-word"/g)?.length ?? 0, character).toBe(word ? 1 : 0)
        const text = shownText(html)
        for (const each of record.readings) expect(text.toLowerCase(), character).toContain(each.display)
        for (const definition of word?.entries.flatMap((entry) => entry.definitions) ?? []) expect(lost(definition, text), `${character}: ${definition}`).toEqual([])
        expect(text, character).not.toMatch(/\[[a-zü: ]+[1-5]|\||CL:/i)
        for (const form of record.traditional) if (form !== character) expect(html, character).toContain(form)
      }
    }
    expect([both, only]).toEqual([992, 812])
  }, 60_000)

  it('shows every definition of every longer word too', () => {
    const data = loadData()
    let checked = 0
    for (const word of data.words.values()) {
      if (Array.from(word.simplified).length === 1) continue
      checked++
      const text = shownText(asWord(data, word.simplified))
      for (const { display, traditional, definitions } of word.entries) {
        expect(text.toLowerCase(), word.simplified).toContain(display.toLowerCase())
        if (traditional) expect(text, word.simplified).toContain(traditional)
        for (const definition of definitions) expect(lost(definition, text), `${word.simplified}: ${definition}`).toEqual([])
      }
      expect(text, word.simplified).not.toMatch(/\[[a-zü: ]+[1-5]|\||CL:/i)
    }
    expect(checked).toBe(3800)
  }, 60_000)
})
