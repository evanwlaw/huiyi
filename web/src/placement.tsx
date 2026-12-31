// The placement page (#/placement): the learner taps the words they can
// read, a sample of those comes back as pinyin questions, and the words that
// hold up are placed (model/placement.ts).

import { useLayoutEffect, useMemo, useState } from 'react'
import { CardHeader, cardFamily, Choices, ReadingContext, SessionHeader, useShownRecord, WordHanzi } from './components.tsx'
import { useFeedbackSubject } from './feedback/feedback.tsx'
import { hanSet, useAssessmentGuard, useText } from './i18n.tsx'
import { Controls } from './controls.tsx'
import type { LearnerState, UnstampedEvent } from './model/learner.ts'
import {
  nextScreen,
  pickChecks,
  placementEvents,
  placementSeed,
  startSweep,
  type Screen,
} from './model/placement.ts'
import type { AppData, LessonWord } from './model/types.ts'
import { Icon } from './icons.tsx'
import type { SessionMode } from './model/session.ts'
import { Page } from './pages.tsx'
import { PlacementResults } from './placementResults.tsx'
import { answerCheck, clearDraft, gridAt, newDraft, optionsFor, placementResult, poolKey, restoreDraft, saveDraft, type Draft } from './placementDraft.ts'
import { rememberCheck } from './previewExposure.ts'

interface PlacementProps {
  paused?: SessionMode
  onPractice: () => void
  data: AppData
  state: LearnerState
  onPlace: (events: UnstampedEvent[]) => boolean
  /** Skips the words; false if that could not be saved. Null while progress is saved the earlier way, which holds no skips: then the check is the only way. */
  onSkip: ((words: LessonWord[]) => Promise<boolean>) | null
  checkPrimed: (word: LessonWord, seed: number) => boolean
}

export function PlacementPage(props: PlacementProps) {
  const { data, state } = props
  const pool = useMemo(() => poolKey(data, state), [data, state])
  const [placed, setPlaced] = useState<{ count: number; how: 'placed' | 'skipped' } | null>(null)
  const { t } = useText()
  return (
    <Page>
      {placed === null ? (
        <PlacementFlow key={pool} {...props} pool={pool} onDone={setPlaced} />
      ) : (
        <section data-testid="placement" data-stage="done">
          <h1 className="page-title">{t('placement.results')}</h1>
          <p>{t(placed.how === 'placed' ? 'placement.done' : 'placement.skipped', { count: placed.count })}</p>
          {placed.how === 'skipped' && <p><a className="button" href="#/skipped">{t('skipped.title')}</a></p>}
          <p><a className="button primary" href="#/">{t('nav.home')}</a></p>
        </section>
      )}
    </Page>
  )
}

function PlacementFlow({ data, state, pool, paused, onPractice, checkPrimed, onPlace, onSkip, onDone }: PlacementProps & {
  pool: number
  onDone: (done: { count: number; how: 'placed' | 'skipped' }) => void
}) {
  const { t } = useText()
  const [draft, setDraft] = useState(() => restoreDraft(pool, data, state) ?? newDraft(placementSeed(String(Date.now()))))
  const [unsaved, setUnsaved] = useState(false)
  const { stage, page, seed, taps, cursor, answers } = draft
  const initial = useMemo(() => startSweep(data, state, seed), [data, state, seed])
  const grid = gridAt(initial, draft)
  const sweep = grid?.sweep ?? initial
  const checks = pickChecks(sweep, seed)
  const lesson = checks[cursor]
  const change = (patch: Partial<Draft>) => {
    const next = { ...draft, ...patch }
    setUnsaved(!saveDraft(pool, next))
    setDraft(next)
  }
  const finish = () => change({ stage: !checks.length ? 'result' : onSkip ? 'choose' : 'check', cursor: 0 })
  const edit = () => change({ stage: 'sweep', cursor: 0 })
  const back = () => {
    if (stage === 'sweep') change(page ? { page: page - 1 } : { stage: 'intro' })
    else if (stage === 'result' && checks.length) change({ stage: 'check', cursor: checks.length - 1 })
    else if (stage === 'check' && cursor) change({ cursor: cursor - 1 })
    else if (stage === 'check' && onSkip) change({ stage: 'choose' })
    else if (grid) edit()
    else change({ stage: 'intro' })
  }
  const active = stage === 'check' || stage === 'result'
  const empty = stage === 'result' && !sweep.tapped.length
  useLayoutEffect(() => {
    window.scrollTo(0, 0)
    document.getElementById('main')?.focus({ preventScroll: true })
  }, [stage, page, cursor])
  const resume = paused && (
    <a className="quiet-button session-end" href="#/practice" data-testid="resume-session">
      <Icon name="back" />
      {t(paused === 'review' ? 'home.resumeReview' : paused === 'heard' ? 'heard.resume' : 'session.resume')}
    </a>
  )
  return (
    <div data-testid="placement" data-stage={stage} className={active ? 'studying placement-study' : undefined}>
      {active ? (
        <SessionHeader activity="check" done={stage === 'result' ? checks.length : cursor} total={checks.length}>
          {resume || <a className="quiet-button session-end" href="#/"><Icon name="back" />{t('nav.home')}</a>}
        </SessionHeader>
      ) : (
        <>
          {resume}
          <h1 className="page-title">{t('placement.title')}</h1>
        </>
      )}
      {unsaved && <p role="alert">{t('placement.storage')}</p>}
      {stage === 'intro' && <Intro onStart={() => change({ stage: grid ? 'sweep' : 'result' })} />}
      {stage === 'sweep' && grid && (
        <SweepScreen
          key={page}
          data={data}
          screen={grid.screen}
          tapped={taps.filter(id => grid.screen.lessons.includes(id))}
          onToggle={id => change({ taps: taps.includes(id) ? taps.filter(each => each !== id) : [...taps, id] })}
          onNext={() => nextScreen(sweep) ? change({ page: page + 1 }) : finish()}
          onFinish={finish}
          screens={page}
        />
      )}
      {stage === 'choose' && (
        <ChooseHow
          data={data}
          lessons={sweep.tapped}
          paused={!!paused}
          onCheck={() => change({ stage: 'check', cursor: 0 })}
          onSkip={onSkip && (async (words) => {
            if (!(await onSkip(words))) return false
            clearDraft()
            onDone({ count: words.length, how: 'skipped' })
            return true
          })}
        />
      )}
      {stage === 'check' && (
        <CheckQuestion
          key={lesson}
          data={data}
          lesson={lesson}
          seed={seed}
          selected={answers[lesson]?.selected}
          onAnswer={(option, word) => {
            const next = answerCheck(draft, lesson, option, checkPrimed(word, seed))
            change({ answers: next.answers, ...(cursor + 1 < checks.length ? { cursor: cursor + 1 } : { stage: 'result' }) })
          }}
        />
      )}
      {stage === 'result' && (
        <PlacementResults
          data={data}
          draft={draft}
          sweep={sweep}
          paused={paused}
          onEdit={edit}
          onPractice={() => { clearDraft(); onPractice() }}
          {...placementResult(draft, sweep, data)}
          onPlace={lessons => {
            if (!onPlace(placementEvents(lessons, data))) return
            clearDraft()
            onDone({ count: lessons.length, how: 'placed' })
          }}
        />
      )}
      {stage !== 'intro' && (
        <div className="placement-nav" key={stage + page + '-' + cursor}>
          <button type="button" className="link" onClick={back}>{t('placement.back')}</button>
          {(active && !empty && (stage === 'result' || cursor > 0)) &&
            <button type="button" className="link" onClick={edit}>{t('placement.edit')}</button>}
          <a className="link" href="#/" onClick={clearDraft}>{t('placement.discard')}</a>
        </div>
      )}
    </div>
  )
}

function Intro({ onStart }: { onStart: () => void }) {
  const { t } = useText()
  return (
    <section className="prose">
      <p>{t('placement.intro1')}</p>
      <p>{t('placement.intro2')}</p>
      <p>{t('placement.rule')}</p>
      <Choices choices={[{ id: 'begin', label: t('placement.begin'), onClick: onStart, tone: 'primary', primary: true }]} />
    </section>
  )
}

/** The words are selected: skip them as they are, or have a few checked first. */
function ChooseHow({ data, lessons, paused, onCheck, onSkip }: {
  data: AppData
  lessons: number[]
  paused: boolean
  onCheck: () => void
  onSkip: ((words: LessonWord[]) => Promise<boolean>) | null
}) {
  const { t } = useText()
  const [state, setState] = useState<'ready' | 'saving' | 'failed'>('ready')
  const words = lessons.map((number) => data.words.get(data.lessonsByNumber.get(number)!.word)!)
  useAssessmentGuard({ withhold: hanSet(...words.map(word => word.simplified)) })
  const skip = async () => {
    if (!onSkip || state === 'saving') return
    setState('saving')
    if (!(await onSkip(words))) setState('failed')
  }
  return (
    <section className="prose">
      <h2>{t('placement.choose', { count: words.length })}</h2>
      <p className="placed-words" lang="zh-CN">{words.map((word) => word.simplified).join('、')}</p>
      <p>{t('placement.skipMeans')}</p>
      <p>{t('placement.checkMeans')}</p>
      {paused && <p className="note">{t('placement.pausedSkip')}</p>}
      {state === 'failed' && <p className="error" role="alert">{t('skip.failed')}</p>}
      <Choices choices={[
        { id: 'check', label: t('placement.checkFirst'), onClick: onCheck },
        ...(onSkip ? [{ id: 'skip', label: t('placement.skipNow'), onClick: () => void skip(), tone: 'primary' as const, primary: true }] : []),
      ]} />
    </section>
  )
}

function SweepScreen({
  data,
  screen,
  tapped,
  screens,
  onToggle,
  onNext,
  onFinish,
}: {
  data: AppData
  screen: Screen
  tapped: number[]
  screens: number
  onToggle: (lesson: number) => void
  onNext: () => void
  onFinish: () => void
}) {
  const { t, s } = useText()
  const lessons = data.lessonsByNumber
  // The learner judges whether they can read these words: no pinyin of their characters anywhere on the page.
  useAssessmentGuard({ withhold: hanSet(...screen.lessons.map((number) => lessons.get(number)!.word)) })
  return (
    <section>
      <p>{t('placement.tap', { number: screens + 1 })}</p>
      <Controls>
        <div className="word-grid" role="group" aria-label={s('placement.words')}>
          {screen.lessons.map(number => (
            <button key={number} type="button" className={tapped.includes(number) ? 'word-toggle on' : 'word-toggle'}
              aria-pressed={tapped.includes(number)} onClick={() => onToggle(number)}>
              <span lang="zh-CN">{lessons.get(number)!.word}</span>
            </button>
          ))}
        </div>
        <div className="choices">
          <button type="button" className="choice primary" onClick={onNext}>
            {t(tapped.length === 0 ? 'placement.none' : 'placement.next')}
          </button>
        </div>
        {screens > 0 && (
          <p><button type="button" className="link" onClick={onFinish}>{t('placement.stop')}</button></p>
        )}
      </Controls>
    </section>
  )
}

function CheckQuestion({
  data,
  lesson,
  seed,
  selected,
  onAnswer,
}: {
  data: AppData
  lesson: number
  seed: number
  selected?: string
  onAnswer: (option: string, word: LessonWord) => void
}) {
  const { t } = useText()
  const record = data.lessonsByNumber.get(lesson)!
  const word = data.words.get(record.word)!
  const options = useMemo(() => optionsFor(data, seed, lesson), [lesson, data, seed])
  useShownRecord(`${seed} ${word.simplified}`, () => rememberCheck(data, word, seed))
  useAssessmentGuard({ withhold: hanSet(word.simplified) })
  useFeedbackSubject({ word: word.simplified })
  return (
    <article className="card" data-testid="placement-check" data-family={cardFamily('quick-check')}>
      <CardHeader kind="quick-check" />
      <WordHanzi word={word.simplified} />
      <ReadingContext word={word} />
      <p className="prompt">{t('placement.how')}</p>
      <div className="pinyin-choices">
        <Choices
          choices={options.map((option) => ({
            id: option,
            label: option,
            lang: 'zh-Latn-pinyin',
            pressed: selected === option,
            onClick: () => onAnswer(option, word),
          }))}
        />
      </div>
    </article>
  )
}
