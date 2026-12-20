import { Activity, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { clearPreviews, includePreviews } from './previewExposure.ts'
import { ChoiceCard, LessonCard, MeaningCard, ReadCard } from './cards.tsx'
import { choiceQuestion } from './model/choices.ts'
import { Keycap } from './keycaps.tsx'
import { KeyboardHelp } from './keyboard.tsx'
import { GuardContext, mergeGuards, NO_GUARD, TextContext, useText, type Guard } from './i18n.tsx'
import { Icon } from './icons.tsx'
import { OtherTab, SaveError } from './components.tsx'
import { Home, type Tally, type Notice } from './home.tsx'
import { usePreferences } from './prefs.ts'
import { SettingsPage } from './settings.tsx'
import { Shell } from './shell.tsx'
import { KeyboardContext, type Layout, CharacterShortcuts, ESCAPE, useKeyboardHints, useShortcut } from './keys.ts'
import { emptyState, replay, type LearnerEvent, type LearnerState, type UnstampedEvent } from './model/learner.ts'
import type { Grade } from './model/scheduler.ts'
import { recentExposure, type Exposure } from './model/exposure.ts'
import { claimWriter, journalEvents, openJournal, record as save, type Journal, type Role } from './model/journal.ts'
import {
  activityOf,
  afterAnswer,
  asksVocabulary,
  DEFAULT_SETTINGS,
  isPrimedAttempt,
  sessionProgress,
  startSession,
  withoutRevealed,
  type ActivityKind,
  type SessionMode,
  type Item,
  type Session,
} from './model/session.ts'
import { loadEvents, saveEvents, STORAGE_KEY } from './model/storage.ts'
import { indexData, type AppData } from './model/types.ts'
import { AboutPage, SourcesPage, CharacterPage, SearchPage, SearchQuery, WordPage } from './pages.tsx'
import { reconcile } from './model/curriculum.ts'
import { PlacementPage } from './placement.tsx'
import { href, useRoute } from './route.ts'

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

const HOME = { page: 'home' } as const
const EMPTY_TALLY: Tally = { learning: 0, cards: 0, lessons: 0, reads: 0, readsGot: 0, firstTries: 0, firstTriesGot: 0 }

export default function App() {
  useKeyboardHints()
  const [data, setData] = useState<AppData | null>(null)
  const [redirects, setRedirects] = useState<Map<string, string>>(new Map())
  const [location, openPage] = useRoute()
  const [query, remember] = useState('')
  const [preferences, setPreferences] = usePreferences()
  const [lastLayout, rememberLayout] = useState<Layout>('arrows')
  const [helpOpen, setHelpOpen] = useState(false)
  const scheme = preferences.controls
  const [loadError, setLoadError] = useState<string | null>(null)
  const [journal, setJournal] = useState<Journal | null>(null)
  const [storageError, setStorageError] = useState<string | null>(null)
  const [notice, setNotice] = useState<Notice | null>(null)
  const [session, setSession] = useState<Session | null>(null)
  const open = session && session.queue.length > 0 ? session : null
  // Reload, Back or an exhausted queue can leave a practice URL without a card.
  const route = location.page === 'practice' && !open ? HOME : location
  useEffect(() => {
    if (location.page !== 'practice' || !open) setHelpOpen(false)
    if (location.page === 'practice' && !open) window.location.replace(href(HOME))
  }, [location, open])
  const [tally, setTally] = useState<Tally>(EMPTY_TALLY)
  /** What the open question tests, set by the card (i18n.tsx, useAssessmentGuard). */
  const [guard, setGuardState] = useState<Guard>(NO_GUARD)
  /**
   * The session card's guard, kept while the learner is on another page
   * with that card unanswered: lifted only when it is answered (the next
   * card sets its own) or the session ends.
   */
  const [heldGuard, setHeldGuard] = useState<Guard>(NO_GUARD)
  const onSessionPage = useRef(true)
  const setGuard = useCallback((next: Guard | null, unmounted = false) => {
    setGuardState(next ?? NO_GUARD)
    if (!unmounted && onSessionPage.current) setHeldGuard(next ?? NO_GUARD)
  }, [])
  // A session that ends takes its held guard with it.
  useEffect(() => {
    if (!session) setHeldGuard(NO_GUARD)
  }, [session])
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
        if (current) setNotice('app.sessionEnded')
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

  // Interface pinyin stays on throughout; the card under test withholds what
  // would give its answer away (i18n.tsx), on other pages too while its
  // session is open. Set during render: the cards' effects read it.
  onSessionPage.current = route.page === 'practice'
  const activeGuard = route.page !== 'practice' && open ? mergeGuards(guard, heldGuard) : guard
  // Preserve the active card (including a revealed answer, choice or checkbox)
  // across hash navigation. Activity pauses listeners, guards and timers while hidden.
  let practice: ReactNode = null
  // `top`: a bar over another page (the way back to an open session).
  const frame = (children: ReactNode, layout: { session?: ReactNode; top?: ReactNode } = {}) => (
    <KeyboardContext.Provider value={{
      scheme, layout: scheme === 'both' ? lastLayout : scheme, remember: rememberLayout,
      changeScheme: controls => setPreferences({ controls }), helpOpen, setHelpOpen,
    }}>
      <CharacterShortcuts.Provider value={preferences.shortcuts === 'on'}>
        <SearchQuery.Provider value={{ query, remember }}>
          <GuardContext.Provider value={setGuard}>
            <TextContext.Provider value={{ language: preferences.language, ...activeGuard }}>
              <Shell route={route} preferences={preferences} onPreferences={setPreferences} session={layout.session} top={layout.top}>
                {practice && <Activity mode={layout.session ? 'visible' : 'hidden'}>{practice}</Activity>}
                {children}
              </Shell>
            </TextContext.Provider>
          </GuardContext.Provider>
        </SearchQuery.Provider>
      </CharacterShortcuts.Provider>
    </KeyboardContext.Provider>
  )

  if (loadError) return frame(<LoadError error={loadError} />)
  if (!data) return frame(<Loading />)
  if (storageError || replayed.error) return frame(<StorageError message={(storageError ?? replayed.error)!} />)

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
      setNotice({ message: (error as Error).message })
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
    setSession((current) => {
      if (!current) return null
      const next = afterAnswer(current, nextState, data, item, result, exposure)
      // A dictionary visit may have revealed a later scheduled check since
      // the plan was made. Recheck only after grading, never on navigation.
      const { reviews, held } = withoutRevealed(nextState, next.queue, data, exposure)
      return held ? { ...next, queue: reviews, held: (next.held ?? 0) + held } : next
    })
    const review = stamped.find((event) => event.kind === 'review')
    setTally((current) => ({
      learning: current.learning + (activityOf(item) === 'learning' ? 1 : 0),
      cards: current.cards + 1,
      lessons: current.lessons + (item.type === 'lesson' ? 1 : 0),
      reads: current.reads + (review?.kind === 'review' && review.card === 'read' ? 1 : 0),
      readsGot: current.readsGot + (review?.kind === 'review' && review.card === 'read' && review.answer === 'got' ? 1 : 0),
      firstTries: current.firstTries + (review?.kind === 'review' && review.first ? 1 : 0),
      firstTriesGot: current.firstTriesGot + (review?.kind === 'review' && review.first && review.answer === 'got' ? 1 : 0),
    }))
  }

  const start = (mode: SessionMode) => {
    if (role !== 'writer' || (open && open.mode !== mode)) return
    const now = Date.now()
    if (!open) {
      const plan = startSession(state, data, now, DEFAULT_SETTINGS, exposureAt(replayed.log, now), mode)
      if (plan.queue.length === 0) return
      setTally(EMPTY_TALLY)
      setNotice(null)
      setSession(plan)
    }
    openPage({ page: 'practice' })
  }

  const sessionCount = open ? sessionProgress(tally.cards, open) : null
  const endSession = () => {
    setSession(null)
    window.scrollTo(0, 0)
  }

  if (open && sessionCount) {
    const item = open.queue[0]
    const key =
      item.type === 'lesson'
        ? `lesson-${item.lesson}`
        : item.type === 'choose'
          ? `choose-${item.character}-${item.pinyin}-${tally.cards}`
          : `${item.type}-${item.word}-${tally.cards}`
    const onDone = (newEvents: UnstampedEvent[], result: Grade | 'lesson') => answer(item, newEvents, result)
    practice = (
      <SessionPage key={key} saveError={saveError} onEnd={endSession}>
        {item.type === 'lesson' ? (
          <LessonCard lesson={data.lessonsByNumber.get(item.lesson)!} data={data} onDone={onDone} />
        ) : item.type === 'read' ? (
          <ReadCard
            word={data.words.get(item.word)!}
            first={item.first}
            checkPrimed={() => isPrimedAttempt(state, item, data, exposureAt(replayed.log, Date.now()))}
            askVocabulary={asksVocabulary(state, data, item)}
            onDone={onDone}
          />
        ) : item.type === 'choose' ? (
          <ChoiceCard question={choiceQuestion(state, data, item.character, item.pinyin)} onDone={onDone} />
        ) : (
          <MeaningCard word={data.words.get(item.word)!} onDone={onDone} />
        )}
      </SessionPage>
    )
    if (route.page === 'practice') {
      const activity = activityOf(item)
      const done = activity === 'learning' ? tally.learning : tally.cards - tally.learning
      const total = done + open.queue.filter(queued => activityOf(queued) === activity).length
      return frame(null, { session: <SessionHeader activity={activity} done={done} total={total} onEnd={endSession} /> })
    }
  }

  if (route.page !== 'home' && route.page !== 'practice') {
    return frame(
      route.page === 'search' ? (
        <SearchPage data={data} redirects={redirects} query={route.query} />
      ) : route.page === 'word' ? (
        <WordPage key={route.word} data={data} state={state} word={route.word} />
      ) : route.page === 'character' ? (
        <CharacterPage key={route.character} data={data} character={route.character} />
      ) : route.page === 'about' ? (
        <AboutPage />
      ) : route.page === 'sources' ? (
        <SourcesPage />
      ) : route.page === 'settings' ? (
        <SettingsPage preferences={preferences} onPreferences={setPreferences} />
      ) : role !== 'writer' ? (
        <div className="page">
          <OtherTab role={role} />
        </div>
      ) : (
        <PlacementPage
          sessionOpen={!!open}
          data={data}
          state={state}
          onPlace={(newEvents) => {
            record(newEvents)
            setSession(null)
          }}
        />
      ),
      { top: open && sessionCount && <ResumeBar mode={open.mode} {...sessionCount} /> },
    )
  }

  return frame(
    <Home
      data={data}
      state={state}
      events={events}
      log={replayed.log}
      role={role}
      notice={notice}
      paused={open}
      tally={session && !open ? tally : null}
      saveError={saveError}
      onStart={start}
      onReset={() => {
        if (role !== 'writer') return
        try {
          saveEvents([])
        } catch {
          setNotice('app.resetError')
          return
        }
        setNotice(null)
        clearPreviews()
        setJournal((current) => current && { ...current, stored: [], pending: [], error: null })
        setSession(null)
      }}
    />,
  )
}

function Loading() {
  const { t } = useText()
  return (
    <p className="loading" role="status">
      {t('app.loading')}
    </p>
  )
}

function LoadError({ error }: { error: string }) {
  const { t } = useText()
  return (
    <p className="error" role="alert">
      {t('app.loadError', { error, command: <code>python -m pipeline.mvp</code> })}
    </p>
  )
}

function StorageError({ message }: { message: string }) {
  const { t } = useText()
  return (
    <p className="error" role="alert">
      {t('app.storageError', { message, key: <code>{STORAGE_KEY}</code> })}
    </p>
  )
}

/** The session's workspace: any save error above the card; Esc ends the session. */
function SessionPage({ saveError, onEnd, children }: { saveError: string | null; onEnd: () => void; children: ReactNode }) {
  useShortcut(ESCAPE, onEnd)
  useLayoutEffect(() => {
    // A long answer or an expanded dictionary may have scrolled the prompt offscreen.
    window.scrollTo(0, 0)
    document.getElementById('main')?.focus({ preventScroll: true })
  }, [])
  return (
    <div className="page session">
      {saveError && <SaveError message={saveError} />}
      {children}
    </div>
  )
}

interface ActivityProgress {
  activity: ActivityKind
  done: number
  total: number
}

function SessionHeader({ activity, done, total, onEnd }: ActivityProgress & { onEnd: () => void }) {
  const { t } = useText()
  return (
    <div className="session-header">
      <button type="button" className="quiet-button session-end" onClick={onEnd}>
        <Icon name="cross" size={18} />
        <span>{t('session.end')}</span>
        <Keycap name={ESCAPE.label} decorative />
      </button>
      <KeyboardHelp />
      <SessionProgress activity={activity} done={done} total={total} />
    </div>
  )
}

function SessionProgress({ activity, done, total }: ActivityProgress) {
  const { t, s } = useText()
  return (
    <div className="session-progress" data-activity={activity}>
      <div
        className="progress-track"
        role="progressbar"
        aria-label={s('session.progressLabel')}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={done}
        aria-valuetext={s('session.progressText', { done, total }) + ' · ' + s(`session.${activity}`)}
        data-testid="session-progress"
      >
        <span className="progress-fill" style={{ transform: `scaleX(${total ? done / total : 0})` }} />
      </div>
      <span className="progress-count" aria-hidden="true">
        {t('session.progressShort', { done, total })} · {t(`session.${activity}`)}
      </span>
    </div>
  )
}

/** Over any other page while a session is open: the way back to the card, and how far along it is. */
function ResumeBar({ mode, done, total }: { mode: SessionMode; done: number; total: number }) {
  const { t, s } = useText()
  return (
    <a className="resume-bar" href={href({ page: 'practice' })} data-testid="resume-session">
      <span className="resume-label">
        <Icon name="back" size={18} />
        <span>{t(mode === 'review' ? 'home.resumeReview' : 'session.resume')}</span>
      </span>
      <span className="progress-count" aria-label={s('session.progressText', { done, total })}>
        {t('session.progressShort', { done, total })}
      </span>
    </a>
  )
}
