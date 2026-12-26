// A tab-local work in progress. Rebuild grids and checks from the seed, never
// deserialize lesson events, trusted bands or a list of lessons to place.
import { hash } from './model/choices.ts'
import type { LearnerState } from './model/learner.ts'
import { MAX_SCREENS, nextScreen, pickChecks, pinyinOptions, placedLessons, recordScreen, startSweep, type Sweep } from './model/placement.ts'
import type { AppData } from './model/types.ts'

const KEY = 'huiyi.placement.v1'

interface Answer {
  first: string
  selected: string
  assisted: boolean
}

export interface Draft {
  seed: number
  stage: 'intro' | 'sweep' | 'choose' | 'check' | 'result'
  page: number // zero-based last grid in the current path
  cursor: number
  taps: number[]
  answers: Record<number, Answer>
}

export function newDraft(seed: number): Draft {
  return { seed, stage: 'intro', page: 0, cursor: 0, taps: [], answers: {} }
}

// Only a changed pool or changed readings invalidate a draft. Ordinary
// review grades don't affect placement.
export function poolKey(data: AppData, state: LearnerState) {
  return hash(JSON.stringify([startSweep(data, state, 0).remaining,
    data.lessons.map(({ word, pinyin }) => [word, pinyin, data.words.get(word)?.display])]))
}

export function gridAt(initial: Sweep, draft: Draft) {
  let sweep = initial
  for (let page = 0; page < draft.page; page++) {
    const screen = nextScreen(sweep)
    if (!screen) return null
    sweep = recordScreen(sweep, screen, draft.taps)
  }
  const screen = nextScreen(sweep)
  return screen && { screen, sweep: recordScreen(sweep, screen, draft.taps) }
}

// Seed by lesson so an edited selection can move a question without
// changing its options or the meaning of a saved choice.
export function optionsFor(data: AppData, seed: number, lesson: number) {
  return pinyinOptions(data.lessonsByNumber.get(lesson)!, data, seed + lesson)
}

export function answerCheck(draft: Draft, lesson: number, selected: string, assisted: boolean): Draft {
  const previous = draft.answers[lesson]
  const answer = previous ? { ...previous, selected } : { first: selected, selected, assisted }
  return { ...draft, answers: { ...draft.answers, [lesson]: answer } }
}

export function placementResult(draft: Draft, sweep: Sweep, data: AppData) {
  const results = new Map<number, boolean>()
  const trust = new Map<number, boolean>()
  for (const [id, answer] of Object.entries(draft.answers)) {
    const lesson = Number(id)
    const correct = data.words.get(data.lessonsByNumber.get(lesson)!.word)!.display
    const right = !answer.assisted && answer.first === correct && answer.selected === correct
    // Removing a miss must not buy trust for the other taps. A removed
    // success cannot support the revised selection. Retain prior checks on
    // still-selected words even if they rotate out of the sample.
    if (!right || sweep.tapped.includes(lesson)) trust.set(lesson, right)
    if (sweep.tapped.includes(lesson)) results.set(lesson, right)
  }
  return { results, placed: placedLessons(sweep, trust), revised: trust.size !== results.size ||
    Object.values(draft.answers).some(answer => answer.assisted || answer.first !== answer.selected) }
}

export function clearDraft() {
  try {
    sessionStorage.removeItem(KEY)
  } catch {
    // Storage may be blocked. No learner events depend on a draft.
  }
}

export function saveDraft(pool: number, draft: Draft) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ pool, draft }))
    return true
  } catch {
    clearDraft() // Do not restore an older version after a failed write.
    return false
  }
}

export function restoreDraft(pool: number, data: AppData, state: LearnerState): Draft | null {
  try {
    const saved = JSON.parse(sessionStorage.getItem(KEY) ?? 'null')
    if (saved?.pool !== pool) return null
    const d: Draft = saved.draft
    if (!Number.isSafeInteger(d.seed) || !Number.isInteger(d.page) || d.page < 0 || d.page >= MAX_SCREENS ||
        !Number.isInteger(d.cursor) || d.cursor < 0 || !['intro', 'sweep', 'choose', 'check', 'result'].includes(d.stage) ||
        !Array.isArray(d.taps) || new Set(d.taps).size !== d.taps.length ||
        !d.taps.every(id => data.lessonsByNumber.has(id)) || typeof d.answers !== 'object' || Array.isArray(d.answers)) return null
    for (const [id, answer] of Object.entries(d.answers)) {
      if (String(Number(id)) !== id || !data.lessonsByNumber.has(Number(id))) return null
      const options = optionsFor(data, d.seed, Number(id))
      if (!options.includes(answer.first) || !options.includes(answer.selected) || typeof answer.assisted !== 'boolean') return null
    }
    const grid = gridAt(startSweep(data, state, d.seed), d)
    if (!grid) return null
    const checks = pickChecks(grid.sweep, d.seed)
    if (d.stage === 'check' && (!checks[d.cursor] || checks.slice(0, d.cursor).some(id => !d.answers[id]))) return null
    if (d.stage === 'result' && checks.some(id => !d.answers[id])) return null
    return d
  } catch {
    return null
  }
}
