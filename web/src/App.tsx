import { Activity, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { clearPreviews, continuePreviews, evidenceGap, includePreviews, previewHistory, rememberReveal, setPreviewHistory } from './previewExposure.ts'
import { ChoiceCard, IntroductionCard, LessonCard, MeaningCard, ReadCard } from './cards.tsx'
import { USE_NEW_STORAGE } from './config.ts'
import { choiceQuestion } from './model/choices.ts'
import { Keycap } from './keycaps.tsx'
import { GuardContext, mergeGuards, NO_GUARD, TextContext, useText, type Guard } from './i18n.tsx'
import { Icon } from './icons.tsx'
import { OtherTab, SaveError, SessionHeader } from './components.tsx'
import { downloadText } from './download.ts'
import { Breakdown } from './breakdown.tsx'
import { Home, type Tally, type Notice } from './home.tsx'
import { usePreferences } from './prefs.ts'
import { SettingsPage } from './settings.tsx'
import { Shell } from './shell.tsx'
import { KeyboardContext, type Layout, CharacterShortcuts, ESCAPE, useKeyboardHints, useShortcut } from './keys.ts'
import { emptyState, wordKey, type LearnerEvent, type LearnerState, type UnstampedEvent } from './model/learner.ts'
import type { Grade } from './model/scheduler.ts'
import { isExposed, recentExposure, type Exposure } from './model/exposure.ts'
import { claimWriter, journalEvents, openJournal, type Journal, type OpenJournal, type Role } from './model/journal.ts'
import {
  activityOf,
  afterAnswer,
  asksVocabulary,
  DEFAULT_SETTINGS,
  isPrimedAttempt,
  previewedAnswer,
  repeatsAnswer,
  sessionProgress,
  startSession,
  withoutRevealed,
  withoutSkipped,
  type SessionMode,
  type Item,
  type Session,
} from './model/session.ts'
import type { UnrecordedEvent } from './model/events.ts'
import { appStore, type ProgressStore } from './model/progressStore.ts'
import { replayer } from './model/replayer.ts'
import type { ImportPlan } from './model/transfer.ts'
import { indexData, type AppData, type Lesson } from './model/types.ts'
import { isSkipped } from './model/skips.ts'
import { AboutPage, SourcesPage, CharacterPage, SearchPage, SearchQuery, SkippedPage, WordPage, type OnSkip } from './pages.tsx'
import { GoneAnswers, ImportPage, ProgressProblem } from './progressPages.tsx'
import { clearDraft } from './placementDraft.ts'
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
  const saver = useRef<OpenJournal | null>(null)
  const [store, setStore] = useState<ProgressStore | null>(null)
  const [storageError, setStorageError] = useState<Error | null>(null)
  /** This tab's role, known before the progress is read. */
  const [claimed, setClaimed] = useState<Role>('waiting')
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
  }, [])
  useEffect(() => {
    if (!data) return
    const opened = appStore({ data, undo: !USE_NEW_STORAGE })
    // A tab may be away or closed to this site when another tab imports or resets.
    let historyKey: string | null = null
    try { historyKey = sessionStorage.getItem('huiyi.preview-history') } catch { /* tab storage blocked */ }
    const saving = openJournal(opened, (next) => {
      // Always: a reloaded tab must find the cues of the history it reopens.
      if (next.historyKey) setPreviewHistory(next.historyKey)
      if (next.historyKey && historyKey !== next.historyKey) {
        if (historyKey !== null) clearDraft()
        historyKey = next.historyKey
        try { sessionStorage.setItem('huiyi.preview-history', historyKey) } catch { /* compare in memory */ }
      }
      setStorageError(null)
      setJournal(next)
    }, setStorageError)
    setStore(opened)
    saver.current = saving
    // One tab saves at a time; another becomes the writer when it closes, with the log as saved.
    // The role comes first: only the writer may move progress to where it belongs.
    const release = claimWriter(navigator.locks, (role) => {
      if (role !== 'writer') setSession(null)
      setClaimed(role)
      void saving.setRole(role)
    })
    // Another tab changed the log. A session open here was planned from the old
    // log and could grade a card twice, so it ends (only possible where every
    // tab writes: browsers without Web Locks).
    const stopWatching = opened.watch(() => {
      void saving.refresh()
      setSession((current) => {
        if (current) setNotice('app.sessionEnded')
        return null
      })
    })
    return () => {
      saving.close()
      saver.current = null
      release()
      stopWatching()
    }
  }, [data])

  const events = useMemo(() => (journal ? journalEvents(journal) : []), [journal])
  const mode = journal?.mode ?? 'new'
  const role: Role = journal?.role ?? 'waiting'
  const saveError = journal?.error ?? null
  const retrySave = () => void saver.current?.retry()

  // Answers that could not be saved are only on this page: ask before it closes.
  const isUnsaved = saveError !== null && journal!.pending.length > 0
  useEffect(() => {
    if (!isUnsaved) return
    const ask = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', ask)
    return () => window.removeEventListener('beforeunload', ask)
  }, [isUnsaved])

  // The log is replayed against the current curriculum (model/curriculum.ts).
  // Validation (events.ts, storage.ts) should make replay safe; if it still
  // fails, the log is reported as damaged rather than crashing the page.
  const replay = useMemo(() => (data ? replayer(data) : null), [data])
  const replayed = useMemo((): { state: LearnerState; log: LearnerEvent[]; missing: string[]; error: Error | null } => {
    if (!replay) return { state: emptyState(), log: [], missing: [], error: null }
    try {
      return { ...replay(events, mode), error: null }
    } catch (error) {
      return { state: emptyState(), log: [], missing: [], error: error as Error }
    }
  }, [events, mode, replay])
  const state = replayed.state
  /** Pronunciations shown in the current sitting (model/exposure.ts); used once the data is loaded. */
  const exposureAt = (log: LearnerEvent[], now: number, draft?: number): Exposure => includePreviews(recentExposure(log, data!, now), now, draft)

  // After a finished session, ask the browser not to clear progress to free
  // space. Some browsers ask the learner, so not before there is something to keep.
  const isFinished = session !== null && session.queue.length === 0 && tally.cards > 0
  useEffect(() => {
    if (isFinished) void navigator.storage?.persist?.().catch(() => {})
  }, [isFinished])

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
        <SearchQuery.Provider value={{ query, remember, from: route.page === 'word' || route.page === 'character' ? route.from : undefined }}>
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
  if (!store) return frame(<Loading />)
  if (journal?.isGone) return frame(<GoneAnswers journal={journal} onContinue={() => void saver.current?.discard()} />)
  const progressError = storageError ?? replayed.error
  if (progressError) return frame(<ProgressProblem key={progressError.message} error={progressError} store={store} role={claimed} pending={journal?.pending.length ?? 0} onRetry={() => void saver.current?.refresh()} />)
  if (!journal) return frame(<Loading />)

  /**
   * New events in; stamped with the time, applied, and saved in the
   * background with any answers an earlier save failed to keep. Returns the
   * journal with them; null if this tab may not save (another tab is the
   * writer), in which case the session ends. If saving fails, the answers
   * stay pending on this page and the learner is told.
   */
  const record = (newEvents: UnstampedEvent[]): Journal | null => {
    if (!saver.current) return null
    let next: Journal
    try {
      next = saver.current.record(newEvents)
    } catch (error) {
      setNotice({ message: (error as Error).message })
      setSession(null)
      return null
    }
    return next
  }

  const answer = (item: Item, newEvents: UnstampedEvent[], result: Grade | 'lesson') => {
    // A correct choice or meaning supplied by a preview completes this
    // prompt without writing a grade. Its original review stays due.
    const recorded = newEvents.length ? record(newEvents) : journal
    if (!recorded) return
    const { state: nextState, log } = replay!(journalEvents(recorded), recorded.mode)
    const exposure = exposureAt(log, Date.now())
    setSession((current) => {
      if (!current) return null
      const next = afterAnswer(current, { ...nextState, skipped: current.skipped ?? nextState.skipped }, data, item, result, exposure)
      // A dictionary visit may have revealed a later scheduled check since
      // the plan was made. Recheck only after grading, never on navigation.
      const { reviews, held } = withoutRevealed(nextState, next.queue, data, exposure)
      return held ? { ...next, queue: reviews, held: (next.held ?? 0) + held } : next
    })
    const review = newEvents.find((event) => event.kind === 'review')
    setTally((current) => ({
      learning: current.learning + (activityOf(item) === 'learning' ? 1 : 0),
      cards: current.cards + 1,
      lessons: current.lessons + (item.type === 'lesson' || item.type === 'introduction' ? 1 : 0),
      reads: current.reads + (review?.kind === 'review' && review.card === 'read' ? 1 : 0),
      readsGot: current.readsGot + (review?.kind === 'review' && review.card === 'read' && review.answer === 'got' ? 1 : 0),
      firstTries: current.firstTries + (review?.kind === 'review' && review.first ? 1 : 0),
      firstTriesGot: current.firstTriesGot + (review?.kind === 'review' && review.first && review.answer === 'got' ? 1 : 0),
    }))
  }

  /** Skips or restores words, once that is saved; an open session goes on without the skipped ones. */
  const changeSkips: OnSkip = async (words, skip) => {
    const changes: UnrecordedEvent[] = words.flatMap((word): UnrecordedEvent[] => {
      const target = { word: word.simplified, pinyin: word.pinyin }
      const skips = state.skipped.get(wordKey(word.simplified, word.pinyin))
      if (skip) return skips ? [] : [{ kind: 'skip', ...target }]
      return skips ? [{ kind: 'restore', ...target, skips }] : []
    })
    if (changes.length === 0) return true
    try {
      if (!saver.current) return false
      const next = await saver.current.recordNow(changes)
      const after = replay!(journalEvents(next), next.mode).state
      if (skip) setSession((current) => {
        if (!current) return null
        const skipped = new Map([...(current.skipped ?? []), ...after.skipped])
        return withoutSkipped({ ...current, skipped }, { ...after, skipped }, data)
      })
      return true
    } catch {
      return false
    }
  }
  const onSkip = role === 'writer' && mode === 'new' ? changeSkips : null

  const start = (mode: SessionMode) => {
    if (role !== 'writer' || (open && open.mode !== mode)) return
    const now = Date.now()
    if (!open) {
      const plan = startSession(state, data, now, DEFAULT_SETTINGS, exposureAt(replayed.log, now), mode)
      if (plan.queue.length === 0) return false
      setTally(EMPTY_TALLY)
      setNotice(null)
      setSession({ ...plan, skipped: state.skipped })
    }
    openPage({ page: 'practice' })
    return true
  }

  const sessionCount = open ? sessionProgress(tally.cards, open) : null
  const endSession = () => {
    setSession(null)
    window.scrollTo(0, 0)
  }

  if (open && sessionCount) {
    const practiceState = { ...state, skipped: open.skipped ?? state.skipped }
    const item = open.queue[0]
    const key =
      item.type === 'lesson' || item.type === 'introduction'
        ? `${item.type}-${item.lesson}`
        : item.type === 'choose'
          ? `choose-${item.character}-${item.pinyin}-${tally.cards}`
          : `${item.type}-${item.word}-${tally.cards}`
    const checkPreview = () => !repeatsAnswer(state, data, item) && (evidenceGap(Date.now()) || previewedAnswer(item, data, includePreviews({ words: new Set(), readings: new Set() }, Date.now())))
    const onDone = (newEvents: UnstampedEvent[], result: Grade | 'lesson') => answer(item, newEvents, result)
    practice = (
      <SessionPage key={key} saveError={saveError} onRetry={retrySave} onEnd={endSession}>
        {item.type === 'introduction' ? (
          <IntroductionCard lesson={withoutSkippedExamples(data.lessonsByNumber.get(item.lesson)!, practiceState, data)} readings={item.readings} data={data} onDone={onDone} />
        ) : item.type === 'lesson' ? (
          <LessonCard
            lesson={withoutSkippedExamples(data.lessonsByNumber.get(item.lesson)!, practiceState, data)}
            data={data}
            onDone={onDone}
            checkPrimed={word => evidenceGap(Date.now()) || isExposed(word, includePreviews({ words: new Set(), readings: new Set() }, Date.now(), 'lesson'))}
            onReveal={() => rememberReveal(data, { word: data.words.get(data.lessonsByNumber.get(item.lesson)!.word)!, shows: 'reading' })}
          />
        ) : item.type === 'read' ? (
          <ReadCard
            word={data.words.get(item.word)!}
            first={item.first}
            checkPrimed={() => isPrimedAttempt(state, item, data, exposureAt(replayed.log, Date.now())) || (evidenceGap(Date.now()) && !repeatsAnswer(state, data, item))}
            onReveal={() => rememberReveal(data, { word: data.words.get(item.word)!, shows: 'reading' })}
            askVocabulary={asksVocabulary(state, data, item)}
            onDone={onDone}
          />
        ) : item.type === 'choose' ? (
          <ChoiceCard checkPreview={checkPreview} onReveal={({ character, pinyin }) => rememberReveal(data, { character, pinyin })} makeQuestion={() => choiceQuestion(practiceState, data, item.character, item.pinyin)} onDone={onDone} />
        ) : (
          <MeaningCard checkPreview={checkPreview} onReveal={() => rememberReveal(data, { word: data.words.get(item.word)!, shows: 'meaning' })} word={data.words.get(item.word)!} onDone={onDone} />
        )}
      </SessionPage>
    )
    if (route.page === 'practice') {
      const activity = activityOf(item)
      const done = activity === 'learning' ? tally.learning : tally.cards - tally.learning
      const total = done + open.queue.filter(queued => activityOf(queued) === activity).length
      return frame(null, {
        session: (
          <SessionHeader activity={activity} done={done} total={total}>
            <EndSession onEnd={endSession} />
          </SessionHeader>
        ),
      })
    }
  }

  if (route.page !== 'home' && route.page !== 'practice') {
    return frame(
      route.page === 'progress' ? (
        <Breakdown key={href(route)} data={data} state={state} route={route} />
      ) : route.page === 'search' ? (
        <SearchPage data={data} redirects={redirects} query={route.query} />
      ) : route.page === 'word' ? (
        <WordPage key={route.word} data={data} state={state} word={route.word} onSkip={onSkip} />
      ) : route.page === 'character' ? (
        <CharacterPage key={route.character} data={data} character={route.character} />
      ) : route.page === 'about' ? (
        <AboutPage />
      ) : route.page === 'sources' ? (
        <SourcesPage />
      ) : route.page === 'skipped' ? (
        <SkippedPage data={data} state={state} onSkip={onSkip} />
      ) : route.page === 'settings' ? (
        <SettingsPage preferences={preferences} onPreferences={setPreferences} />
      ) : role !== 'writer' ? (
        <div className="page">
          <OtherTab role={role} />
        </div>
      ) : route.page === 'import' ? (
        mode === 'old' ? (
          <NotMoved problem={journal.problem ?? ''} />
        ) : (
          <ImportPage data={data} state={state} store={store} onImport={async (plan: ImportPlan, how) => {
            const replaced = previewHistory()
            await saver.current!.importFile(plan, how)
            setNotice(null)
            clearDraft()
            // Combined with progress here, it is still the same learner: answers just seen still count.
            // Otherwise the old cues go; any already made under the new history stay.
            if (how === 'combine' && plan.relation !== 'empty') continuePreviews(replaced)
            else clearPreviews(replaced)
            setSession(null)
          }} />
        )
      ) : (
        <PlacementPage
          key={journal.historyKey}
          onSkip={onSkip && ((words) => onSkip(words, true))}
          paused={open?.mode}
          onPractice={() => {
            if (!start(open?.mode ?? 'guided')) openPage(HOME)
          }}
          data={data}
          state={state}
          checkPrimed={(word, seed) => evidenceGap(Date.now()) || isExposed(word, exposureAt(replayed.log, Date.now(), seed))}
          onPlace={(newEvents) => {
            if (!record(newEvents)) return false
            setSession(null)
            return true
          }}
        />
      ),
      { top: route.page !== 'placement' && open && sessionCount && <ResumeBar mode={open.mode} {...sessionCount} /> },
    )
  }

  return frame(
    <Home
      data={data}
      state={state}
      log={replayed.log}
      mode={mode}
      problem={journal.problem}
      missing={replayed.missing.length}
      role={role}
      notice={notice}
      paused={open}
      tally={session && !open ? tally : null}
      saveError={saveError}
      onRetry={retrySave}
      onStart={start}
      onDownload={() => downloadText(store.exportText(journal.pending), 'huiyi-progress.json', 'application/json')}
      onReset={async () => {
        if (role !== 'writer' || !saver.current) return
        const replaced = previewHistory()
        try {
          await saver.current.reset()
        } catch {
          setNotice('app.resetError')
          return
        }
        setNotice(null)
        clearPreviews(replaced)
        clearDraft()
        setSession(null)
      }}
    />,
  )
}

/** A lesson in; it without the example words the learner skipped. */
function withoutSkippedExamples(lesson: Lesson, state: LearnerState, data: AppData): Lesson {
  if (state.skipped.size === 0) return lesson
  const keep = (name: string) => {
    const word = data.words.get(name)
    return !word || !isSkipped(state, word)
  }
  return { ...lesson, say_it_in: lesson.say_it_in.map((group) => ({ ...group, words: group.words.filter(keep) })) }
}

/** Importing needs the newer storage. */
function NotMoved({ problem }: { problem: string }) {
  const { t } = useText()
  return <div className="page"><h1 className="page-title">{t('tools.import')}</h1><p className="note">{t('app.notMoved', { message: problem })}</p></div>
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

/** The session's workspace: any save error above the card; Esc ends the session. */
function SessionPage({ saveError, onRetry, onEnd, children }: { saveError: string | null; onRetry: () => void; onEnd: () => void; children: ReactNode }) {
  useShortcut(ESCAPE, onEnd)
  useLayoutEffect(() => {
    // A long answer or an expanded dictionary may have scrolled the prompt offscreen.
    window.scrollTo(0, 0)
    document.getElementById('main')?.focus({ preventScroll: true })
  }, [])
  return (
    <div className="page session">
      {saveError && <SaveError message={saveError} onRetry={onRetry} />}
      {children}
    </div>
  )
}

function EndSession({ onEnd }: { onEnd: () => void }) {
  const { t } = useText()
  return (
    <button type="button" className="quiet-button session-end" onClick={onEnd}>
      <Icon name="cross" size={18} />
      <span>{t('session.end')}</span>
      <Keycap name={ESCAPE.label} decorative />
    </button>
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
