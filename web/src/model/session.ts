// Today's session: due reviews first, then words unlocked earlier but not
// yet tried, then new lessons, each followed by the words it unlocks.

import { canAsk, hasChoice } from './choices.ts'
import { addWords, isExposed, NO_EXPOSURE, type Exposure } from './exposure.ts'
import { cardKey, localDay, wordKey, type LearnerState } from './learner.ts'
import { isMastered, type CardState, type Grade } from './scheduler.ts'
import { isSkipped, toTeach } from './skips.ts'
import { readingKey, wordReadingKeys, type AppData, type Lesson, type LessonWord } from './types.ts'

export interface Settings {
  newLessonsPerDay: number
  newWordsPerDay: number // unlocked words tried for the first time
  backlogSoft: number // due reviews at which new lessons start to shrink
  backlogHard: number // due reviews at which new lessons stop
  reviewsPerSession: number // due reviews one session shows at most; the rest wait for the next
}

/** Starting values to tune, not measured optima (docs/roadmap.md, "Evaluation targets"). */
export const DEFAULT_SETTINGS: Settings = {
  newLessonsPerDay: 10,
  newWordsPerDay: 10,
  backlogSoft: 30,
  backlogHard: 100,
  reviewsPerSession: 120,
}

/** How many words to show the learner at most for relearning, before moving it later. */
const RELEARN_GAP = 3

export type SessionMode = 'guided' | 'review' | 'heard' // heard: reading the words the learner knows by ear
export type ActivityKind = 'learning' | 'review'

type CardItem =
  | { type: 'lesson'; lesson: number }
  | { type: 'introduction'; lesson: number; readings: string[] } // the lesson's word is skipped: teaches only these readings
  | { type: 'read'; word: string; first: boolean; primed?: boolean } // primed: its pronunciation was shown earlier in the sitting
  | { type: 'meaning'; word: string }
  | { type: 'choose'; character: string; pinyin: string }

export type Item = CardItem & { reinforcement?: true }

export function activityOf(item: Item): ActivityKind {
  return item.type === 'lesson' || item.type === 'introduction' || item.reinforcement || (item.type === 'read' && item.first) ? 'learning' : 'review'
}

export interface Session {
  mode: SessionMode
  queue: Item[]
  skipped?: LearnerState['skipped'] // restores take effect on the next plan
  wordsLeft: number // unlocked words this session may still add
  held?: number // due checks whose answers were shown in this sitting
  heldAnswers?: boolean // includes a character or meaning check
}

/**
 * Cards answered so far in a session and the session in; its progress. The
 * queue holds every card still to come, including retries and unlocked words
 * added after the session started, so the total grows when one is added and
 * `done` never goes back.
 */
export function sessionProgress(answered: number, session: Session): { done: number; total: number } {
  return { done: answered, total: answered + session.queue.length }
}

/**
 * Due reviews, a daily allowance and the settings in; how much of the
 * allowance today may use: all of it up to backlogSoft due reviews, none
 * from backlogHard, and proportionally less in between (10 a day: 30 due
 * -> 10, 65 -> 5, 100 -> 0).
 */
export function allowance(dueReviews: number, perDay: number, settings: Settings = DEFAULT_SETTINGS): number {
  if (dueReviews <= settings.backlogSoft) return perDay
  if (dueReviews >= settings.backlogHard) return 0
  const share = (settings.backlogHard - dueReviews) / (settings.backlogHard - settings.backlogSoft)
  return Math.floor(perDay * share)
}

/** Due reviews and the settings in; how many new lessons today may have. */
export function newLessonLimit(dueReviews: number, settings: Settings = DEFAULT_SETTINGS): number {
  return allowance(dueReviews, settings.newLessonsPerDay, settings)
}

/**
 * A card key and its state in; whether it still comes up for review. Read
 * cards always do. Choose and meaning cards retire once mastered: the
 * character and the word's meaning keep being met on read cards, so
 * reviewing them separately on the full ladder would mostly add load.
 */
export function isActive(key: string, card: CardState): boolean {
  return key.startsWith('read|') || !isMastered(card)
}

/**
 * A card key and the data in; whether the card belongs to the current
 * curriculum. A card kept from an earlier curriculum may name a reading it
 * no longer teaches (结果 jie1 guo3, now jie2 guo3): it stays in the log and
 * the state but is never asked or counted.
 */
export function isCurrentCard(key: string, data: AppData): boolean {
  const [kind, word, pinyin] = key.split('|')
  if (kind === 'choose') return data.taughtReadings.has(readingKey(word, pinyin))
  return data.words.get(word)?.pinyin === pinyin
}

/** The state, a lesson in; whether it is done: recorded as done, or every reading it teaches already introduced (as after a curriculum revision). */
export function isLessonDone(state: LearnerState, lesson: Lesson): boolean {
  return state.lessons.has(lesson.number) || lesson.new.every((reading) => state.introduced.has(readingKey(reading.character, reading.pinyin)))
}

/**
 * Among current cards, count only reviews the session can actually ask: no
 * card of a skipped word, and no choice card whose reading only skipped words
 * use. They keep their dates.
 */
function isScheduled(state: LearnerState, data: AppData, key: string, card: CardState, canChoose: boolean): boolean {
  if (!isActive(key, card)) return false
  const target = key.slice(key.indexOf('|') + 1)
  return key.startsWith('choose|') ? canChoose && hasChoice(state, data, target) : !state.skipped.has(target)
}

/** The state, the data and a time in; due cards out, most overdue first. */
export function dueItems(state: LearnerState, data: AppData, now: number): Item[] {
  const due: Array<[number, Item]> = []
  const askable = canAsk(state)
  for (const [key, card] of state.cards) {
    if (card.due > now || !isScheduled(state, data, key, card, askable) || !isCurrentCard(key, data)) continue
    const [kind, word, pinyin] = key.split('|')
    if (kind === 'choose') {
      due.push([card.due, { type: 'choose', character: word, pinyin }])
      continue
    }
    due.push([card.due, kind === 'meaning' ? { type: 'meaning', word } : { type: 'read', word, first: false }])
  }
  return due.sort((a, b) => a[0] - b[0]).map(([, item]) => item)
}

const ASSESSMENT_ORDER: Record<Item['type'], number> = { read: 0, meaning: 1, choose: 2, lesson: 3, introduction: 3 }

/** A reading item: single characters (0) before longer words (1), which show the characters' readings. */
const readRank = (item: Item) => (item.type === 'read' && Array.from(item.word).length > 1 ? 1 : 0)

/**
 * Reviews in; the same reviews with every reading card first, then meaning
 * cards, then choice cards, keeping the order within each kind except that
 * single characters are read before longer words. Meaning and choice cards
 * show a word's pinyin, and 一点 yìdiǎn shows how 点 is read, so a reading
 * card after them in the same session would test short-term memory, not
 * recall.
 */
export function inAssessmentOrder(items: Item[]): Item[] {
  return items
    .map((item, index) => ({ item, index }))
    .sort((a, b) => ASSESSMENT_ORDER[a.item.type] - ASSESSMENT_ORDER[b.item.type] || readRank(a.item) - readRank(b.item) || a.index - b.index)
    .map(({ item }) => item)
}

/**
 * The state, the data and a session item in; whether it repeats an answer
 * just seen on purpose: a retry later in the session, or a card of any kind
 * still being relearned (missed, or a lesson's "Not yet"), as after leaving
 * the session before the retry. Such an item is never held back or counted
 * as assisted for having been shown: its low step already says so.
 */
export function repeatsAnswer(state: LearnerState, data: AppData, item: Item): boolean {
  if (item.reinforcement) return true
  if (item.type === 'lesson' || item.type === 'introduction') return false
  const [target, pinyin] = item.type === 'choose' ? [item.character, item.pinyin] : [item.word, data.words.get(item.word)?.pinyin ?? '']
  return (state.cards.get(cardKey(item.type, target, pinyin))?.step ?? 0) < 0
}

/** A direct preview can supply the answer to a choice or meaning review.
 * A pronunciation by itself supplies no evidence about a word's meaning. */
export function previewedAnswer(item: Item, data: AppData, exposure: Exposure): boolean {
  if (item.type === 'choose') return exposure.choices?.has(readingKey(item.character, item.pinyin)) ?? false
  if (item.type !== 'meaning') return false
  const word = data.words.get(item.word)
  return !!word && [word.pinyin, ...(word.former_readings ?? [])].some((pinyin) => exposure.meanings?.has(wordKey(item.word, pinyin)))
}

/**
 * The state, reviews in assessment order, the data and the pronunciations
 * already shown in this sitting in; the reviews to ask and the number held
 * back. A reading check is held back when its pronunciation was shown in the
 * sitting, or would be by an earlier reading card of the session; a choice or
 * meaning check, when its answer was. It stays due. A card that repeats an
 * answer on purpose is never held back (repeatsAnswer).
 */
export function withoutRevealed(state: LearnerState, reviews: Item[], data: AppData, exposure: Exposure): { reviews: Item[]; held: number } {
  const shown: Exposure = { words: new Set(exposure.words), readings: new Set(exposure.readings) }
  const kept: Item[] = []
  for (const item of reviews) {
    const repeats = repeatsAnswer(state, data, item)
    if (!repeats && previewedAnswer(item, data, exposure)) continue
    if (item.type !== 'read' || item.first) {
      kept.push(item)
      continue
    }
    const word = data.words.get(item.word)
    if (!word) continue
    if (!repeats && isExposed(word, shown)) continue
    kept.push(item)
    addWords(shown, data, [word])
  }
  return { reviews: kept, held: reviews.length - kept.length }
}

/**
 * A session item, the data and the pronunciations shown in the sitting in;
 * whether a first attempt is primed: its pronunciation was shown, by the
 * same rule as for reading checks (exposure.ts, isExposed): the word itself
 * (the lesson's examples, or any card earlier in the sitting), or for a
 * single character its reading inside a shown word (们 after the lesson
 * showed 我们 wǒmen). A right answer is then not evidence that the learner
 * can read it unaided.
 */
export function isPrimed(item: Item, data: AppData, exposure: Exposure): boolean {
  if (item.type !== 'read' || !item.first) return false
  const word = data.words.get(item.word)
  return item.primed === true || (word !== undefined && isExposed(word, exposure))
}

/**
 * As isPrimed, for any reading card at the moment its answer is shown: also
 * true for a scheduled check whose pronunciation the learner has looked up
 * since the session was planned. Relearning is exempt, as in withoutRevealed.
 */
export function isPrimedAttempt(state: LearnerState, item: Item, data: AppData, exposure: Exposure): boolean {
  if (item.type !== 'read' || item.first) return isPrimed(item, data, exposure)
  if (repeatsAnswer(state, data, item)) return false
  const word = data.words.get(item.word)
  return word !== undefined && isExposed(word, exposure)
}

/**
 * The state, the data and a session item in; whether the reading card should
 * also ask "New word to me": the learner has not yet said whether they know
 * the word. Lessons and first attempts ask it; so does the first check of a
 * placed word, since placement says nothing about vocabulary.
 */
export function asksVocabulary(state: LearnerState, data: AppData, item: Item): boolean {
  if (item.type !== 'read') return false
  const word = data.words.get(item.word)
  return word !== undefined && !state.vocabulary.has(wordKey(word.simplified, word.pinyin))
}

/**
 * The state and data in; words the learner can now try for the first time,
 * most frequent first: every character reading the word uses has been
 * introduced, the word has no read card yet and it is not skipped. Readings are specific:
 * 不了 needs 了 le5, 了解 needs 了 liao3.
 */
export function unlockedWords(state: LearnerState, data: AppData): string[] {
  const words = [...data.words.values()].filter(
    (word) =>
      !state.cards.has(cardKey('read', word.simplified, word.pinyin)) &&
      !isSkipped(state, word) &&
      wordReadingKeys(word).every((key) => state.introduced.has(key)),
  )
  return words.sort((a, b) => (a.frequency_rank ?? Infinity) - (b.frequency_rank ?? Infinity)).map((word) => word.simplified)
}

/** A word the learner said they use or understand, with the reading they said it about. */
export interface HeardWord {
  word: string
  pinyin: string
}

/** A session of words known by ear is short: the rest wait for the next one. */
export const HEARD_PER_SESSION = 10

/**
 * The state, the data, a time, the pronunciations shown in the sitting and
 * the words the learner marked in; the session of those words to read out,
 * and how many wait because their pinyin was just shown. A marked word is
 * asked when its reading card is due (most overdue first) or it has none yet
 * (most frequent first, as an ordinary first read, whether or not its
 * characters have been taught). Nothing is asked before its date. Only the
 * course's own reading has a card, and skipped words stay out.
 */
export function heardSession(state: LearnerState, data: AppData, now: number, exposure: Exposure, marked: readonly HeardWord[]): Session {
  const due: Array<[number, Item]> = []
  const fresh: LessonWord[] = []
  let held = 0
  for (const each of marked) {
    const word = data.words.get(each.word)
    if (!word || word.pinyin !== each.pinyin || isSkipped(state, word)) continue
    const card = state.cards.get(cardKey('read', word.simplified, word.pinyin))
    if (card && card.due > now) continue
    // Relearning is meant to repeat an answer just seen (repeatsAnswer).
    if (!(card && card.step < 0) && isExposed(word, exposure)) held++
    else if (card) due.push([card.due, { type: 'read', word: word.simplified, first: false }])
    else fresh.push(word)
  }
  const rank = (word: LessonWord) => word.frequency_rank ?? Number.MAX_SAFE_INTEGER
  const queue: Item[] = [
    ...due.sort((a, b) => a[0] - b[0]).map(([, item]) => item),
    ...fresh.sort((a, b) => rank(a) - rank(b)).map((word): Item => ({ type: 'read', word: word.simplified, first: true })),
  ]
  // Shorter words before longer ones, which would show them (点 before 一点, 朋友 before 女朋友).
  const length = (item: Item) => (item.type === 'read' ? Array.from(item.word).length : 0)
  return { mode: 'heard', queue: queue.slice(0, HEARD_PER_SESSION).sort((a, b) => length(a) - length(b)), wordsLeft: 0, held }
}

/** A queue of words known by ear; without first reads whose pinyin has been shown since it was planned. */
export function withoutShownFirstReads(queue: Item[], data: AppData, exposure: Exposure): Item[] {
  return queue.filter((item) => item.type !== 'read' || !item.first || !isPrimed(item, data, exposure))
}

/**
 * The state, data, time, settings and the pronunciations shown in the
 * current sitting (exposure.ts, recentExposure) in; today's session out. A
 * backlog after days away is split: one session shows the most overdue
 * reviewsPerSession cards, and starting again gives the next ones. Reading
 * checks whose pronunciation the sitting has shown wait for a later one
 * (withoutRevealed), so a session started right after another does not ask
 * to read 看 just after a choice card showed kàn. Cards being relearned are
 * asked anyway: repeating an answer just seen is the point of relearning.
 */
export function startSession(
  state: LearnerState,
  data: AppData,
  now: number,
  settings: Settings = DEFAULT_SETTINGS,
  exposure: Exposure = NO_EXPOSURE,
  mode: SessionMode = 'guided',
  marked: readonly HeardWord[] = [],
): Session {
  if (mode === 'heard') return heardSession(state, data, now, exposure, marked)
  const due = dueItems(state, data, now)
  const unassisted = due.filter(item => repeatsAnswer(state, data, item) || !previewedAnswer(item, data, exposure))
  const fresh = unassisted.filter(
    (item) => item.type !== 'read' || repeatsAnswer(state, data, item) || !isExposed(data.words.get(item.word)!, exposure),
  )
  const ordered = withoutRevealed(state, inAssessmentOrder(fresh.slice(0, settings.reviewsPerSession)), data, exposure)
  const reviews = ordered.reviews
  const held = due.length - fresh.length + ordered.held
  const waiting = unassisted.length < due.length ? { held, heldAnswers: true } : { held }
  if (mode === 'review') return { mode, queue: reviews, wordsLeft: 0, ...waiting }
  const today = localDay(now)
  const lessonsLeft = Math.max(0, newLessonLimit(due.length, settings) - (state.lessonsByDay.get(today) ?? 0))
  const wordsLeft = Math.max(0, allowance(due.length, settings.newWordsPerDay, settings) - (state.newWordsByDay.get(today) ?? 0))
  const pending = wordsLeft ? unlockedWords(state, data).slice(0, wordsLeft) : []
  const lessons: Item[] = []
  for (const lesson of data.lessons) {
    if (lessons.length >= lessonsLeft) break
    if (isLessonDone(state, lesson)) continue
    const teach = toTeach(state, data, lesson)
    if (teach === 'lesson') lessons.push({ type: 'lesson', lesson: lesson.number })
    else if (teach.length > 0) lessons.push({ type: 'introduction', lesson: lesson.number, readings: teach })
  }
  return {
    mode,
    queue: [
      ...reviews,
      ...pending.map((word): Item => ({ type: 'read', word, first: true, primed: isPrimed({ type: 'read', word, first: true }, data, exposure) })),
      ...lessons,
    ],
    wordsLeft: wordsLeft - pending.length,
    ...waiting,
  }
}

export function sameItem(a: Item, b: Item): boolean {
  if (a.type !== b.type) return false
  if ('lesson' in a && 'lesson' in b) return a.lesson === b.lesson
  if (a.type === 'choose' && b.type === 'choose') return a.character === b.character && a.pinyin === b.pinyin
  return 'word' in a && 'word' in b && a.word === b.word
}

function insertAt(queue: Item[], index: number, items: Item[]): Item[] {
  const at = Math.min(index, queue.length)
  return [...queue.slice(0, at), ...items, ...queue.slice(at)]
}

/**
 * The session, the state after the answer's events, the data, the item just
 * answered, its result and the pronunciations shown in the sitting so far
 * (that answer included) in; the session with that item removed, the words
 * a lesson unlocked placed right after it (primed if the sitting showed
 * them), and anything still being learned shown again a few cards later.
 */
export function afterAnswer(
  session: Session,
  state: LearnerState,
  data: AppData,
  item: Item,
  result: Grade | 'lesson',
  exposure: Exposure = NO_EXPOSURE,
): Session {
  let queue = session.queue.filter((queued, index) => index > 0 || !sameItem(queued, item))
  // A review-only pass consumes the eligible scheduled checks. The grade
  // still updates the ladder, including immediate eligibility after a miss.
  if (session.mode === 'review') return { ...session, queue }
  let wordsLeft = session.wordsLeft
  if (item.type === 'lesson' || item.type === 'introduction') {
    const lesson = data.lessonsByNumber.get(item.lesson)
    const queued = new Set(queue.flatMap((queuedItem) => (queuedItem.type === 'read' ? [queuedItem.word] : [])))
    const unlocked = wordsLeft
      ? unlockedWords(state, data).filter((word) => !queued.has(word)).slice(0, wordsLeft)
      : []
    wordsLeft -= unlocked.length
    // Words listed under "You say 不 in" were just shown with their pinyin.
    const shown = new Set(lesson?.say_it_in.flatMap((group) => group.words) ?? [])
    queue = insertAt(
      queue,
      0,
      unlocked.map((word): Item => ({ type: 'read', word, first: true, primed: shown.has(word) || isPrimed({ type: 'read', word, first: true }, data, exposure) })),
    )
    const anchor = item.type === 'lesson' && lesson && state.cards.get(cardKey('read', lesson.word, lesson.pinyin))
    if (lesson && anchor && anchor.step < 0) {
      queue = insertAt(queue, unlocked.length + RELEARN_GAP, [{ type: 'read', word: lesson.word, first: false, reinforcement: true }])
    }
  } else if (result === 'missed' && (item.type !== 'choose' || hasChoice(state, data, readingKey(item.character, item.pinyin)))) {
    const retry = item.type === 'read' ? { ...item, first: false } : item
    queue = insertAt(queue, RELEARN_GAP, [{ ...retry, reinforcement: true }])
  }
  return { ...session, queue, wordsLeft }
}

/**
 * An open session, the state after words were skipped and the data in; the
 * session without them, so it can go on: their cards are left out, and a
 * lesson for one becomes reading-only if other words need its readings.
 */
export function withoutSkipped(session: Session, state: LearnerState, data: AppData): Session {
  const queue = session.queue.flatMap((item, index): Item[] => {
    // The question already shown keeps its context and answer until graded.
    if (item.type === 'choose') return index === 0 || hasChoice(state, data, readingKey(item.character, item.pinyin)) ? [item] : []
    if (item.type === 'read' || item.type === 'meaning') {
      const word = data.words.get(item.word)
      return word && isSkipped(state, word) ? [] : [item]
    }
    const teach = toTeach(state, data, data.lessonsByNumber.get(item.lesson)!)
    if (teach === 'lesson') return [{ type: 'lesson', lesson: item.lesson }] // or restored since
    return teach.length > 0 ? [{ type: 'introduction', lesson: item.lesson, readings: teach }] : []
  })
  return { ...session, queue }
}

export interface Progress {
  readingsIntroduced: number
  readingsRecognized: number // choose cards mastered
  wordsIntroduced: number
  wordsMastered: number
  newVocabulary: number
  dueNow: number
  nextDueAt: number | null // earliest future review, in epoch milliseconds
  lessonsDone: number
  lessonsTotal: number
}

/** Historical introductions survive revisions. Cards and vocabulary must still match the taught reading. */
export function progressLists(state: LearnerState, data: AppData, cards = currentCards(state, data)) {
  const reads = cards.filter(([key]) => key.startsWith('read|'))
  return {
    readingsIntroduced: [...state.introduced.keys()],
    readingsRecognized: cards.filter(([key, card]) => key.startsWith('choose|') && isMastered(card)).map(([key]) => key.slice('choose|'.length)),
    wordsIntroduced: reads.map(([key]) => key.split('|')[1]),
    wordsMastered: reads.filter(([, card]) => isMastered(card)).map(([key]) => key.split('|')[1]),
    newVocabulary: [...state.vocabulary].filter(([key, answer]) => answer === 'new' && isCurrentCard(`meaning|${key}`, data)).map(([key]) => key.split('|')[0]),
    lessonsDone: data.lessons.filter(lesson => isLessonDone(state, lesson)),
  }
}

function currentCards(state: LearnerState, data: AppData) {
  return [...state.cards].filter(([key]) => isCurrentCard(key, data))
}

/** The state, data and time in; progress figures for the home screen out. */
export function progress(state: LearnerState, data: AppData, now: number): Progress {
  const cards = currentCards(state, data)
  const lists = progressLists(state, data, cards)
  const canChoose = canAsk(state)
  let dueNow = 0
  let nextDueAt: number | null = null
  for (const [key, card] of cards) {
    if (!isScheduled(state, data, key, card, canChoose)) continue
    if (card.due <= now) dueNow++
    else if (nextDueAt === null || card.due < nextDueAt) nextDueAt = card.due
  }
  return {
    readingsIntroduced: lists.readingsIntroduced.length,
    readingsRecognized: lists.readingsRecognized.length,
    wordsIntroduced: lists.wordsIntroduced.length,
    wordsMastered: lists.wordsMastered.length,
    newVocabulary: lists.newVocabulary.length,
    lessonsDone: lists.lessonsDone.length,
    dueNow,
    nextDueAt,
    // Without lessons that have nothing left to teach because their word is skipped.
    lessonsTotal: state.skipped.size === 0 ? data.lessons.length : data.lessons.filter((lesson) => isLessonDone(state, lesson) || toTeach(state, data, lesson).length > 0).length,
  }
}
