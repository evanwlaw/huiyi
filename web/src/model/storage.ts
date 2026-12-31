// The review log in the browser's local storage. The log is the only source
// of truth: the learner's state is rebuilt from it (learner.ts, replay).

import type { LearnerEvent } from './learner.ts'

export const STORAGE_KEY = 'huiyi.events.v1'

const SYLLABLE = '[a-zA-ZüÜ]+[1-5]'
/** A word's reading: syllables with tone numbers ("bu4 shi4"; names keep capitals: "Zhong1 guo2"). */
const WORD_PINYIN = new RegExp(`^${SYLLABLE}( ${SYLLABLE})*$`)
/** A character reading key: "行|hang2", "女|nü3". */
const READING_KEY = /^[^|\s]+\|[a-zü]+[1-5]$/

export const isWord = (value: unknown) => typeof value === 'string' && value.length > 0 && !value.includes('|')
export const isWordPinyin = (value: unknown) => typeof value === 'string' && WORD_PINYIN.test(value)

export const isReadings = (value: unknown): value is string[] => Array.isArray(value) && value.every((reading) => typeof reading === 'string' && READING_KEY.test(reading))

/**
 * Anything in; true if it is a logged event that replay can apply: the right
 * shape, and words, readings and lesson numbers that could exist. A damaged
 * value is caught here, before replay, where it would otherwise crash.
 */
export function isEvent(value: unknown): value is LearnerEvent {
  if (typeof value !== 'object' || value === null) return false
  const event = value as Record<string, unknown>
  if (typeof event.at !== 'string' || Number.isNaN(Date.parse(event.at))) return false
  if (!isWord(event.word) || !isWordPinyin(event.pinyin)) return false
  if (event.kind === 'lesson') {
    return (
      Number.isInteger(event.lesson) &&
      (event.lesson as number) >= 1 &&
      isReadings(event.readings) &&
      ['read_correct', 'read_wrong', 'not_yet', 'placed'].includes(event.recognition as string) &&
      (event.primed === undefined || typeof event.primed === 'boolean') &&
      (event.check_in_days === undefined ||
        (typeof event.check_in_days === 'number' && Number.isSafeInteger(event.check_in_days) && event.check_in_days >= 0))
    )
  }
  if (event.kind === 'vocab') {
    return ['known', 'new'].includes(event.answer as string)
  }
  if (event.kind === 'review') {
    return (
      ['read', 'meaning', 'choose'].includes(event.card as string) &&
      ['missed', 'close', 'got'].includes(event.answer as string) &&
      typeof event.first === 'boolean' &&
      (event.primed === undefined || typeof event.primed === 'boolean') &&
      (event.chose === undefined || typeof event.chose === 'string') &&
      (event.context === undefined || isWord(event.context))
    )
  }
  return false
}

/** Stored text in (null if none); the events out. Raises an Error on anything malformed, so a damaged log is never silently replaced. */
export function parseLog(text: string | null): LearnerEvent[] {
  if (text === null) return []
  const parsed: unknown = JSON.parse(text)
  if (!Array.isArray(parsed) || !parsed.every(isEvent)) throw new Error('The saved progress is not in the expected format.')
  return parsed
}

export function loadEvents(storage: Storage = localStorage): LearnerEvent[] {
  return parseLog(storage.getItem(STORAGE_KEY))
}

export function saveEvents(events: LearnerEvent[], storage: Storage = localStorage): void {
  storage.setItem(STORAGE_KEY, JSON.stringify(events))
}

/**
 * New events and the storage in; the stored log with the events appended,
 * as saved. The log is read again first, so two tabs open at once each add
 * their answers instead of overwriting the other's (the log only grows).
 * Raises an Error if the log cannot be read or saved (storage full or
 * blocked), so the app can say so rather than lose answers silently.
 */
export function appendEvents(events: LearnerEvent[], storage: Storage = localStorage, log = loadEvents(storage)): LearnerEvent[] {
  const combined = [...log, ...events]
  try {
    saveEvents(combined, storage)
  } catch (error) {
    throw new Error(`Your last answer could not be saved (${(error as Error).name || 'storage error'}).`)
  }
  return combined
}
