import { afterEach, expect, it, vi } from 'vitest'
import { emptyState, replay } from './model/learner.ts'
import { nextScreen, pickChecks, startSweep } from './model/placement.ts'
import { DATA, lessonEvent, START } from './model/testing.ts'
import { answerCheck, gridAt, newDraft, optionsFor, placementResult, poolKey, restoreDraft, saveDraft } from './placementDraft.ts'
import { clearPreviews, includePreviews, rememberCheck, rememberPreviews } from './previewExposure.ts'
import { EXPOSURE_WINDOW_MS, isExposed, recentExposure } from './model/exposure.ts'

const state = emptyState()
const initial = startSweep(DATA, state, 1)
const taps = nextScreen(initial)!.lessons.slice(0, 4)
const selected = { ...newDraft(1), taps }
const { sweep } = gridAt(initial, selected)!
const word = (id: number) => DATA.words.get(DATA.lessonsByNumber.get(id)!.word)!
const correct = (id: number) => word(id).display
const wrong = (id: number) => optionsFor(DATA, 1, id).find(option => option !== correct(id))!

afterEach(() => {
  clearPreviews()
  vi.unstubAllGlobals()
})

it('rebuilds the band path, retaining later choices only on reachable screens', () => {
  const later = { ...selected, page: 2 }
  const id = gridAt(initial, later)!.screen.lessons[0]
  const draft = { ...later, taps: [...taps, id] }
  expect(gridAt(initial, draft)!.sweep.tapped).toContain(id)
  const edited = { ...draft, page: 1, taps: [taps[0], id] }
  const closed = gridAt(initial, edited)!.sweep
  expect(nextScreen(closed)).toBeNull()
  expect(closed.tapped).toEqual([taps[0]])
  expect(pickChecks(closed, 1)).toEqual([taps[0]])
})

it('preserves the 75% threshold without converting corrections or assisted responses into successes', () => {
  const [first, second] = taps
  let draft = answerCheck(selected, first, wrong(first), false)
  for (const id of taps.slice(1)) draft = answerCheck(draft, id, correct(id), false)
  const passed = placementResult(draft, sweep, DATA)
  expect(passed.placed).toEqual(taps.slice(1).sort((a, b) => a - b))
  draft = answerCheck(draft, first, correct(first), false)
  expect(placementResult(draft, sweep, DATA).placed).toEqual(passed.placed)
  draft = answerCheck(draft, second, wrong(second), false)
  expect(placementResult(draft, sweep, DATA).placed).toEqual([])
  const assisted = answerCheck(selected, first, correct(first), true)
  expect(placementResult(answerCheck(assisted, first, correct(first), false), sweep, DATA).placed).toEqual([])
})

it('restores only a valid draft for the same unfinished lesson pool', () => {
  let saved = ''
  vi.stubGlobal('sessionStorage', {
    getItem: () => saved,
    setItem: (_key: string, value: string) => { saved = value },
  })
  const key = poolKey(DATA, state)
  const draft = answerCheck(selected, taps[0], wrong(taps[0]), false)
  expect(saveDraft(key, draft)).toBe(true)
  expect(restoreDraft(key, DATA, state)).toEqual(draft)
  const advanced = replay([lessonEvent(1)])
  expect(restoreDraft(poolKey(DATA, advanced), DATA, advanced)).toBeNull()
  saveDraft(key, { ...draft, stage: 'result' })
  expect(restoreDraft(key, DATA, state)).toBeNull()
  saveDraft(key, answerCheck(draft, taps[0], 'invalid', false))
  expect(restoreDraft(key, DATA, state)).toBeNull()
  saved = '{'
  expect(restoreDraft(key, DATA, state)).toBeNull()
  vi.stubGlobal('sessionStorage', { setItem: () => { throw new Error('quota') } })
  expect(saveDraft(key, draft)).toBe(false)
})

it('holds a shown check in practice and a new diagnostic while allowing its own first response', () => {
  const target = word(taps[0])
  const exposed = (time: number, seed?: number) => isExposed(target, includePreviews(recentExposure([], DATA, time), time, seed))
  rememberCheck(DATA, target, 1, START)
  expect(exposed(START)).toBe(true)
  expect(exposed(START, 1)).toBe(false)
  expect(exposed(START, 2)).toBe(true)
  expect(exposed(START + EXPOSURE_WINDOW_MS)).toBe(false)
  rememberPreviews(DATA, [target], false, START)
  expect(exposed(START, 1)).toBe(true)
})
