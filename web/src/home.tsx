import { useEffect, useMemo, useState, type MouseEvent } from 'react'
import { ignorePointerBriefly } from './careful.ts'
import { OtherTab, SaveError } from './components.tsx'
import { useText } from './i18n.tsx'
import { Icon, type IconName } from './icons.tsx'
import { Keycap } from './keycaps.tsx'
import { ENTER, key, PRIMARY, useShortcut } from './keys.ts'
import type { MessageKey } from './messages.ts'
import { EXPOSURE_WINDOW_MS, recentExposure } from './model/exposure.ts'
import type { Role } from './model/journal.ts'
import type { LearnerEvent, LearnerState } from './model/learner.ts'
import { activityOf, DEFAULT_SETTINGS, heardSession, progress, startSession, type HeardWord, type Session, type SessionMode } from './model/session.ts'
import { readingSummary } from './model/canRead.ts'
import { skippedWords } from './model/skips.ts'
import type { AppData } from './model/types.ts'
import { includePreviews, onPreviewsChanged } from './previewExposure.ts'
import { href, navigate, type Topic } from './route.ts'

const SEARCH_KEY = key('/')
const HEARD_KEY = key('R')

export type Notice = MessageKey | { message: string }

export interface Tally {
  learning: number
  cards: number
  lessons: number
  reads: number
  readsGot: number
  firstTries: number
  firstTriesGot: number
}

const FIGURES: { topic: Topic; icon: IconName }[] = [
  { topic: 'lessonsDone', icon: 'book' },
  { topic: 'readingsIntroduced', icon: 'sparkle' },
  { topic: 'readingsRecognized', icon: 'target' },
  { topic: 'wordsIntroduced', icon: 'layers' },
  { topic: 'wordsMastered', icon: 'check' },
  { topic: 'newVocabulary', icon: 'speech' },
]

/** Why a button is off because the other kind of session is paused: shown on the page, not only announced. */
function blockedByPause(reason: MessageKey | null): boolean {
  return reason === 'home.finishPractice' || reason === 'home.finishReview' || reason === 'heard.finish'
}

const ACTIONS: Record<SessionMode, { className: string; start: MessageKey; resume: MessageKey; keycap: string }> = {
  guided: { className: 'home-action cta', start: 'home.start', resume: 'home.resume', keycap: PRIMARY.label },
  review: { className: 'home-action review-action', start: 'home.review', resume: 'home.resumeReview', keycap: ENTER.label },
  heard: { className: 'home-action heard-action', start: 'heard.start', resume: 'heard.resume', keycap: HEARD_KEY.label },
}

function HomeAction({ mode, resume, reason, count, onStart }: {
  mode: SessionMode
  count?: number
  resume: boolean
  reason: MessageKey | null
  onStart: (mode: SessionMode) => void
}) {
  const { t, s } = useText()
  const action = ACTIONS[mode]
  const label = resume ? action.resume : action.start
  const reasonId = `home-${mode}-reason`
  // The word reading's reasons are always printed below the buttons, with their numbers.
  const isPrinted = mode === 'heard' || blockedByPause(reason)
  return (
    <>
      <button type="button" className={action.className}
        disabled={!!reason} aria-describedby={reason ? reasonId : undefined} title={reason && mode !== 'heard' ? s(reason) : undefined}
        onClick={(event) => {
          // The card appears under this button: the second tap of a double tap must not use it.
          if (event.detail > 0) ignorePointerBriefly()
          onStart(mode)
        }}>
        <span>{t(label)}{count !== undefined && count > 0 && !resume && <span className="action-count"> · {count}</span>}</span>
        {!reason && <Keycap name={action.keycap} decorative />}
        <Icon name="forward" />
      </button>
      {reason && !isPrinted && <span id={reasonId} hidden>{s(reason)}</span>}
    </>
  )
}

const MINUTE = 60_000

/** A second tap must not use what the next page puts under it. */
const onLeaveForWords = (event: MouseEvent) => { if (event.detail > 0) ignorePointerBriefly() }

function NextReview({ remaining }: { remaining: number }) {
  const { t } = useText()
  const total = Math.ceil(remaining / MINUTE)
  const days = Math.floor(total / 1440)
  const hours = Math.floor(total / 60) % 24
  const minutes = total % 60
  const time = (
    <span className="review-time">
      {days > 0 && t('home.days', { count: days })}
      {days > 0 && hours > 0 && ' '}
      {hours > 0 && t('home.hours', { count: hours })}
      {total >= 60 && minutes > 0 && ' '}
      {minutes > 0 && t('home.minutes', { count: minutes })}
    </span>
  )
  return <span className="next-review">{t('home.nextReview', { time })}</span>
}

export function Home({
  data,
  state,
  log,
  mode,
  problem,
  missing,
  role,
  notice,
  tally,
  paused,
  saveError,
  onRetry,
  onStart,
  onDownload,
  onReset,
  savedReports,
  resetBlocked,
  known,
}: {
  data: AppData
  state: LearnerState
  log: LearnerEvent[]
  mode: 'old' | 'new'
  problem: string | null // why progress is not saved where it should be
  missing: number // events known to be missing
  role: Role
  notice: Notice | null
  paused: Session | null
  tally: Tally | null
  saveError: string | null
  onStart: (mode: SessionMode) => void
  onRetry: () => void
  onDownload: () => void
  onReset: () => void
  savedReports: number
  resetBlocked: MessageKey | null
  /** "Words you know by ear", once the word list has loaded: how many words are marked, and whether any is answered. */
  known?: { count: number; isAnswered: boolean; words: HeardWord[] }
}) {
  const { t, s } = useText()
  // Due times and the pronunciation exposure window can pass with Home open.
  const [, refresh] = useState(0)
  const now = Date.now()
  const figures = progress(state, data, now)
  const skipped = useMemo(() => skippedWords(state, data).length, [state, data])
  // Fixed when Home opens: a list or an answer arriving later moves nothing under a finger.
  const [isListed] = useState(!!known)
  const [isOffered] = useState(!!known && !known.isAnswered)
  const [isNewHere] = useState(log.length === 0 && missing === 0 && savedReports === 0)
  const remaining = figures.nextDueAt === null ? null : figures.nextDueAt - now
  useEffect(() => {
    const update = () => refresh(n => n + 1)
    // Align ticks to the countdown so the final tick lands on the due time.
    const delay = remaining === null ? MINUTE : remaining % MINUTE || MINUTE
    const timer = window.setTimeout(update, delay)
    window.addEventListener('focus', update)
    const stopWatching = onPreviewsChanged(update) // another tab showed an answer
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('focus', update)
      stopWatching()
    }
  }, [now, remaining])
  const exposure = includePreviews(recentExposure(log, data, now), now)
  const plan = startSession(state, data, now, DEFAULT_SETTINGS, exposure)
  const guided = paused?.mode === 'guided' ? paused : plan
  const lessonsToday = guided.queue.filter(item => item.type === 'lesson' || item.type === 'introduction').length
  const wordsToTry = guided.queue.filter(item => item.type === 'read' && item.first).length
  const reviewsToday = figures.dueNow
  const held = plan.held ?? 0
  const plannedReviews = plan.queue.filter(item => activityOf(item) === 'review').length
  const waiting = Math.max(0, reviewsToday - held - plannedReviews)
  const writer = role === 'writer'
  const practiceReason = paused?.mode === 'review' ? 'home.finishReview' : paused?.mode === 'heard' ? 'heard.finish' : !guided.queue.length ? 'home.noPractice' : null
  const reviewReason = paused?.mode === 'guided' ? 'home.finishPractice' : paused?.mode === 'heard' ? 'heard.finish'
    : !paused && plannedReviews === 0 ? 'home.noReviews' : null
  // The third action, for words known by ear. Whether it is there is fixed when Home opens, like their row.
  const [isHeardListed] = useState(!!known && known.count > 0)
  const isHeardShown = isHeardListed && !!known && known.count > 0
  const heard = isHeardShown ? heardSession(state, data, now, exposure, known.words) : null
  const heardPaused = paused?.mode === 'heard'
  const heardReason = paused && !heardPaused ? 'heard.blocked' : !heardPaused && !heard?.queue.length ? (heard?.held ? 'heard.ready' : 'heard.none') : null
  // The first minute at which a held word is free again.
  let readyIn = 0
  if (isHeardShown && heardReason === 'heard.ready') {
    do readyIn++
    while (readyIn < EXPOSURE_WINDOW_MS / MINUTE && !heardSession(state, data, now + readyIn * MINUTE,
      includePreviews(recentExposure(log, data, now + readyIn * MINUTE), now + readyIn * MINUTE), known.words).queue.length)
  }
  const summary = known && readingSummary(state, log, known.words, word => data.words.get(word)?.pinyin)
  useEffect(() => {
    if (tally) window.scrollTo(0, 0)
  }, [tally])
  useShortcut(PRIMARY, () => onStart('guided'), writer && !practiceReason)
  useShortcut(ENTER, () => onStart('review'), writer && !reviewReason)
  useShortcut(HEARD_KEY, () => onStart('heard'), writer && isHeardShown && !heardReason)
  useShortcut(SEARCH_KEY, () => navigate({ page: 'search', query: '' }))
  const lessonsPercent = figures.lessonsTotal ? (figures.lessonsDone / figures.lessonsTotal) * 100 : 0
  return (
    <div className="page home">
      {saveError && <SaveError message={saveError} onRetry={onRetry} />}
      {missing > 0 && <p className="error" role="alert">{t('app.missing', { count: missing })}</p>}
      {notice && (
        <p className="error" role="alert">
          {typeof notice === 'string' ? t(notice) : notice.message}
        </p>
      )}
      {tally && tally.cards > 0 && (
        <section className="summary" aria-live="polite" data-testid="summary" aria-labelledby="summary-title">
          <span className="tile success" aria-hidden="true">
            <Icon name="check" size={20} />
          </span>
          <div>
            <h2 id="summary-title">{t('summary.title')}</h2>
            <p>
              {tally.reads > 0
                ? t('summary.line', { lessons: tally.lessons, got: tally.readsGot, reads: tally.reads })
                : t('summary.cards', { cards: tally.cards })}
              {tally.firstTries > 0 && t('summary.first', { got: tally.firstTriesGot, tries: tally.firstTries })}
            </p>
          </div>
        </section>
      )}
      <section className="welcome" aria-labelledby="welcome-title">
        <div className="welcome-art" aria-hidden="true" />
        <div className="welcome-copy">
          <p className="eyebrow">{t('home.eyebrow')}</p>
          <h1 id="welcome-title">{figures.lessonsDone === 0 ? t('home.welcomeNew') : t('home.welcomeReturning')}</h1>
          {isNewHere && <p className="welcome-purpose" data-testid="purpose">{t('home.purpose')}</p>}
          {!writer ? (
            <OtherTab role={role} />
          ) : (
            <>
              {figures.lessonsDone === 0 && <p className="welcome-guide">{t('home.guide')}</p>}
              <p className="today">
                {lessonsToday > 0 && <>{t('home.lessons', { lessons: lessonsToday })} · </>}
                {wordsToTry > 0 && <>{t('home.newWords', { words: wordsToTry })} · </>}
                {reviewsToday === 0 && remaining !== null
                  ? <NextReview remaining={remaining} />
                  : t('home.reviews', { reviews: reviewsToday })}
                {waiting > 0 && t('home.waiting', { waiting })}
              </p>
              <div className="home-actions">
                <HomeAction mode="guided" resume={paused?.mode === 'guided'} reason={practiceReason} onStart={onStart} />
                <HomeAction mode="review" resume={paused?.mode === 'review'} reason={reviewReason} onStart={onStart} />
                {isHeardShown && <HomeAction mode="heard" resume={heardPaused} reason={heardReason} count={heard?.queue.length} onStart={onStart} />}
              </div>
              {blockedByPause(practiceReason) && <p className="note home-reason" id="home-guided-reason">{t(practiceReason!)}</p>}
              {blockedByPause(reviewReason) && <p className="note home-reason" id="home-review-reason">{t(reviewReason!)}</p>}
              {isHeardShown && heardReason === 'heard.blocked' && <p className="note home-reason" id="home-heard-reason">{t(heardReason)}</p>}
              {isHeardShown && heardReason === 'heard.ready' && <p className="note" id="home-heard-reason" data-testid="heard-ready">{t(heardReason, { minutes: readyIn })}</p>}
              {isHeardShown && heardReason === 'heard.none' && (
                <p className="note" id="home-heard-reason" data-testid="heard-none">
                  {t(heardReason)} <a href={href({ page: 'familiar' })} onClick={onLeaveForWords}>{t('heard.mark')}</a>
                </p>
              )}
              {!paused && !plan.queue.length && !held && <p className="note">{t('home.done')}</p>}
            </>
          )}
          {writer && held > 0 && (
            <p className="note" data-testid="held">
              {t(plan.heldAnswers ? 'home.heldAnswers' : 'home.held', { count: held, minutes: EXPOSURE_WINDOW_MS / 60_000 })}
            </p>
          )}
        </div>
      </section>
      {writer && figures.lessonsDone === 0 && (
        <section className="placement-offer">
          <span className="tile warm" aria-hidden="true">
            <Icon name="skip" size={20} />
          </span>
          <p>{t('placement.offer')}</p>
          <a className="button" href={href({ page: 'placement' })}>
            {t('placement.offerLink')}
          </a>
        </section>
      )}
      {writer && isOffered && (
        <section className="placement-offer">
          <span className="tile warm" aria-hidden="true">
            <Icon name="speech" size={20} />
          </span>
          <p>{t('known.offer')}</p>
          <a className="button" href={href({ page: 'familiar' })} onClick={onLeaveForWords}>
            {t('known.offerLink')}
          </a>
        </section>
      )}
      <section className="progress" data-testid="progress" aria-labelledby="progress-title">
        <div className="section-head">
          <h2 id="progress-title">{t('progress.title')}</h2>
        </div>
        <dl>
          {FIGURES.map(({ topic, icon }) => (
            <div className={topic === 'lessonsDone' ? 'stat stat-lead' : 'stat'} key={topic}>
              <dt>
                <span className="tile" aria-hidden="true"><Icon name={icon} size={20} /></span>
                <a href={href({ page: 'progress', topic })} id={topic} aria-labelledby={`${topic} ${topic}-count`}>
                  {t(`progress.${topic}`)}
                </a>
              </dt>
              <dd id={`${topic}-count`}>
                {topic === 'lessonsDone' ? (
                  <>
                    {t('progress.of', { done: figures.lessonsDone, total: figures.lessonsTotal })}
                    <span className="meter" aria-hidden="true">
                      <span style={{ inlineSize: `${lessonsPercent}%` }} />
                    </span>
                  </>
                ) : figures[topic]}
              </dd>
            </div>
          ))}
          {isListed && known && (
            <div className="stat stat-known">
              <dt>
                <span className="tile" aria-hidden="true"><Icon name="speech" size={20} /></span>
                <a href={href({ page: 'known' })} id="known" aria-labelledby="known known-count" onClick={onLeaveForWords}>
                  {t('familiar.title')}
                </a>
              </dt>
              <dd id="known-count">{known.count}</dd>
              {summary && summary.total > 0 && <dd className="can-read" data-testid="can-read">{t('canRead.sentence', { got: summary.readable, total: summary.total })}</dd>}
            </div>
          )}
          <div className="stat">
            <dt>
              <span className="tile" aria-hidden="true"><Icon name="skip" size={20} /></span>
              <a id="skipped" href={href({ page: 'skipped' })} aria-label={s('tools.skipped', { count: skipped })}>
                {t('skipped.title')}
              </a>
            </dt>
            <dd id="skipped-count">{skipped}</dd>
          </div>
        </dl>
      </section>
      <section className="tools" aria-labelledby="tools-title">
        <div className="section-head">
          <h2 id="tools-title">{t('tools.title')}</h2>
        </div>
        <div className="tool-row">
          {writer && figures.lessonsDone > 0 && (
            <a className="button" href={href({ page: 'placement' })}>
              <Icon name="skip" size={16} />
              {t('tools.placement')}
            </a>
          )}
          <button type="button" className="button" onClick={onDownload}>
            <Icon name="download" size={16} />
            {t('tools.download')}
          </button>
          {writer && mode === 'new' && (
            <a className="button" href={href({ page: 'import' })}>
              <Icon name="upload" size={16} />
              {t('tools.import')}
            </a>
          )}
          {writer && (
            <button
              type="button"
              className="button danger"
              disabled={!!resetBlocked}
              aria-describedby={resetBlocked ? 'reset-recovery-reason' : undefined}
              onClick={() => {
                if (window.confirm(savedReports > 0 ? s('familiarity.reset', { count: savedReports }) : s('tools.confirmReset'))) onReset()
              }}
            >
              <Icon name="reset" size={16} />
              {t('tools.reset')}
            </button>
          )}
        </div>
        {resetBlocked && <p className="note" id="reset-recovery-reason">{t(resetBlocked)}</p>}
        {savedReports > 0 && <p className="note">{t('recovery.older')}</p>}
        {problem && <p className="note" data-testid="storage-note">{t(mode === 'old' ? 'app.notMoved' : 'app.notMovedBack', { message: problem })}</p>}
      </section>
      <p className="credits">
        {t('footer.credits')} <a href={href({ page: 'sources' })}>{t('footer.licenses')}</a>
      </p>
    </div>
  )
}
