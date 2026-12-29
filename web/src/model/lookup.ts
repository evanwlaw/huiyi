// Lookups for the word and character pages: where a word comes in the
// course, and which words use a character reading.

import { cardKey, type LearnerState } from './learner.ts'
import { isMastered } from './scheduler.ts'
import type { AppData, LessonWord } from './types.ts'

export type Role = 'anchor' | 'unlocked'

/** The data in; for each anchor or unlocked word, its lesson and role (银行: lesson 489, anchor). */
export function wordLessons(data: AppData): Map<string, { lesson: number; role: Role }> {
  const found = new Map<string, { lesson: number; role: Role }>()
  for (const lesson of data.lessons) {
    found.set(lesson.word, { lesson: lesson.number, role: 'anchor' })
    for (const word of lesson.unlocks) if (!found.has(word)) found.set(word, { lesson: lesson.number, role: 'unlocked' })
  }
  return found
}

// Neutral syllables can be assigned the most frequent full tone even
// when another tone is equally plausible. Keep that historical key for
// replay, but require support before teaching the association in a lookup.
export function linkedReading(word: LessonWord, index: number, data: AppData) {
  const characters = Array.from(word.simplified)
  const syllables = word.pinyin.toLowerCase().split(' ')
  const mapped = word.character_readings[index]
  if (!mapped || syllables.length !== characters.length) return
  const lexical = syllables[index]
  if (lexical === mapped) return mapped
  const base = mapped.slice(0, -1)
  if (lexical !== base + '5') return
  const character = characters[index]
  // Documented classifier reduction (一个, etc.) in data-design.md.
  if (character === '个' && mapped === 'ge4') return mapped
  const candidates = data.characters.get(character)?.readings.filter(r => r.pinyin.slice(0, -1) === base)
  if (candidates?.length === 1 && candidates[0].pinyin === mapped) return mapped
}

/**
 * A character and the data in; the words that use each of its readings,
 * most frequent first (行: xing2 → 进行, 行为…; hang2 → 银行, 行业…).
 */
export function wordsByReading(character: string, data: AppData): Map<string, LessonWord[]> {
  const groups = new Map<string, LessonWord[]>()
  for (const word of data.words.values()) {
    Array.from(word.simplified).forEach((each, index) => {
      if (each !== character) return
      const reading = linkedReading(word, index, data)
      if (!reading) return
      const list = groups.get(reading) ?? []
      if (!list.includes(word)) list.push(word)
      groups.set(reading, list)
    })
  }
  for (const list of groups.values()) list.sort((a, b) => (a.frequency_rank ?? Infinity) - (b.frequency_rank ?? Infinity))
  return groups
}

export type WordStatus = 'not yet' | 'learning' | 'mastered'

/** The learner's state and a word in; how far they are with reading it. */
export function wordStatus(state: LearnerState, word: LessonWord): WordStatus {
  const card = state.cards.get(cardKey('read', word.simplified, word.pinyin))
  if (!card) return 'not yet'
  return isMastered(card) ? 'mastered' : 'learning'
}
