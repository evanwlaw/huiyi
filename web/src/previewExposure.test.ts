import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { EXPOSURE_WINDOW_MS, recentExposure } from './model/exposure.ts'
import { replay } from './model/learner.ts'
import { isPrimed, startSession } from './model/session.ts'
import { DATA, readEvent, START } from './model/testing.ts'
import { clearPreviews, includePreviews, rememberClues, rememberExamples, rememberCharacter, rememberPreviews, rememberReadings, rememberReveal, setPreviewHistory } from './previewExposure.ts'

afterEach(() => clearPreviews())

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
  rememberPreviews(DATA, [DATA.words.get('太好了')!], false, START)
  expect(scheduled(START)).toBe(false)
  expect(isPrimed({ type: 'read', first: true, word: '太好了' }, DATA, exposure(START))).toBe(true)
  expect(scheduled(START + EXPOSURE_WINDOW_MS)).toBe(true)
})

it('only the expanded full word entry exposes the additional readings', () => {
  const entry = DATA.words.get('了')!
  const readings = () => includePreviews(recentExposure([], DATA, START), START).readings
  rememberPreviews(DATA, [entry], false, START)
  expect(readings()).toEqual(new Set(['了|le5']))
  rememberPreviews(DATA, [entry], true, START)
  expect(readings()).toContain('了|liao3')
  clearPreviews()
  expect(readings().size).toBe(0)
})

it('a visible progress reading primes just that reading for 30 minutes', () => {
  rememberReadings(['了|le5'], START)
  const exposure = (now: number) => includePreviews(recentExposure([], DATA, now), now)
  expect(exposure(START).readings).toEqual(new Set(['了|le5']))
  expect(exposure(START).words.size).toBe(0)
  expect(exposure(START + EXPOSURE_WINDOW_MS).readings.size).toBe(0)
})

it('ordinary examples still prime reading checks, only direct answers assist lessons and choices', () => {
  const word = DATA.words.get('我')!
  const lesson = () => includePreviews(recentExposure([], DATA, START), START, 'lesson')
  rememberExamples(DATA, [word], START)
  expect(lesson().words.size).toBe(0)
  expect(includePreviews(recentExposure([], DATA, START), START).words).toContain('我|wo3')
  rememberPreviews(DATA, [word], true, START)
  expect(lesson().words).toContain('我|wo3')
  const direct = includePreviews(recentExposure([], DATA, START), START)
  expect(direct.choices).toContain('我|wo3')
  expect(direct.meanings).toContain('我|wo3')
  const end = START + EXPOSURE_WINDOW_MS
  const expired = includePreviews(recentExposure([], DATA, end), end)
  expect(expired.choices?.size ?? 0).toBe(0)
  expect(expired.meanings?.size ?? 0).toBe(0)
})

// Cues are shared through the browser's local storage, one item each.
class FakeStorage {
  items = new Map<string, string>()
  get length() { return this.items.size }
  key(index: number) { return [...this.items.keys()][index] ?? null }
  getItem(name: string) { return this.items.get(name) ?? null }
  setItem(name: string, value: string) { this.items.set(name, value) }
  removeItem(name: string) { this.items.delete(name) }
}

function withStorage(storage: object, test: () => void) {
  const keys = Object.keys(storage)
  Object.defineProperty(globalThis, 'localStorage', { value: new Proxy(storage, {
    ownKeys: () => [...(storage as FakeStorage).items.keys(), ...keys],
    getOwnPropertyDescriptor: (target, key) => typeof key === 'string' && (target as FakeStorage).items.has(key)
      ? { enumerable: true, configurable: true, value: (target as FakeStorage).items.get(key) } : Reflect.getOwnPropertyDescriptor(target, key),
  }), configurable: true })
  try { test() } finally { delete (globalThis as { localStorage?: unknown }).localStorage }
}

const shown = (now: number, ownDraft?: number | 'lesson') => includePreviews(recentExposure([], DATA, now), now, ownDraft)

it('a sound clue holds reading checks, not choices or a later lesson', () => {
  rememberClues(['情|qing2'], START)
  const seen = includePreviews({ words: new Set(), readings: new Set() }, START + 1)
  expect([seen.readings.has('情|qing2'), seen.choices?.has('情|qing2') ?? false]).toEqual([true, false])
  expect(includePreviews({ words: new Set(), readings: new Set() }, START + 1, 'lesson').readings.size).toBe(0)
  expect(includePreviews({ words: new Set(), readings: new Set() }, START + EXPOSURE_WINDOW_MS).readings.size).toBe(0)
})

it('a reveal is a cue for later attempts but never for its own', () => {
  const word = DATA.words.get('太好了')!
  expect(isPrimed({ type: 'read', first: true, word: '太好了' }, DATA, shown(START))).toBe(false)
  rememberReveal(DATA, { word, shows: 'reading' }, START)
  expect(isPrimed({ type: 'read', first: true, word: '太好了' }, DATA, shown(START))).toBe(true)
  expect(shown(START).meanings?.size ?? 0).toBe(0) // pronunciation, meaning and character cues stay separate
  expect(shown(START).choices?.size ?? 0).toBe(0)
  expect(includePreviews(recentExposure([], DATA, START), START, 'lesson').words).toContain('太好了|tai4 hao3 le5')
  rememberReveal(DATA, { word: DATA.words.get('我')!, shows: 'meaning' }, START)
  expect(shown(START).meanings).toEqual(new Set(['我|wo3']))
  expect(shown(START).words).not.toContain('我|wo3')
  rememberReveal(DATA, { character: '我', pinyin: 'wo3' }, START)
  expect(shown(START).choices).toEqual(new Set(['我|wo3']))
  expect(shown(START).readings).not.toContain('不|bu4')
  expect(shown(START + EXPOSURE_WINDOW_MS - 1).words).toContain('太好了|tai4 hao3 le5')
  expect(shown(START + EXPOSURE_WINDOW_MS).words.size).toBe(0)
})

it('cues cross tabs through storage, stay with their history and clear on reset', () => {
  withStorage(new FakeStorage(), () => {
    setPreviewHistory('one')
    rememberPreviews(DATA, [DATA.words.get('我')!], false, START) // tab A
    const stored = [...(localStorage as unknown as FakeStorage).items.keys()]
    expect(stored.length).toBeGreaterThan(0)
    expect(stored.every(name => name.startsWith('huiyi.cue.one/'))).toBe(true)
    expect(shown(START).words).toContain('我|wo3')
    // Tab B: its own memory is empty; storage alone carries the cue.
    setPreviewHistory('two') // the history was replaced
    expect(shown(START).words.size).toBe(0)
    setPreviewHistory('one')
    expect(shown(START).words).toContain('我|wo3') // an unchanged history keeps its cues
    clearPreviews()
    expect((localStorage as unknown as FakeStorage).items.size).toBe(0)
    expect(shown(START).words.size).toBe(0)
  })
})

it('a fresher cue from another tab is not overwritten by an older one', () => {
  withStorage(new FakeStorage(), () => {
    setPreviewHistory('one')
    rememberReadings(['了|le5'], START + 1000)
    rememberReadings(['了|le5'], START)
    expect(shown(START + 1000 + EXPOSURE_WINDOW_MS - 1).readings).toContain('了|le5')
  })
})

it('cues made before the history is known join it once it is', async () => {
  vi.resetModules()
  const fresh = await import('./previewExposure.ts')
  const storage = new FakeStorage()
  withStorage(storage, () => {
    fresh.rememberReadings(['了|le5'], START) // a tab opened on a dictionary entry, before the log loads
    expect(storage.items.size).toBe(0)
    expect(fresh.includePreviews(recentExposure([], DATA, START), START).readings).toContain('了|le5')
    fresh.setPreviewHistory('known')
    expect([...storage.items.keys()]).toEqual(['huiyi.cue.known/r:了|le5'])
    fresh.setPreviewHistory('replaced')
    expect(fresh.includePreviews(recentExposure([], DATA, START), START).readings.size).toBe(0)
  })
})

it('storage that refuses, or is absent, leaves this tab’s own cues and nothing invented', async () => {
  vi.resetModules()
  const fresh = await import('./previewExposure.ts')
  const read = () => fresh.includePreviews(recentExposure([], DATA, START), START).readings
  fresh.setPreviewHistory('known')
  fresh.rememberReadings(['和|he2'], START) // no storage in this environment
  expect(read()).toContain('和|he2')
  expect(read().has('了|le5')).toBe(false)
  const refusing = new FakeStorage()
  refusing.setItem = () => { throw new DOMException('full', 'QuotaExceededError') }
  withStorage(refusing, () => {
    fresh.rememberReadings(['了|le5'], START)
    expect(read()).toContain('了|le5')
  })
  fresh.clearPreviews()
  expect(read().size).toBe(0)
})

it('a reset cleanup cannot erase a cue made under the new history first', () => {
  withStorage(new FakeStorage(), () => {
    setPreviewHistory('old')
    rememberReadings(['了|le5'], START)
    // The reset has switched this tab to the new history and a new cue was written...
    setPreviewHistory('new')
    rememberReadings(['和|he2'], START)
    // ...before the late cleanup of the replaced history runs.
    clearPreviews('old')
    const names = [...(localStorage as unknown as FakeStorage).items.keys()]
    expect(names.every(name => name.startsWith('huiyi.cue.new/'))).toBe(true)
    expect(shown(START).readings).toEqual(new Set(['和|he2']))
    setPreviewHistory('old')
    expect(shown(START).readings.size).toBe(0) // the old history's cues are gone
  })
})

it('a cue made by this page survives failing reads, and a failed read is reported as a gap', async () => {
  vi.resetModules()
  const storage = new FakeStorage()
  Object.defineProperty(globalThis, 'sessionStorage', { value: new FakeStorage(), configurable: true })
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true })
  const fresh = await import('./previewExposure.ts') // storage works from the start
  delete (globalThis as { localStorage?: unknown }).localStorage
  withStorage(storage, () => {
    fresh.setPreviewHistory('known')
    fresh.rememberReadings(['了|le5'], START)
    expect(fresh.evidenceGap(START)).toBe(false) // an empty store read successfully is not a gap
    storage.getItem = () => { throw new DOMException('refused', 'SecurityError') }
    expect(fresh.evidenceGap(START)).toBe(true)
    expect(fresh.includePreviews(recentExposure([], DATA, START), START).readings).toContain('了|le5')
    expect(fresh.evidenceGap(START + EXPOSURE_WINDOW_MS - 1)).toBe(true)
    delete (storage as { getItem?: unknown }).getItem // reads work again
    expect(fresh.evidenceGap(START + 2 * EXPOSURE_WINDOW_MS)).toBe(false)
  })
})

it('a store that stays broken starts one 30-minute window, and a throwing storage object counts as a failed read', async () => {
  vi.resetModules()
  const storage = new FakeStorage()
  Object.defineProperty(globalThis, 'sessionStorage', { value: new FakeStorage(), configurable: true })
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true })
  const fresh = await import('./previewExposure.ts')
  fresh.setPreviewHistory('known')
  expect(fresh.evidenceGap(START)).toBe(false) // reads work
  Object.defineProperty(globalThis, 'localStorage', { get() { throw new DOMException('refused', 'SecurityError') }, configurable: true })
  expect(fresh.evidenceGap(START)).toBe(true) // the getter itself throws
  expect(fresh.evidenceGap(START + EXPOSURE_WINDOW_MS - 1)).toBe(true)
  expect(fresh.evidenceGap(START + EXPOSURE_WINDOW_MS)).toBe(false) // still broken, but the window began once
  expect(fresh.evidenceGap(START + 5 * EXPOSURE_WINDOW_MS)).toBe(false)
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true })
  expect(fresh.evidenceGap(START + 6 * EXPOSURE_WINDOW_MS)).toBe(false) // working again
  delete (globalThis as { localStorage?: unknown }).localStorage
  delete (globalThis as { sessionStorage?: unknown }).sessionStorage
})

type Module = typeof import('./previewExposure.ts')
type StorageEventLike = { key: string | null; newValue: string | null }

/**
 * Runs a test on a browser-like page: both stores, a window that delivers
 * storage events, and `load`, which opens a page on them with no memory of the last.
 */
async function onPage(test: (page: {
  local: FakeStorage
  session: FakeStorage
  load: (history?: string) => Promise<Module>
  send: (event: StorageEventLike) => void
}) => Promise<void>) {
  const local = new FakeStorage()
  const session = new FakeStorage()
  let receive = (_event: StorageEventLike) => {}
  const globals = {
    localStorage: local,
    sessionStorage: session,
    window: { addEventListener: (_type: string, listener: typeof receive) => { receive = listener } },
  }
  for (const [name, value] of Object.entries(globals)) Object.defineProperty(globalThis, name, { value, configurable: true, writable: true })
  try {
    await test({
      local,
      session,
      send: (event) => receive(event),
      load: async (history = 'known') => {
        vi.resetModules()
        const page = await import('./previewExposure.ts')
        page.setPreviewHistory(history)
        return page
      },
    })
  } finally {
    for (const name of Object.keys(globals)) delete (globalThis as Record<string, unknown>)[name]
  }
}

const refuse = () => { throw new DOMException('refused', 'SecurityError') }
const readingsIn = (page: Module, now: number) => page.includePreviews({ words: new Set(), readings: new Set() }, now).readings
const MINUTE = 60_000

it('a cue another tab makes arrives while reads fail, and survives this tab’s reload', () => onPage(async ({ local, load, send }) => {
  local.getItem = refuse
  const page = await load()
  const heard = vi.fn()
  page.onPreviewsChanged(heard)
  send({ key: 'huiyi.cue.known/r:了|le5', newValue: String(START) })
  send({ key: 'huiyi.cue.other/r:和|he2', newValue: String(START) })
  send({ key: 'unrelated', newValue: String(START) })
  await Promise.resolve()
  expect(heard).toHaveBeenCalledTimes(1)
  expect(readingsIn(page, START + MINUTE)).toEqual(new Set(['了|le5'])) // not the other history's
  const reloaded = await load()
  expect(readingsIn(reloaded, START + EXPOSURE_WINDOW_MS - 1)).toEqual(new Set(['了|le5']))
  expect(readingsIn(reloaded, START + EXPOSURE_WINDOW_MS).size).toBe(0) // from the reveal, not from its arrival
}))

it('one unreadable cue hides no other and reports a gap; another history’s does not', () => onPage(async ({ local, load }) => {
  local.items.set('huiyi.cue.known/r:和|he2', String(START))
  local.items.set('huiyi.cue.known/r:了|le5', String(START))
  let broken = 'huiyi.cue.known/r:和|he2'
  local.getItem = (name) => name === broken ? refuse() : local.items.get(name) ?? null
  const page = await load()
  expect(readingsIn(page, START)).toEqual(new Set(['了|le5']))
  expect(page.evidenceGap(START)).toBe(true)
  local.items.set(broken = 'huiyi.cue.other/r:和|he2', String(START))
  expect(page.evidenceGap(START)).toBe(false)
}))

it('failing reads do not stop a new cue from being saved, and an older one is never written blindly', () => onPage(async ({ local, session, load, send }) => {
  local.items.set('huiyi.cue.known/r:了|le5', String(START))
  session.items.set('huiyi.tabcue.known/r:和|he2', String(START + MINUTE))
  const page = await load()
  local.getItem = refuse
  session.getItem = refuse
  page.rememberReadings(['了|le5'], START + 29 * MINUTE)
  expect(local.items.get('huiyi.cue.known/r:了|le5')).toBe(String(START + 29 * MINUTE))
  expect(session.items.get('huiyi.tabcue.known/r:了|le5')).toBe(String(START + 29 * MINUTE))
  send({ key: 'huiyi.cue.known/r:和|he2', newValue: String(START) }) // delivered late
  expect(session.items.get('huiyi.tabcue.known/r:和|he2')).toBe(String(START + MINUTE))
}))

it('a gap ends when reads recover, a later failure opens a new one, and a reload does not', () => onPage(async ({ local, session, load }) => {
  local.getItem = refuse
  local.items.set('huiyi.cue.known/r:了|le5', String(START - 1))
  const first = await load()
  expect(first.evidenceGap(START)).toBe(true) // the first read counts too
  const reloaded = await load()
  expect(reloaded.evidenceGap(START + 29 * MINUTE)).toBe(true)
  expect(reloaded.evidenceGap(START + EXPOSURE_WINDOW_MS)).toBe(false)
  expect((await load()).evidenceGap(START + EXPOSURE_WINDOW_MS)).toBe(false)
  local.getItem = (name) => local.items.get(name) ?? null
  expect(reloaded.evidenceGap(START + 31 * MINUTE)).toBe(false)
  local.getItem = refuse
  expect(reloaded.evidenceGap(START + 40 * MINUTE)).toBe(true) // a new failure
  expect(reloaded.evidenceGap(START + 70 * MINUTE)).toBe(false)
  // Session storage alone failing hides nothing that local storage has.
  local.getItem = (name) => local.items.get(name) ?? null
  session.getItem = refuse
  expect((await load()).evidenceGap(START + 71 * MINUTE)).toBe(false)
}))

it('after a combine the new history sees the old cues with their own times, in every tab, until a reset', () => onPage(async ({ local, load }) => {
  const page = await load('one')
  page.rememberReadings(['了|le5'], START)
  page.setPreviewHistory('two')
  expect(readingsIn(page, START + MINUTE).size).toBe(0)
  page.continuePreviews('one', START + MINUTE)
  page.setPreviewHistory('three') // and a second file
  page.continuePreviews('two', START + 2 * MINUTE)
  const other = await load('three')
  expect(readingsIn(other, START + EXPOSURE_WINDOW_MS - 1)).toEqual(new Set(['了|le5']))
  expect(readingsIn(other, START + EXPOSURE_WINDOW_MS).size).toBe(0)
  other.setPreviewHistory('reset')
  other.rememberReadings(['和|he2'], START + 3 * MINUTE)
  other.clearPreviews('three') // late: the new history already has a cue
  expect([...local.items.keys()]).toEqual(['huiyi.cue.reset/r:和|he2'])
  expect(readingsIn(other, START + 3 * MINUTE)).toEqual(new Set(['和|he2']))
}))

describe('after the clock is set back', () => {
  const key = '了|le5'
  const LATER = START + 5 * MINUTE // the first reveal; the clock then returns to START
  const stored = { local: 'huiyi.cue.known/r:' + key, session: 'huiyi.tabcue.known/r:' + key }
  const setClock = (now: number) => vi.setSystemTime(now)
  beforeEach(() => void vi.useFakeTimers({ toFake: ['Date'] }))
  afterEach(() => void vi.useRealTimers())

  it('a second reveal counts from its own time, on this page, after a reload and before the history is known', () => onPage(async ({ local, session, load }) => {
    setClock(LATER)
    const page = await load()
    page.rememberReadings([key])
    setClock(START)
    expect(readingsIn(page, START).size).toBe(0) // the future time alone is ignored
    page.rememberReadings([key])
    expect([local.items.get(stored.local), session.items.get(stored.session)]).toEqual([String(START), String(START)])
    for (const each of [page, await load()]) {
      expect(readingsIn(each, START)).toEqual(new Set([key]))
      expect(readingsIn(each, START + EXPOSURE_WINDOW_MS - 1)).toEqual(new Set([key]))
      expect(readingsIn(each, START + EXPOSURE_WINDOW_MS).size).toBe(0)
    }
    vi.resetModules()
    const early = await import('./previewExposure.ts')
    early.rememberReadings(['和|he2'], LATER)
    early.rememberReadings(['和|he2'], START)
    expect(readingsIn(early, START)).toEqual(new Set(['和|he2']))
  }))

  it('a future time left in one store does not hide a current one in another', () => onPage(async ({ local, session, load }) => {
    setClock(START)
    for (const [future, current] of [[local, session], [session, local]]) {
      future.items.set(future === local ? stored.local : stored.session, String(LATER))
      current.items.set(current === local ? stored.local : stored.session, String(START))
      expect(readingsIn(await load(), START)).toEqual(new Set([key]))
    }
  }))

  it('late notifications neither bring back a future time nor shorten a current one', () => onPage(async ({ local, session, load, send }) => {
    setClock(START)
    local.getItem = refuse // only the notifications arrive
    const page = await load()
    send({ key: stored.local, newValue: String(LATER) })
    expect(readingsIn(page, START).size).toBe(0)
    for (const time of [START, LATER, START - 10 * MINUTE]) send({ key: stored.local, newValue: String(time) })
    expect(session.items.get(stored.session)).toBe(String(START))
    for (const each of [page, await load()]) {
      expect(readingsIn(each, START + EXPOSURE_WINDOW_MS - 1)).toEqual(new Set([key]))
      expect(readingsIn(each, START + EXPOSURE_WINDOW_MS).size).toBe(0)
    }
  }))
})
