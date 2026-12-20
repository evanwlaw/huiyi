import { afterEach, expect, it } from 'vitest'
import { EXPOSURE_WINDOW_MS, recentExposure } from './model/exposure.ts'
import { replay } from './model/learner.ts'
import { isPrimed, startSession } from './model/session.ts'
import { DATA, readEvent, START } from './model/testing.ts'
import { clearPreviews, includePreviews, rememberCharacter, rememberPreviews } from './previewExposure.ts'

afterEach(clearPreviews)

it('a character page exposes each reading and sound clue without exposing linked words', () => {
  rememberCharacter(DATA.characters.get('和')!, START)
  const shown = includePreviews(recentExposure([], DATA, START), START)
  expect(shown.readings).toEqual(new Set(['和|he2', '和|he4', '和|hu2', '和|huo2', '和|huo4', '禾|he2']))
  expect(shown.words.size).toBe(0)
  expect(isPrimed({ type: 'read', first: true, word: '和' }, DATA, shown)).toBe(true)
})

it('a preview without a grade primes first attempts and holds scheduled checks until it expires', () => {
  const log = [readEvent('了', 'got', START - 20 * 86_400_000, true)]
  const state = replay(log)
  const exposure = (now: number) => includePreviews(recentExposure(log, DATA, now), now)
  const scheduled = (now: number) => startSession(state, DATA, now, undefined, exposure(now)).queue
    .some((item) => item.type === 'read' && item.word === '了' && !item.first)
  expect(scheduled(START)).toBe(true)
  rememberPreviews([DATA.words.get('太好了')!], false, START)
  expect(scheduled(START)).toBe(false)
  expect(isPrimed({ type: 'read', first: true, word: '太好了' }, DATA, exposure(START))).toBe(true)
  expect(scheduled(START + EXPOSURE_WINDOW_MS)).toBe(true)
})

it('only the expanded full word entry exposes the additional readings', () => {
  const entry = DATA.words.get('了')!
  const readings = () => includePreviews(recentExposure([], DATA, START), START).readings
  rememberPreviews([entry], false, START)
  expect(readings()).toEqual(new Set(['了|le5']))
  rememberPreviews([entry], true, START)
  expect(readings()).toContain('了|liao3')
  clearPreviews()
  expect(readings().size).toBe(0)
})
