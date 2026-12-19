import { useEffect } from 'react'
import { OtherTab, SaveError } from './components.tsx'
import { useText } from './i18n.tsx'
import { Icon, type IconName } from './icons.tsx'
import { Keycap } from './keycaps.tsx'
import { ENTER, key, PRIMARY, useShortcut } from './keys.ts'
import type { MessageKey } from './messages.ts'
import { EXPOSURE_WINDOW_MS, recentExposure } from './model/exposure.ts'
import type { Role } from './model/journal.ts'
import type { LearnerEvent, LearnerState } from './model/learner.ts'
import { activityOf, DEFAULT_SETTINGS, progress, startSession, type Session, type SessionMode } from './model/session.ts'
import type { AppData } from './model/types.ts'
import { includePreviews } from './previewExposure.ts'
import { href, navigate } from './route.ts'

const SEARCH_KEY = key('/')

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

const FIGURES: { label: MessageKey; icon: IconName; value: (figures: ReturnType<typeof progress>) => number }[] = [
  { label: 'progress.readingsIntroduced', icon: 'sparkle', value: (figures) => figures.readingsIntroduced },
  { label: 'progress.readingsRecognized', icon: 'target', value: (figures) => figures.readingsRecognized },
  { label: 'progress.wordsIntroduced', icon: 'layers', value: (figures) => figures.wordsIntroduced },
  { label: 'progress.wordsMastered', icon: 'check', value: (figures) => figures.wordsMastered },
  { label: 'progress.newVocabulary', icon: 'speech', value: (figures) => figures.newVocabulary },
]

/** Why a button is off because the other kind of session is paused: shown on the page, not only announced. */
function blockedByPause(reason: MessageKey | null): boolean {
  return reason === 'home.finishPractice' || reason === 'home.finishReview'
}

function HomeAction({ mode, resume, reason, onStart }: {
  mode: SessionMode
  resume: boolean
  reason: MessageKey | null
  onStart: (mode: SessionMode) => void
}) {
  const { t, s } = useText()
  const guided = mode === 'guided'
  const label = guided ? (resume ? 'home.resume' : 'home.start') : (resume ? 'home.resumeReview' : 'home.review')
  const reasonId = `home-${mode}-reason`
  return (
    <>
      <button type="button" className={guided ? 'home-action cta' : 'home-action review-action'}
        disabled={!!reason} aria-describedby={reason ? reasonId : undefined} title={reason ? s(reason) : undefined}
        onClick={() => onStart(mode)}>
        <span>{t(label)}</span>
        {!reason && <Keycap name={guided ? PRIMARY.label : ENTER.label} decorative />}
        <Icon name="forward" />
      </button>
      {reason && !blockedByPause(reason) && <span id={reasonId} hidden>{s(reason)}</span>}
    </>
  )
}

const MINUTE = 60_000

export function Home({
  data,
  state,
  events,
  log,
  role,
  notice,
  tally,
  paused,
  saveError,
  onStart,
  onReset,
}: {
  data: AppData
  state: LearnerState
  events: LearnerEvent[]
  log: LearnerEvent[]
  role: Role
  notice: Notice | null
  paused: Session | null
  tally: Tally | null
  saveError: string | null
  onStart: (mode: SessionMode) => void
  onReset: () => void
}) {
  const { t, s } = useText()
  const now = Date.now()
  const figures = progress(state, data, now)
  const exposure = includePreviews(recentExposure(log, data, now), now)
  const plan = startSession(state, data, now, DEFAULT_SETTINGS, exposure)
  const guided = paused?.mode === 'guided' ? paused : plan
  const lessonsToday = guided.queue.filter(item => item.type === 'lesson').length
  const reviewsToday = figures.dueNow
  const held = plan.held ?? 0
  const plannedReviews = plan.queue.filter(item => activityOf(item) === 'review').length
  const waiting = Math.max(0, reviewsToday - held - plannedReviews)
  const writer = role === 'writer'
  const practiceReason = paused?.mode === 'review' ? 'home.finishReview' : !guided.queue.length ? 'home.noPractice' : null
  const reviewReason = paused?.mode === 'guided' ? 'home.finishPractice'
    : !paused && plannedReviews === 0 ? 'home.noReviews' : null
  useEffect(() => {
    if (tally) window.scrollTo(0, 0)
  }, [tally])
  useShortcut(PRIMARY, () => onStart('guided'), writer && !practiceReason)
  useShortcut(ENTER, () => onStart('review'), writer && !reviewReason)
  const download = () => {
    const blob = new Blob([JSON.stringify(events, null, 1)], { type: 'application/json' })
    const link = document.createElement('a')
    const url = URL.createObjectURL(blob)
    link.href = url
    link.download = 'huiyi-progress.json'
    link.click()
    // Let the browser start reading the download before releasing its copy.
    window.setTimeout(() => URL.revokeObjectURL(url), MINUTE)
  }
  useShortcut(SEARCH_KEY, () => navigate({ page: 'search', query: '' }))
  const lessonsPercent = figures.lessonsTotal ? (figures.lessonsDone / figures.lessonsTotal) * 100 : 0
  return (
    <div className="page home">
      {saveError && <SaveError message={saveError} />}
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
          {!writer ? (
            <OtherTab role={role} />
          ) : (
            <>
              {figures.lessonsDone === 0 && <p className="welcome-guide">{t('home.guide')}</p>}
              <p className="today">
                {t('home.lessons', { lessons: lessonsToday })} · {t('home.reviews', { reviews: reviewsToday })}
                {waiting > 0 && t('home.waiting', { waiting })}
              </p>
              <div className="home-actions">
                <HomeAction mode="guided" resume={paused?.mode === 'guided'} reason={practiceReason} onStart={onStart} />
                <HomeAction mode="review" resume={paused?.mode === 'review'} reason={reviewReason} onStart={onStart} />
              </div>
              {blockedByPause(practiceReason) && <p className="note home-reason" id="home-guided-reason">{t(practiceReason!)}</p>}
              {blockedByPause(reviewReason) && <p className="note home-reason" id="home-review-reason">{t(reviewReason!)}</p>}
              {!paused && !plan.queue.length && !held && <p className="note">{t('home.done')}</p>}
            </>
          )}
          {writer && held > 0 && (
            <p className="note" data-testid="held">
              {t('home.held', { count: held, minutes: EXPOSURE_WINDOW_MS / 60_000 })}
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
      <section className="progress" data-testid="progress" aria-labelledby="progress-title">
        <div className="section-head">
          <h2 id="progress-title">{t('progress.title')}</h2>
        </div>
        <dl>
          <div className="stat stat-lead">
            <dt>
              <span className="tile" aria-hidden="true">
                <Icon name="book" size={20} />
              </span>
              <span>{t('progress.lessonsDone')}</span>
            </dt>
            <dd>
              {t('progress.of', { done: figures.lessonsDone, total: figures.lessonsTotal })}
              <span className="meter" aria-hidden="true">
                <span style={{ inlineSize: `${lessonsPercent}%` }} />
              </span>
            </dd>
          </div>
          {FIGURES.map((figure) => (
            <div className="stat" key={figure.label}>
              <dt>
                <span className="tile" aria-hidden="true">
                  <Icon name={figure.icon} size={20} />
                </span>
                <span>{t(figure.label)}</span>
              </dt>
              <dd>{figure.value(figures)}</dd>
            </div>
          ))}
        </dl>
        <p className="note">{t('progress.note')}</p>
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
          <button type="button" className="button" onClick={download}>
            <Icon name="download" size={16} />
            {t('tools.download')}
          </button>
          {writer && (
            <button
              type="button"
              className="button danger"
              onClick={() => {
                if (window.confirm(s('tools.confirmReset'))) onReset()
              }}
            >
              <Icon name="reset" size={16} />
              {t('tools.reset')}
            </button>
          )}
        </div>
      </section>
      <p className="credits">
        {t('footer.credits')} <a href={href({ page: 'sources' })}>{t('footer.licenses')}</a>
      </p>
    </div>
  )
}
