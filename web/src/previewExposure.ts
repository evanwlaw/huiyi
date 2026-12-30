// Example words and dictionary visits can precede a grade, or have none.
// Keep that short-lived context in this tab, separate from the learner log.
import { addWords, EXPOSURE_WINDOW_MS, type Exposure } from './model/exposure.ts'
import { wordKey } from './model/learner.ts'
import { readingKey, type AppData, type LessonCharacter, type LessonWord } from './model/types.ts'

// Each cue is one item with its own time, named by the learner history it
// belongs to, so tabs add cues without rewriting each other's. Cues are never
// part of the downloadable history.
//
// A cue is kept in three places: local storage (every tab, survives a reload),
// session storage (this tab, survives a reload) and this page's memory. Any of
// them may fail, so each is written and read on its own and the newest time
// found counts. A cue another tab makes also arrives in its `storage` event,
// even while this page cannot read local storage.
//
// A failed read is not an empty store: a cue may exist that cannot be seen.
// `evidenceGap` reports that for up to 30 minutes, and cards then treat an
// attempt as assisted. Nothing is held back, so study goes on.
const SHARED = 'huiyi.cue.'
const TAB = 'huiyi.tabcue.'
const GAP = 'huiyi.tabgap' // when this tab's reads began to fail
const FROM = 'from:' // not an answer: names the history that this one continues

/** Cues by the name they are stored under: "<history>/<cue>". */
const memory = new Map<string, number>()
/** Cues made before the history is known. */
const unplaced = new Map<string, number>()
let history: string | null = null
let gapSince: number | null = null

const local = () => localStorage
const session = () => sessionStorage
const STORES = [[local, SHARED], [session, TAB]] as const

/** Runs a use of storage that the browser may refuse at any time; `refused` instead if it does. */
function attempt<T, R>(use: () => T, refused: R): T | R {
  try {
    return use()
  } catch {
    return refused
  }
}

const itemName = (key: string, cue: string) => encodeURIComponent(key) + '/' + cue
const historyOf = (name: string) => name.slice(0, name.indexOf('/'))
const cueOf = (name: string) => name.slice(name.indexOf('/') + 1)
const isFresh = (time: number, now: number) => now - time < EXPOSURE_WINDOW_MS

/** The names in one store, or null if it cannot be listed. */
const namesIn = (store: () => Storage, prefix: string) => attempt(() => {
  const area = store()
  const names: string[] = []
  for (let index = 0; index < area.length; index++) {
    const name = area.key(index)
    if (name?.startsWith(prefix)) names.push(name.slice(prefix.length))
  }
  return names
}, null)

/** A history and all known names in; that history and those it continues (`continuePreviews`) out, as they appear in names. */
function lineOf(key: string, names: Iterable<string>): Set<string> {
  const links = [...names].filter((name) => cueOf(name).startsWith(FROM))
  const line = new Set([encodeURIComponent(key)])
  for (const each of line) { // also visits those added on the way
    for (const name of links) if (historyOf(name) === each) line.add(encodeURIComponent(cueOf(name).slice(FROM.length)))
  }
  return line
}

/**
 * Whether a cue's time replaces the one already known. The newest counts,
 * but a time still to come, left from before the clock was set back, never
 * hides one that has passed.
 */
const replaces = (time: number, known: number, now: number) =>
  time <= now === known <= now ? time > known : time <= now

function keepNewest(cues: Map<string, number>, name: string, time: number, now: number) {
  const known = cues.get(name)
  if (known === undefined || replaces(time, known, now)) cues.set(name, time)
}

/** Every cue of this history that can be read, with its newest time. Also notes whether some could not be. */
function cues(now: number): Map<string, number> {
  const found = new Map(unplaced)
  if (history === null) return found
  const listed = STORES.map(([store, prefix]) => namesIn(store, prefix))
  const line = lineOf(history, [...memory.keys(), ...listed.flatMap((names) => names ?? [])])
  for (const [name, time] of memory) if (line.has(historyOf(name))) keepNewest(found, cueOf(name), time, now)
  let isComplete = listed[0] !== null // shared cues only: session storage repeats them
  STORES.forEach(([store, prefix], index) => {
    for (const name of listed[index] ?? []) {
      if (!line.has(historyOf(name))) continue
      const value = attempt(() => store().getItem(prefix + name), undefined)
      if (value === undefined && store === local) isComplete = false
      if (value && Number.isFinite(Number(value))) keepNewest(found, cueOf(name), Number(value), now)
    }
  })
  if (isComplete) {
    attempt(() => session().removeItem(GAP), null)
    gapSince = null
  } else if (gapSince === null) {
    // One lasting failure opens one gap. The tab remembers when, so a reload does not start another.
    const before = Number(attempt(() => session().getItem(GAP), null) ?? NaN)
    gapSince = before <= now ? before : now
    attempt(() => session().setItem(GAP, String(gapSince)), null)
  }
  return found
}

// If neither store takes a cue when the page loads, an earlier page may have
// shown an answer that nothing could record.
const loadedAt = Date.now()
const refuses = (store: () => Storage, name: string) => attempt(() => {
  store().setItem(name, '1')
  store().removeItem(name)
  return false
}, true)
const isLosing = refuses(local, 'huiyi.cue-probe') && refuses(session, 'huiyi.tabcue-probe')

/** Whether an attempt at this time cannot be shown to be unaided, because a cue may exist that cannot be seen. */
export function evidenceGap(now: number): boolean {
  cues(now)
  return (gapSince !== null && isFresh(gapSince, now)) || (isLosing && isFresh(loadedAt, now))
}

/** Keeps a cue in one store unless it has a newer time there. If that cannot be read, only a cue made now may replace it. */
function store([area, prefix]: (typeof STORES)[number], name: string, time: number, isNew: boolean) {
  const stored = attempt(() => area().getItem(prefix + name), undefined)
  const mayWrite = stored === undefined ? isNew : stored === null || !Number.isFinite(Number(stored)) || replaces(time, Number(stored), Date.now())
  if (mayWrite) attempt(() => area().setItem(prefix + name, String(time)), null)
}

function write(cue: string, time: number, isNew = true) {
  if (history === null) return keepNewest(unplaced, cue, time, Date.now())
  const name = itemName(history, cue)
  keepNewest(memory, name, time, Date.now())
  for (const each of STORES) store(each, name, time, isNew)
}

function removeItems(isDoomed: (name: string, area: Storage | null, prefix: string) => boolean) {
  for (const name of [...memory.keys()]) if (isDoomed(name, null, '')) memory.delete(name)
  for (const [area, prefix] of STORES) {
    for (const name of namesIn(area, prefix) ?? []) attempt(() => isDoomed(name, area(), prefix) && area().removeItem(prefix + name), null)
  }
}

/** Removes cues no check can still use, whatever history they were made under. */
function prune(now: number) {
  removeItems((name, area, prefix) => !isFresh(area ? Number(area.getItem(prefix + name)) : memory.get(name)!, now))
}

/** The history this tab's cues belong to, if known. */
export const previewHistory = () => history

/**
 * The learner history this tab works on, once it is known. Cues belong to
 * one history: another one (after a reset or replacing import) never sees
 * them. Cues made before this moment join the history now known.
 */
export function setPreviewHistory(key: string) {
  history = key
  for (const [cue, time] of unplaced) write(cue, time, false)
  unplaced.clear()
}

/**
 * After a file was combined with progress here: it is still the same
 * learner, so the new history sees the cues of the one it continues, each
 * with its own time. The link is itself kept like a cue, for other tabs and
 * reloads, and expires after the last cue it can matter for.
 */
export function continuePreviews(from: string | null, now = Date.now()) {
  if (from !== null && from !== history) write(FROM + from, now)
}

/**
 * Forgets cues after a reset, a replacing import or an import into empty
 * progress. With the key of the history that was replaced, only its cues go:
 * a cue already made under the new history, even before this cleanup runs,
 * stays. With no key, everything goes.
 */
export function clearPreviews(replaced?: string | null) {
  if (replaced === null) return
  unplaced.clear()
  const line = replaced === undefined ? null : lineOf(replaced, [...memory.keys(), ...STORES.flatMap(([store, prefix]) => namesIn(store, prefix) ?? [])])
  removeItems((name) => line === null || line.has(historyOf(name)))
}

const listeners = new Set<() => void>()
/** Another tab changed the cues: the listener is told. */
export function onPreviewsChanged(listener: () => void): () => void {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

if (typeof window !== 'undefined') {
  let isWaiting = false
  window.addEventListener('storage', ({ key, newValue }) => {
    if (key !== null && !key.startsWith(SHARED)) return
    if (key && newValue && Number.isFinite(Number(newValue))) {
      const name = key.slice(SHARED.length)
      keepNewest(memory, name, Number(newValue), Date.now())
      store(STORES[1], name, Number(newValue), false)
    }
    if (isWaiting) return
    isWaiting = true
    queueMicrotask(() => {
      isWaiting = false
      listeners.forEach((listener) => listener())
    })
  })
}

export function includePreviews(exposure: Exposure, now: number, ownDraft?: number | 'lesson'): Exposure {
  for (const [key, time] of cues(now)) {
    if (time > now || now - time >= EXPOSURE_WINDOW_MS) continue
    // A check includes its own answer among the options. Returning to
    // the same draft is still one diagnostic, never a new recall attempt.
    // Examples prime reading and transfer, but are part of normal instruction.
    if (ownDraft === 'lesson' && key.startsWith('e:')) continue
    if (typeof ownDraft === 'number' && key.startsWith(`p:${ownDraft}:`)) continue
    const target = key.replace(/^(?:[ea]:|p:(?:\d+|result):)/, '')
    if (target.startsWith('w:')) exposure.words.add(target.slice(2))
    if (key.startsWith('r:')) (exposure.choices ??= new Set()).add(key.slice(2))
    if (key.startsWith('m:')) (exposure.meanings ??= new Set()).add(key.slice(2))
    if (target.startsWith('r:')) exposure.readings.add(target.slice(2))
  }
  return exposure
}

export function rememberExamples(data: AppData, words: LessonWord[], now = Date.now()) {
  remember(addWords({ words: new Set(), readings: new Set() }, data, words), now, 'e:')
}

/** A sound clue prints pinyin over its component and siblings: like a lesson's examples, a look at those readings. */
export function rememberClues(readings: Iterable<string>, now = Date.now()) {
  remember({ words: new Set(), readings: new Set(readings) }, now, 'e:')
}

/** Only the full word page displays the other dictionary readings. */
export function rememberPreviews(data: AppData, words: LessonWord[], fullEntry = false, now = Date.now()) {
  const shown = addWords({ words: new Set(), readings: new Set() }, data, words)
  shown.meanings = new Set(shown.words)
  if (fullEntry) {
    for (const word of words) {
      for (const entry of word.entries) {
        shown.words.add(wordKey(word.simplified, entry.pinyin))
        const syllables = entry.pinyin.split(' ')
        const characters = Array.from(word.simplified)
        if (characters.length !== syllables.length) continue
        characters.forEach((character, index) => shown.readings.add(readingKey(character, syllables[index])))
      }
    }
  }
  remember(shown, now)
}

/** The character page gives readings and sound clues, but its word links have no pinyin. */
export function rememberCharacter(record: LessonCharacter, now = Date.now()) {
  const readings = new Set<string>()
  for (const { pinyin, sound } of record.readings) {
    readings.add(readingKey(record.simplified, pinyin))
    if (sound) readings.add(readingKey(sound.component, sound.component_pinyin))
  }
  rememberReadings(readings, now)
}

export function rememberReadings(keys: Iterable<string>, now = Date.now()) {
  remember({ words: new Set(), readings: new Set(keys) }, now)
}

export function rememberCheck(data: AppData, word: LessonWord, seed: number | 'result', now = Date.now()) {
  remember(addWords({ words: new Set(), readings: new Set() }, data, [word]), now, `p:${seed}:`)
}

function remember(shown: Exposure, now: number, prefix = '') {
  prune(now)
  for (const key of shown.words) write(prefix + 'w:' + key, now)
  for (const key of shown.readings) write(prefix + 'r:' + key, now)
  for (const key of shown.meanings ?? []) write('m:' + key, now)
}

/**
 * An answer is about to be displayed. Call this after the attempt's own help
 * state is fixed and before it is shown, so a reload or another attempt cannot
 * treat the answer as unseen. The pronunciation, meaning and character
 * answers are separate cues.
 */
export function rememberReveal(data: AppData, answer: { word: LessonWord; shows: 'reading' | 'meaning' } | { character: string; pinyin: string }, now = Date.now()) {
  if ('character' in answer) return remember({ words: new Set(), readings: new Set([readingKey(answer.character, answer.pinyin)]) }, now)
  const key = wordKey(answer.word.simplified, answer.word.pinyin)
  if (answer.shows === 'meaning') return remember({ words: new Set(), readings: new Set(), meanings: new Set([key]) }, now)
  // Like a graded reading card: the word and its readings, not a character answer.
  remember(addWords({ words: new Set(), readings: new Set() }, data, [answer.word]), now, 'a:')
}

/** Each answer has its own visibility and timestamp. In particular, the
 * skipped row can show its gloss, padding or Restore button without ruby. */
export function observeAnswers(root: Element | null, data: AppData) {
  if (!root) return
  const labels = root.querySelectorAll<HTMLElement>('[data-reading], [data-preview-word].pinyin, [data-preview-word] rt, [data-preview-word] .pinyin, [data-meaning]')
  const visible = new Set<HTMLElement>()
  function record(rows: HTMLElement[]) {
    if (!rows.length) return
    const shown: Exposure = { words: new Set(), readings: new Set(), meanings: new Set() }
    for (const label of rows) {
      const { reading, meaning } = label.dataset
      if (reading) shown.readings.add(reading)
      const name = meaning ?? label.closest<HTMLElement>('[data-preview-word]')?.dataset.previewWord
      const word = name && data.words.get(name)
      if (!word) continue
      if (meaning) shown.meanings!.add(wordKey(meaning, word.pinyin))
      else addWords(shown, data, [word])
    }
    remember(shown, Date.now())
  }
  const observer = new IntersectionObserver(entries => {
    const shown = []
    for (const entry of entries) {
      const label = entry.target as HTMLElement
      const { width, height } = entry.intersectionRect
      const inside = entry.isIntersecting && width > 0 && height > 0
      if (inside || visible.has(label)) shown.push(label)
      if (inside) visible.add(label)
      else visible.delete(label)
    }
    record(shown)
  }, { threshold: [0, 0.000001] }) // crossing from edge contact to positive area
  labels.forEach(label => observer.observe(label))
  // Refresh at departure, including before Restore removes a row, even
  // when the learner kept the same answer on screen for over 30 minutes.
  const refresh = () => record([...labels].filter(label => {
    const rect = label.getBoundingClientRect()
    return rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.top < window.innerHeight &&
      rect.right > 0 && rect.left < window.innerWidth
  }))
  root.addEventListener('click', refresh, true)
  window.addEventListener('popstate', refresh, true)
  window.addEventListener('pagehide', refresh)
  return () => {
    observer.disconnect()
    // Rows that go away with the list, as when a search changes, were on screen until now.
    record([...visible])
    root.removeEventListener('click', refresh, true)
    window.removeEventListener('popstate', refresh, true)
    window.removeEventListener('pagehide', refresh)
  }
}
