// Readings that the dictionary explains only by a word: 行 héng is "used in
// 道行". The character's short gloss has lost the word's pinyin, so it is
// looked up again here, and never guessed. Pure: the entry renders what
// this returns.

import type { MessageKey } from './messages.ts'
import type { AppData, Entry, LessonWord } from './model/types.ts'

export interface Reference {
  word: string
  /** Its traditional forms, where the dictionary writes them: 胡同/衚衕. */
  traditional?: string
  /** Tone numbers, one syllable per character; absent when no source gives a single matching reading. */
  pinyin?: string
  display?: string
  /** The lesson word with exactly this reading: the only kind that can be linked. */
  target?: LessonWord
  /** Words from the same definition: 洪洞 is "the name of a place in Shanxi". */
  note?: string
}

// CC-CEDICT, Mainland reading: "skills acquired through religious practice;
// (fig.) ability; skill". The lesson export has no 道行, so its gloss is here.
const GLOSSES: Record<string, MessageKey> = { '道行|dao4 heng2': 'character.gloss.daoheng' }

export const editorialGloss = ({ word, pinyin }: Reference): MessageKey | undefined => GLOSSES[`${word}|${pinyin}`]

const MARKS = ['\u0304', '\u0301', '\u030c', '\u0300', '']

/** Tone-number pinyin in; tone marks out (dao4 heng2 → dào héng, zi4 ge3 r5 → zì gě r). */
export function toneMarks(pinyin: string): string {
  return pinyin.replace(/([a-zü]+)([1-5])/gi, (_, letters: string, tone: string) => {
    const main = /[ae]/i.exec(letters) ?? /o(?=u)/i.exec(letters) ?? /[iouü](?=[^iouü]*$)/i.exec(letters) ?? /[mn]/i.exec(letters)
    const at = (main?.index ?? 0) + 1
    return (letters.slice(0, at) + MARKS[Number(tone) - 1] + letters.slice(at)).normalize('NFC')
  })
}

const LINKED = /(?:(\p{Script=Han}+)\|)?(\p{Script=Han}+)\[([^\]]+)\]/gu
const ONE = /^(?:(\p{Script=Han}+)\|)?(\p{Script=Han}+)(?:\[([^\]]+)\])?(?: \(([^[\]]+)\))?$/u

/** CC-CEDICT writes ü as u:, which the export spaces out (nu : 3). */
const syllablesOf = (pinyin: string) => pinyin.replace(/u\s*:\s*/g, 'ü').trim()

/** A definition in; the words it names if it says only "used in …", else null. */
export function parseReferences(definition: string): Pick<Reference, 'word' | 'traditional' | 'pinyin' | 'note'>[] | null {
  if (!definition.startsWith('used in ')) return null
  const parts = definition.slice('used in '.length).split(' and ').map((part) => ONE.exec(part))
  if (!parts.every((part) => part !== null)) return null
  return parts.map(([, traditional, word, pinyin, note]) => ({ word, traditional, pinyin: pinyin && syllablesOf(pinyin), note }))
}

/** A definition as text for the character's gloss: no traditional form or bracketed reading. */
export const plainDefinition = (definition: string) =>
  definition.replace(/\p{Script=Han}+\|(?=\p{Script=Han})/gu, '').replace(/ ?\[[^\]]*\d\]/g, '')

const SYLLABLE = /[a-zü]+[1-5]/gi
/** An example as written: mostly hanzi, but also 237号房间, 对… or 除了他，谁也没来. */
const TOKEN = '[^\\s|[\\](),;:"]'
const PAIR = new RegExp(`(${TOKEN}+)\\|(${TOKEN}+)`, 'gu')
const GIVEN = new RegExp(`(${TOKEN}*)\\s*\\[([^\\]]*[1-5])\\]`, 'gu')
const BRACKET = /\s*\[([^\]]*[1-5])\]/g

/**
 * A CC-CEDICT definition in; the same text as a learner reads it. Only its
 * notation changes: 個|个[ge4] becomes 个/個 gè, [xing4] xìng and CL "measure word".
 */
export function readableDefinition(definition: string): string {
  return definition
    .replace(PAIR, (_, traditional: string, simplified: string) =>
      traditional === simplified ? simplified : `${simplified}/${traditional}`)
    .replace(BRACKET, (_, pinyin: string) => ' ' + toneMarks(syllablesOf(pinyin)).replace(/ ,/g, ','))
    .replace(/(^|[^\p{L}])CL:/gu, (_, before: string) => `${before}${before ? 'm' : 'M'}easure word: `)
    .replace(/,(?=\p{Script=Han})/gu, ', ')
}

/** Every word a definition gives the pinyin of; a reading on its own ("Taiwan pr. [xing4]") is the subject's. */
export function pinyinIn(definition: string, subject: string): { word: string; pinyin: string }[] {
  return [...definition.matchAll(GIVEN)].flatMap(([, word, pinyin]) => {
    const syllables = syllablesOf(pinyin).match(SYLLABLE)
    if (!syllables) return []
    return [{ word: /\p{Script=Han}/u.test(word) ? word.replace(/[^\p{L}\p{N}]/gu, '') : subject, pinyin: syllables.join(' ') }]
  })
}

/**
 * A reading's records and the meaning already shown above them in; the records
 * to list below it. "bank" is not listed again under the meaning "bank", nor
 * "operation" under "operation; action". A record told apart by another
 * traditional form or as a name keeps its definitions, so the two stay together.
 */
export function furtherEntries(entries: Entry[], meaning: string, isTagged: (entry: Entry) => boolean): Entry[] {
  const said = new Set(meaning.split('; '))
  const isSaid = (definition: string) => {
    const text = parseReferences(definition) ? plainDefinition(definition) : definition
    return text === meaning || text.split('; ').every((part) => said.has(part))
  }
  return entries.flatMap((entry) => {
    const definitions = entry.definitions.filter((definition) => !isSaid(definition))
    if (definitions.length > 0) return [{ ...entry, definitions }]
    return isTagged(entry) ? [entry] : []
  })
}

/** Whether the word's reading has this character reading where the character stands. */
function agrees(word: string, pinyin: string, character: string, reading: string): boolean {
  const syllables = pinyin.toLowerCase().split(' ')
  const characters = Array.from(word)
  return syllables.length === characters.length && characters.some((each, index) => each === character && syllables[index] === reading)
}

const indexes = new WeakMap<AppData, Map<string, Set<string>>>()

/** Every word a definition in the data names with a reading, and those readings. */
function namedReadings(data: AppData): Map<string, Set<string>> {
  let index = indexes.get(data)
  if (index) return index
  index = new Map()
  for (const { entries } of data.words.values()) {
    for (const definition of entries.flatMap((entry) => entry.definitions)) {
      for (const [, , word, pinyin] of definition.matchAll(LINKED)) {
        index.set(word, (index.get(word) ?? new Set()).add(syllablesOf(pinyin)))
      }
    }
  }
  indexes.set(data, index)
  return index
}

/**
 * A character, one of its readings with its gloss, and the data in; the words
 * the gloss refers to, or null if it is an ordinary meaning. A word's reading
 * comes from, in order: the character's own record for this reading, the lesson
 * word itself, any other definition that names the word. It must have the
 * character's reading in the character's place, and be the only one that does.
 */
export function glossReferences(character: string, reading: { pinyin: string; meaning: string }, data: AppData): Reference[] | null {
  const named = parseReferences(reading.meaning)
  if (!named) return null
  const own = (data.words.get(character)?.entries ?? [])
    .filter((entry) => entry.pinyin.toLowerCase() === reading.pinyin)
    .flatMap((entry) => entry.definitions.flatMap((definition) => parseReferences(definition) ?? []))
  return named.map(({ word }) => {
    const only = (found: Iterable<string | undefined>) => {
      const matching = [...new Set(found)].filter((pinyin) => pinyin !== undefined && agrees(word, pinyin, character, reading.pinyin))
      return matching.length === 1 ? matching[0] : undefined
    }
    const taught = data.words.get(word)
    const pinyin = only(own.filter((each) => each.word === word).map((each) => each.pinyin)) ?? only([taught?.pinyin]) ?? only(namedReadings(data).get(word) ?? [])
    if (!pinyin) return { word }
    const target = taught?.pinyin.toLowerCase() === pinyin.toLowerCase() ? taught : undefined
    return {
      word, pinyin, target,
      display: target?.display ?? toneMarks(pinyin),
      traditional: [...new Set(own.flatMap((each) => each.word === word && each.traditional ? [each.traditional] : []))].join('/') || undefined,
      note: own.find((each) => each.word === word && each.note)?.note,
    }
  })
}
