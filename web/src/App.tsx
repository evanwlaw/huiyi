import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { clearPreviews, includePreviews } from './previewExposure.ts'
import { ChoiceCard, LessonCard, MeaningCard, ReadCard } from './cards.tsx'
import { choiceQuestion } from './model/choices.ts'
import { Kbd } from './components.tsx'
import { Icon } from './icons.tsx'
import { ESCAPE, key, PRIMARY, useShortcut } from './keys.ts'
import { emptyState, replay, type LearnerEvent, type LearnerState, type UnstampedEvent } from './model/learner.ts'
import type { Grade } from './model/scheduler.ts'
import { EXPOSURE_WINDOW_MS, recentExposure, type Exposure } from './model/exposure.ts'
import { claimWriter, journalEvents, openJournal, record as save, type Journal, type Role } from './model/journal.ts'
import {
  afterAnswer,
  asksVocabulary,
  DEFAULT_SETTINGS,
  dueItems,
  isPrimed,
  progress,
  startSession,
  type Item,
  type Session,
} from './model/session.ts'
import { loadEvents, saveEvents, STORAGE_KEY } from './model/storage.ts'
import { indexData, type AppData } from './model/types.ts'
import { AboutPage, CharacterPage, SearchPage, WordPage } from './pages.tsx'
import { reconcile } from './model/curriculum.ts'
import { PlacementPage } from './placement.tsx'
import { href, navigate, useRoute } from './route.ts'

async function fetchJson(name: string) {
  const response = await fetch(`${import.meta.env.BASE_URL}${name}`)
  if (!response.ok) throw new Error(`${name}: ${response.status}`)
  return response.json()
}

async function loadData(): Promise<AppData> {
  const [lessons, words, characters] = await Promise.all(
    ['lessons.json', 'lesson_words.json', 'lesson_characters.json'].map(fetchJson),
  )
  return indexData(lessons, words, characters)
}

/** Spelling redirects for search (自已 → 自己); none if the file is missing, as in an older build. */
async function loadRedirects(): Promise<Map<string, string>> {
  try {
    return new Map(Object.entries((await fetchJson('redirects.json')) as Record<string, string>))
  } catch {
    return new Map()
  }
}

interface Tally {
  cards: number
  lessons: number
  reads: number
  readsGot: number
  firstTries: number
  firstTriesGot: number
}

const EMPTY_TALLY: Tally = { cards: 0, lessons: 0, reads: 0, readsGot: 0, firstTries: 0, firstTriesGot: 0 }

export default function App() {
  const [data, setData] = useState<AppData | null>(null)
  const [redirects, setRedirects] = useState<Map<string, string>>(new Map())
  const route = useRoute()
  const [loadError, setLoadError] = useState<string | null>(null)
  const [journal, setJournal] = useState<Journal | null>(null)
  const [storageError, setStorageError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [session, setSession] = useState<Session | null>(null)
  const [tally, setTally] = useState<Tally>(EMPTY_TALLY)
  useEffect(() => {
    loadData().then(setData, (error: Error) => setLoadError(error.message))
    loadRedirects().then(setRedirects)
    try {
      setJournal(openJournal(localStorage, 'waiting'))
    } catch (error) {
      setStorageError((error as Error).message)
      return
    }
    /** The stored log read again, with this tab's unsaved answers kept (model/journal.ts). */
    const reload = (role?: Role) => {
      try {
        const stored = loadEvents()
        setJournal((current) => current && { ...current, stored, role: role ?? current.role })
      } catch (error) {
        setStorageError((error as Error).message)
      }
    }
    // One tab saves at a time; another becomes the writer when it closes, with the log as saved.
    const release = claimWriter(navigator.locks, (role) => {
      if (role !== 'writer') setSession(null)
      reload(role)
    })
    // Another tab changed the log. A session open here was planned from the old
    // log and could grade a card twice, so it ends (only possible where every
    // tab writes: browsers without Web Locks).
    const onStorage = (event: StorageEvent) => {
      if (event.key !== STORAGE_KEY && event.key !== null) return
      reload()
      setSession((current) => {
        if (current) setNotice('Your progress changed in another tab, so this session ended. Start again to continue.')
        return null
      })
    }
    window.addEventListener('storage', onStorage)
    return () => {
      release()
      window.removeEventListener('storage', onStorage)
    }
  }, [])

  const events = useMemo(() => (journal ? journalEvents(journal) : []), [journal])
  const role: Role = journal?.role ?? 'waiting'
  const saveError = journal?.error ?? null

  // The log is replayed against the current curriculum (model/curriculum.ts).
  // Validation (storage.ts) should make replay safe; if it still fails, the
  // log is reported as damaged rather than crashing the page.
  const replayed = useMemo((): { state: LearnerState; log: LearnerEvent[]; error: string | null } => {
    try {
      const log = data ? reconcile(events, data) : events
      return { state: replay(log), log, error: null }
    } catch (error) {
      return { state: emptyState(), log: [], error: `The saved progress could not be read (${(error as Error).message}).` }
    }
  }, [events, data])
  const state = replayed.state
  /** Pronunciations shown in the current sitting (model/exposure.ts); used once the data is loaded. */
  const exposureAt = (log: LearnerEvent[], now: number): Exposure => includePreviews(recentExposure(log, data!, now), now)

  if (loadError) {
    return (
      <main className="page">
        <h1>HUIYI</h1>
        <p className="error">
          The lesson data could not be loaded ({loadError}). Build it with <code>python -m pipeline.mvp</code>, then reload.
        </p>
      </main>
    )
  }
  if (!data) return <main className="page">Loading…</main>
  if (storageError || replayed.error) {
    return (
      <main className="page">
        <h1>HUIYI</h1>
        <p className="error">
          {storageError ?? replayed.error} It was left untouched in this browser's storage under <code>{STORAGE_KEY}</code>.
        </p>
      </main>
    )
  }

  /**
   * New events in; stamped with the time, saved with any answers an earlier
   * save failed to keep, and applied. Returns the stamped events and the
   * whole log after them; null if this tab may not save (another tab is the
   * writer), in which case the session ends. If saving fails, the answers
   * stay pending on this page and the learner is told.
   */
  const record = (newEvents: UnstampedEvent[]): { stamped: LearnerEvent[]; log: LearnerEvent[] } | null => {
    if (!journal) return null
    const at = new Date().toISOString()
    const stamped = newEvents.map((event) => ({ ...event, at }) as LearnerEvent)
    let next: Journal
    try {
      next = save(journal, stamped, localStorage)
    } catch (error) {
      setNotice((error as Error).message)
      setSession(null)
      return null
    }
    setJournal(next)
    return { stamped, log: journalEvents(next) }
  }

  const answer = (item: Item, newEvents: UnstampedEvent[], result: Grade | 'lesson') => {
    const recorded = record(newEvents)
    if (!recorded) return
    const { stamped, log } = recorded
    const reconciled = reconcile(log, data)
    const nextState = replay(reconciled)
    const exposure = exposureAt(reconciled, Date.now())
    setSession((current) => current && afterAnswer(current, nextState, data, item, result, exposure))
    const review = stamped.find((event) => event.kind === 'review')
    setTally((current) => ({
      cards: current.cards + 1,
      lessons: current.lessons + (item.type === 'lesson' ? 1 : 0),
      reads: current.reads + (review?.kind === 'review' && review.card === 'read' ? 1 : 0),
      readsGot: current.readsGot + (review?.kind === 'review' && review.card === 'read' && review.answer === 'got' ? 1 : 0),
      firstTries: current.firstTries + (review?.kind === 'review' && review.first ? 1 : 0),
      firstTriesGot: current.firstTriesGot + (review?.kind === 'review' && review.first && review.answer === 'got' ? 1 : 0),
    }))
  }

  const start = () => {
    if (role !== 'writer') return
    const now = Date.now()
    setTally(EMPTY_TALLY)
    setNotice(null)
    setSession(startSession(state, data, now, DEFAULT_SETTINGS, exposureAt(replayed.log, now)))
  }


  if (route.page !== 'home') {
    return (
      route.page === 'search' ? (
        <SearchPage data={data} redirects={redirects} query={route.query} />
      ) : route.page === 'word' ? (
        <WordPage key={route.word} data={data} state={state} word={route.word} />
      ) : route.page === 'character' ? (
        <CharacterPage key={route.character} data={data} character={route.character} />
      ) : route.page === 'about' ? (
        <AboutPage />
      ) : role !== 'writer' ? (
        <main className="page">
          <OtherTab role={role} />
          <a href={href({ page: 'home' })}>Home</a>
        </main>
      ) : (
        <PlacementPage
          data={data}
          state={state}
          onPlace={(newEvents) => {
            record(newEvents)
            setSession(null)
          }}
        />
      )
    )
  }

  if (session && session.queue.length > 0) {
    const item = session.queue[0]
    const key =
      item.type === 'lesson'
        ? `lesson-${item.lesson}`
        : item.type === 'choose'
          ? `choose-${item.character}-${item.pinyin}-${tally.cards}`
          : `${item.type}-${item.word}-${tally.cards}`
    const onDone = (newEvents: UnstampedEvent[], result: Grade | 'lesson') => answer(item, newEvents, result)
    return (
      <SessionPage left={session.queue.length} saveError={saveError} onHome={() => setSession(null)}>
        {item.type === 'lesson' ? (
          <LessonCard key={key} lesson={data.lessons.find((lesson) => lesson.number === item.lesson)!} data={data} onDone={onDone} />
        ) : item.type === 'read' ? (
          <ReadCard
            key={key}
            word={data.words.get(item.word)!}
            first={item.first}
            checkPrimed={() => isPrimed(item, data, exposureAt(replayed.log, Date.now()))}
            askVocabulary={asksVocabulary(state, data, item)}
            onDone={onDone}
          />
        ) : item.type === 'choose' ? (
          <ChoiceCard key={key} question={choiceQuestion(state, data, item.character, item.pinyin)} onDone={onDone} />
        ) : (
          <MeaningCard key={key} word={data.words.get(item.word)!} onDone={onDone} />
        )}
      </SessionPage>
    )
  }

  return (
    <Home
      data={data}
      state={state}
      events={events}
      exposure={exposureAt(replayed.log, Date.now())}
      role={role}
      notice={notice}
      tally={session ? tally : null}
      saveError={saveError}
      onStart={start}
      onReset={() => {
        if (role !== 'writer') return
        saveEvents([])
        clearPreviews()
        setJournal((current) => current && { ...current, stored: [], pending: [], error: null })
        setSession(null)
      }}
    />
  )
}

function SessionPage({
  left,
  saveError,
  onHome,
  children,
}: {
  left: number
  saveError: string | null
  onHome: () => void
  children: ReactNode
}) {
  useShortcut(ESCAPE, onHome)
  return (
    <main className="page">
      {saveError && <SaveError message={saveError} />}
      <div className="session-bar">
        <button type="button" className="icon-button" onClick={onHome} aria-label="Home">
          <Icon name="back" />
          <span>Home</span>
          <Kbd shortcut={ESCAPE} />
        </button>
        <span className="left">{left} left</span>
      </div>
      {children}
    </main>
  )
}

/** A failed save: answers so far stay on this page, but not in the browser's storage. */
function SaveError({ message }: { message: string }) {
  return (
    <p className="error" role="alert">
      {message} Your answers are kept on this page and saved with your next answer; until then, use Download progress on the home page to keep a copy.
    </p>
  )
}

const SEARCH_KEY = key('/')

/** Another tab is the writer: this one only shows progress. */
function OtherTab({ role }: { role: Role }) {
  if (role === 'waiting') return null
  return (
    <p className="note" role="status" data-testid="other-tab">
      HUIYI is open in another tab. Study there, or close that tab to continue here.
    </p>
  )
}

function Home({
  data,
  state,
  events,
  exposure,
  role,
  notice,
  tally,
  saveError,
  onStart,
  onReset,
}: {
  data: AppData
  state: LearnerState
  events: LearnerEvent[]
  exposure: Exposure
  role: Role
  notice: string | null
  tally: Tally | null
  saveError: string | null
  onStart: () => void
  onReset: () => void
}) {
  const now = Date.now()
  const figures = progress(state, data, now)
  const preview = startSession(state, data, now, DEFAULT_SETTINGS, exposure)
  const lessonsToday = preview.queue.filter((item) => item.type === 'lesson').length
  const reviewsToday = preview.queue.length - lessonsToday
  const held = preview.held ?? 0
  const waiting = Math.max(0, dueItems(state, data, now).length - held - DEFAULT_SETTINGS.reviewsPerSession)
  const writer = role === 'writer'
  useShortcut(PRIMARY, onStart, writer && preview.queue.length > 0)
  const download = () => {
    const blob = new Blob([JSON.stringify(events, null, 1)], { type: 'application/json' })
    const link = document.createElement('a')
    link.href = URL.createObjectURL(blob)
    link.download = 'huiyi-progress.json'
    link.click()
  }
  useShortcut(SEARCH_KEY, () => navigate({ page: 'search', query: '' }))
  return (
    <main className="page">
      <header className="home-header">
        <h1>HUIYI</h1>
        <nav className="home-nav">
          <a className="icon-button" href={href({ page: 'search', query: '' })}>
            <Icon name="search" />
            <span>Search</span>
            <Kbd shortcut={SEARCH_KEY} />
          </a>
          <a className="icon-button" href={href({ page: 'about' })}>
            <Icon name="info" />
            <span>About</span>
          </a>
        </nav>
      </header>
      <p className="tagline">Read the Mandarin you already speak.</p>
      {saveError && <SaveError message={saveError} />}
      {notice && (
        <p className="error" role="alert">
          {notice}
        </p>
      )}
      {tally && tally.cards > 0 && (
        <section className="summary" data-testid="summary">
          <h2>Session done</h2>
          <p>
            {tally.lessons} new {tally.lessons === 1 ? 'lesson' : 'lessons'} · read {tally.readsGot} of {tally.reads} words
            correctly
            {tally.firstTries > 0 && ` · ${tally.firstTriesGot} of ${tally.firstTries} new words right on the first try`}
          </p>
        </section>
      )}
      <section className="today">
        {!writer ? (
          <OtherTab role={role} />
        ) : preview.queue.length > 0 ? (
          <>
            <p>
              Today: {reviewsToday} {reviewsToday === 1 ? 'card' : 'cards'} to review, {lessonsToday} new{' '}
              {lessonsToday === 1 ? 'lesson' : 'lessons'}
              {waiting > 0 && ` (${waiting} more reviews after this session)`}
            </p>
            <button type="button" className="primary" onClick={onStart}>
              Start <Kbd shortcut={PRIMARY} />
            </button>
          </>
        ) : held === 0 ? (
          <p>Nothing more for today. Come back tomorrow.</p>
        ) : null}
        {writer && held > 0 && (
          <p className="note" data-testid="held">
            {held} reading {held === 1 ? 'check waits' : 'checks wait'} for a later session: {held === 1 ? 'its' : 'their'} pronunciation was
            shown in the last {EXPOSURE_WINDOW_MS / 60_000} minutes.
          </p>
        )}
      </section>
      {writer && figures.lessonsDone === 0 && (
        <section className="placement-offer">
          <p>Already read some Chinese?</p>
          <a className="button" href={href({ page: 'placement' })}>
            Skip the words you know
          </a>
        </section>
      )}
      <section className="progress" data-testid="progress">
        <h2>Progress</h2>
        <dl>
          <dt>Lessons done</dt>
          <dd>
            {figures.lessonsDone} of {figures.lessonsTotal}
          </dd>
          <dt>Character readings introduced</dt>
          <dd>{figures.readingsIntroduced}</dd>
          <dt>Character readings recognized</dt>
          <dd>{figures.readingsRecognized}</dd>
          <dt>Words introduced</dt>
          <dd>{figures.wordsIntroduced}</dd>
          <dt>Words mastered</dt>
          <dd>{figures.wordsMastered}</dd>
          <dt>Words new to you</dt>
          <dd>{figures.newVocabulary}</dd>
        </dl>
        <p className="note">
          Introduced: seen in a lesson or tried once. Recognized and mastered: answered correctly at growing intervals until
          the next review is at least 16 days away (recognized: picking the character; mastered: reading the word aloud).
        </p>
      </section>
      <section className="tools">
        {writer && figures.lessonsDone > 0 && (
          <a className="link" href={href({ page: 'placement' })}>
            Skip words you know
          </a>
        )}
        <button type="button" className="link" onClick={download}>
          <Icon name="download" size={16} /> Download progress
        </button>
        {writer && (
          <button
            type="button"
            className="link danger"
            onClick={() => {
              if (window.confirm('Delete all progress in this browser?')) onReset()
            }}
          >
            Reset progress
          </button>
        )}
      </section>
      <footer>
        Word data: CC-CEDICT (CC BY-SA 4.0), Shiberu frequency lists (CC BY-SA 4.0), Unihan (Unicode License v3) and others.{' '}
        <a href={href({ page: 'about' })}>Sources and licenses</a>
      </footer>
    </main>
  )
}
