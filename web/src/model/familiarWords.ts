// Which of the words a learner said they know by ear use a character reading.
import type { Familiarity } from './familiarity.ts'
import type { SenseTarget } from './dictionaryIdentity.ts'
import { linkedReading } from './lookup.ts'
import type { AppData, LessonWord } from './types.ts'

export const FAMILIAR_WORDS_SHOWN = 4

/**
 * The data, the markable senses, the learner's answer about each, a character
 * reading and the words to leave out in; up to `limit` words the learner said
 * they use or understand that have that character with that reading. Words
 * that say it in its own tone come first, then those that say it neutral
 * (笑话 for 话 huà); each group most frequent first. A reading the dictionary
 * can't link (头发 for 发 fā) supports nothing.
 */
export function familiarWords(
  data: AppData,
  senses: readonly { target: SenseTarget }[],
  answer: (target: SenseTarget) => Familiarity | undefined,
  character: string,
  reading: string,
  exclude: ReadonlySet<string>,
  limit = FAMILIAR_WORDS_SHOWN,
): LessonWord[] {
  const found = new Map<string, { word: LessonWord; isNeutral: boolean }>()
  for (const { target } of senses) {
    const word = data.words.get(target.word)
    // A report about another reading of the spelling says nothing about this one.
    if (!word || word.pinyin !== target.pinyin || exclude.has(word.simplified) || found.has(word.simplified)) continue
    const said = answer(target)
    if (said !== 'use' && said !== 'understand') continue
    const syllables = word.pinyin.toLowerCase().split(' ')
    const spoken = Array.from(word.simplified).flatMap((each, index) =>
      each === character && linkedReading(word, index, data) === reading ? [syllables[index]] : [])
    if (spoken.length) found.set(word.simplified, { word, isNeutral: !spoken.includes(reading) })
  }
  const rank = (word: LessonWord) => word.frequency_rank ?? Number.MAX_SAFE_INTEGER
  return [...found.values()]
    .sort((a, b) => Number(a.isNeutral) - Number(b.isNeutral) || rank(a.word) - rank(b.word))
    .slice(0, limit)
    .map(({ word }) => word)
}

export interface MarkedWord {
  word: string
  pinyin: string
  display: string
  meaning: string
}

/**
 * The markable senses and the learner's answer about each; the words marked
 * "I use it", then those marked only "I understand it". One row per spelling
 * and reading, with the meanings marked. "Sounds familiar", "New to me" and
 * unanswered senses are not listed.
 */
export function markedWords(
  senses: readonly { target: SenseTarget; display: string; label: string }[],
  answer: (target: SenseTarget) => Familiarity | undefined,
): Record<'use' | 'understand', MarkedWord[]> {
  const rows = new Map<string, { row: MarkedWord; isUsed: boolean }>()
  for (const { target, display, label } of senses) {
    const said = answer(target)
    if (said !== 'use' && said !== 'understand') continue
    const key = `${target.word}|${target.pinyin}`
    const found = rows.get(key)
    if (found) {
      found.row.meaning += '; ' + label
      found.isUsed ||= said === 'use'
    } else rows.set(key, { row: { word: target.word, pinyin: target.pinyin, display, meaning: label }, isUsed: said === 'use' })
  }
  const all = [...rows.values()]
  return {
    use: all.filter(each => each.isUsed).map(each => each.row),
    understand: all.filter(each => !each.isUsed).map(each => each.row),
  }
}
