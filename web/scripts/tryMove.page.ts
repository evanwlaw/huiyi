// The part of try-move.ts that runs inside the temporary browser: moves the
// progress in its local storage, adds an answer, moves it back, and says what
// it found at each step.

import { reconcile } from '../src/model/curriculum.ts'
import { stampEvents } from '../src/model/events.ts'
import { openStore } from '../src/model/eventStore.ts'
import { replay, type LearnerEvent } from '../src/model/learner.ts'
import { replayEvents } from '../src/model/merge.ts'
import { checkMigration } from '../src/model/migrationCheck.ts'
import { move, moveBack, originalLog } from '../src/model/moveProgress.ts'
import { parseLog, STORAGE_KEY } from '../src/model/storage.ts'
import { indexData } from '../src/model/types.ts'

export interface Trial {
  failed: string | null // why it stopped, if it did
  events: number // in the file
  moved: number
  originalKept: boolean // byte for byte, inside the marker
  changed: { card: string; before: string; after: string }[] // dates a wrong clock explains
  word: string // the answer added after the move
  back: number // answers in the old format after moving back
  oldAnswersSame: boolean
  sameDates: number // cards due at the same time after moving back as in the new storage
  otherDates: string[] // cards that are not
  safetyCopy: number // answers the new storage keeps for a day after moving back
}

const open = () => openStore(() => {})
const text = () => localStorage.getItem(STORAGE_KEY)

async function run(lessons: string, words: string, characters: string): Promise<Trial> {
  const data = indexData(JSON.parse(lessons), JSON.parse(words), JSON.parse(characters))
  const before = text()!
  const log = parseLog(before)
  const trial: Trial = { failed: null, events: log.length, moved: 0, originalKept: false, changed: [], word: '不是', back: 0, oldAnswersSame: false, sameDates: 0, otherDates: [], safetyCopy: 0 }

  const there = await move(localStorage, open, data)
  if (there.place !== 'new') {
    const problems = there.place === 'old' ? (there.report?.problems ?? []) : []
    return { ...trial, failed: [there.problem, ...problems].join('\n  ') }
  }
  const { events } = await there.store.load()
  trial.moved = events.length
  trial.originalKept = originalLog(text()) === before
  trial.changed = (await checkMigration(log, data)).changed

  const word = data.words.get(trial.word)!
  const isNew = !replayEvents(events, data).state.cards.has(`read|${word.simplified}|${word.pinyin}`)
  await there.store.save(stampEvents([{ kind: 'review', card: 'read', word: word.simplified, pinyin: word.pinyin, answer: 'got', first: isNew }], Date.now()), there.generation)
  const cards = replayEvents((await there.store.load()).events, data).state.cards
  there.store.close()

  const back = await moveBack(localStorage, open)
  if (back.place !== 'old' || back.problem !== null) return { ...trial, failed: `Moving back: ${back.problem}` }
  const returned: LearnerEvent[] = parseLog(text())
  const returnedCards = replay(reconcile(returned, data)).cards
  trial.back = returned.length
  trial.oldAnswersSame = JSON.stringify(returned.slice(0, log.length)) === JSON.stringify(log)
  for (const key of new Set([...cards.keys(), ...returnedCards.keys()])) {
    if (cards.get(key)?.due === returnedCards.get(key)?.due) trial.sameDates++
    else trial.otherDates.push(key)
  }
  const store = await open()
  trial.safetyCopy = (await store.load()).events.length
  store.close()
  return trial
}

Object.assign(window, { tryMove: run })
