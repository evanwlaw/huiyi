// Checks the pinyin of the interface strings (src/messages.ts) against the
// pipeline's dictionary data, the same CC-CEDICT and Unihan readings the
// lessons use:
//
//   npm run ui-pinyin              data from ../data/build (python -m pipeline.build)
//   node scripts/ui-pinyin.ts DIR
//
// 1. Each message's pinyin has one syllable per Han character of its Chinese.
// 2. Each syllable is a dictionary reading of its character, allowing the
//    neutral tone and the spoken tone changes of 一 and 不.
// 3. Where the characters form a dictionary word (longest match, 2-4
//    characters), the syllables are one of that word's readings: this catches
//    a valid reading in the wrong context, such as 行 xíng in 导航.
//
// Exits 1 on any failure. Neutral tones on characters the dictionary gives
// only full tones are listed for review but do not fail.

import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { ALTERNATIVES, MESSAGES } from '../src/messages.ts'

const dataFolder = resolve(process.argv[2] ?? '../data/build')
const HAN = /\p{Script=Han}/u
const PLACEHOLDER = /\{(\w+)\}/g

const MARKS: Record<string, [string, number]> = {}
for (const [plainVowel, marked] of Object.entries({ a: 'āáǎà', e: 'ēéěè', i: 'īíǐì', o: 'ōóǒò', u: 'ūúǔù', ü: 'ǖǘǚǜ' })) {
  Array.from(marked).forEach((mark, index) => (MARKS[mark] = [plainVowel, index + 1]))
}

/** 'zhōng' -> 'zhong1', 'de' -> 'de5', 'lǜ' -> 'lü4' (the pipeline normalizes CC-CEDICT u: to ü). */
export function toNumbered(syllable: string): string {
  let tone = 5
  let base = ''
  for (const character of syllable.toLowerCase()) {
    const mark = MARKS[character]
    if (mark) {
      base += mark[0]
      tone = mark[1]
    } else base += character
  }
  return base + tone
}

const toneless = (numbered: string) => numbered.replace(/[1-5]$/, '')

interface CharacterRecord {
  simplified: string
  readings: { pinyin: string }[]
}
interface WordRecord {
  simplified: string
  readings: { pinyin: string }[]
}

const characters = new Map<string, Set<string>>()
for (const record of JSON.parse(readFileSync(join(dataFolder, 'characters.json'), 'utf-8')) as CharacterRecord[]) {
  characters.set(record.simplified, new Set(record.readings.map((reading) => reading.pinyin.toLowerCase())))
}
const words = new Map<string, string[][]>()
for (const record of JSON.parse(readFileSync(join(dataFolder, 'words.json'), 'utf-8')) as WordRecord[]) {
  if (Array.from(record.simplified).length < 2) continue
  words.set(
    record.simplified,
    record.readings.map((reading) => reading.pinyin.toLowerCase().split(' ')),
  )
}

/** Whether a numbered syllable is acceptable for a character, and whether only as a neutral tone. */
function characterVerdict(character: string, syllable: string): 'ok' | 'neutral' | 'wrong' {
  const readings = characters.get(character)
  if (!readings) return 'wrong'
  if (readings.has(syllable)) return 'ok'
  if (character === '一' && ['yi2', 'yi4'].includes(syllable)) return 'ok'
  if (character === '不' && syllable === 'bu2') return 'ok'
  if (syllable.endsWith('5') && [...readings].some((reading) => toneless(reading) === toneless(syllable))) return 'neutral'
  return 'wrong'
}

/** Syllables of a dictionary word match the ones given, up to the neutral tone and 一/不 tone changes. */
function sameWordReading(given: string[], dictionary: string[], text: string[]): boolean {
  if (given.length !== dictionary.length) return false
  return given.every((syllable, index) => {
    const expected = dictionary[index]
    if (syllable === expected) return true
    if (toneless(syllable) !== toneless(expected)) return false
    if (syllable.endsWith('5') || expected.endsWith('5')) return true
    return text[index] === '一' || text[index] === '不'
  })
}

/**
 * Reviewed places where the longest dictionary match is not the word meant.
 * Each entry: the characters and the reading that is right in our strings.
 */
const NOT_A_WORD: Record<string, { reading: string; why: string }> = {
  都会: { reading: 'dou1 hui4', why: '都 + 会 "all will" (每个词都会…), not 都会 dūhuì "metropolis"' },
}

let failures = 0
const neutrals: string[] = []
let checked = 0
let inWords = 0

const catalog = {
  ...MESSAGES,
  ...Object.fromEntries(Object.entries(ALTERNATIVES).flatMap(([key, choices]) =>
    choices.map((choice, i) => [`${key}.${i}`, choice]))),
}
for (const [key, message] of Object.entries(catalog)) {
  const chinese = message.zh.replace(PLACEHOLDER, '\u0000')
  const han = Array.from(chinese).filter((character) => HAN.test(character))
  const syllables = message.py.split(' ').filter(Boolean)
  if (han.length !== syllables.length) {
    console.log(`FAIL ${key}: ${han.length} characters, ${syllables.length} syllables`)
    failures++
    continue
  }
  const numbered = syllables.map(toNumbered)
  han.forEach((character, index) => {
    checked++
    const verdict = characterVerdict(character, numbered[index])
    if (verdict === 'wrong') {
      console.log(`FAIL ${key}: ${character} ${syllables[index]} is not a dictionary reading (${[...(characters.get(character) ?? [])].join(', ') || 'no entry'})`)
      failures++
    } else if (verdict === 'neutral') neutrals.push(`${key}: ${character} ${syllables[index]}`)
  })
  // Context: runs of Han characters (no placeholder or punctuation between), longest dictionary word first.
  const runs: { text: string[]; start: number }[] = []
  let position = 0
  for (const piece of chinese.split(/[^\p{Script=Han}]+/u)) {
    const text = Array.from(piece)
    if (text.length) runs.push({ text, start: position })
    position += text.length
  }
  for (const run of runs) {
    let index = 0
    while (index < run.text.length) {
      let matched = 1
      for (let length = Math.min(4, run.text.length - index); length >= 2; length--) {
        const word = run.text.slice(index, index + length).join('')
        const readings = words.get(word)
        if (!readings) continue
        matched = length
        inWords += length
        const given = numbered.slice(run.start + index, run.start + index + length)
        const text = run.text.slice(index, index + length)
        const reviewed = NOT_A_WORD[word]?.reading.split(' ')
        if (!readings.some((reading) => sameWordReading(given, reading, text)) && !(reviewed && sameWordReading(given, reviewed, text))) {
          console.log(
            `FAIL ${key}: ${word} read ${syllables.slice(run.start + index, run.start + index + length).join(' ')}; dictionary: ${readings.map((reading) => reading.join(' ')).join(' | ')}`,
          )
          failures++
        }
        break
      }
      index += matched
    }
  }
}

console.log(`${Object.keys(catalog).length} messages, ${checked} annotated characters, ${inWords} of them inside dictionary words.`)
if (neutrals.length) {
  console.log(`Neutral tones the dictionary lists only with a full tone (review):`)
  for (const line of neutrals) console.log(`  ${line}`)
}
console.log(failures === 0 ? 'All interface pinyin matches the dictionary.' : `${failures} problems.`)
if (failures) process.exit(1)
