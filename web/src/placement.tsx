// The placement page (#/placement): the learner taps the words they can
// read, a sample of those comes back as pinyin questions, and the words that
// hold up are placed (model/placement.ts).

import { useMemo, useState } from 'react'
import { CardHeader, cardFamily, Choices, ReadingContext, WordHanzi } from './components.tsx'
import { hanSet, useAssessmentGuard, useText } from './i18n.tsx'
import { Controls } from './controls.tsx'
import type { LearnerState, UnstampedEvent } from './model/learner.ts'
import {
  nextScreen,
  pickChecks,
  pinyinOptions,
  placedLessons,
  placementEvents,
  placementSeed,
  QUICK_CHECK_DAYS,
  QUICK_CHECKS_PER_DAY,
  recordScreen,
  startSweep,
  type Screen,
  type Sweep,
} from './model/placement.ts'
import type { AppData } from './model/types.ts'
import { Page } from './pages.tsx'

type Stage =
  | { name: 'intro' }
  | { name: 'sweep'; sweep: Sweep; screen: Screen; tapped: number[] }
  | { name: 'check'; sweep: Sweep; checks: number[]; results: Map<number, boolean> }
  | { name: 'result'; sweep: Sweep; results: Map<number, boolean> }
  | { name: 'done'; placed: number }

export function PlacementPage({ data, state, sessionOpen, onPlace }: { sessionOpen: boolean; data: AppData; state: LearnerState; onPlace: (events: UnstampedEvent[]) => void }) {
  const { t } = useText()
  const seed = useMemo(() => placementSeed(String(Date.now())), [])
  const [stage, setStage] = useState<Stage>({ name: 'intro' })

  const toChecks = (sweep: Sweep) => {
    const checks = pickChecks(sweep, seed)
    setStage(checks.length > 0 ? { name: 'check', sweep, checks, results: new Map() } : { name: 'result', sweep, results: new Map() })
  }
  const showScreen = (sweep: Sweep) => {
    const screen = nextScreen(sweep)
    if (screen) setStage({ name: 'sweep', sweep, screen, tapped: [] })
    else toChecks(sweep)
  }

  return (
    <Page title={t('placement.title')}>
      {sessionOpen && (stage.name === 'intro' || stage.name === 'result') && <p className="note">{t('placement.warning')}</p>}
      <div data-testid="placement" data-stage={stage.name}>
        {stage.name === 'intro' && <Intro onStart={() => showScreen(startSweep(data, state, seed))} />}
        {stage.name === 'sweep' && (
          <SweepScreen
            key={stage.sweep.screens}
            data={data}
            screen={stage.screen}
            tapped={stage.tapped}
            onToggle={(lesson) =>
              setStage({
                ...stage,
                tapped: stage.tapped.includes(lesson) ? stage.tapped.filter((each) => each !== lesson) : [...stage.tapped, lesson],
              })
            }
            onNext={() => showScreen(recordScreen(stage.sweep, stage.screen, stage.tapped))}
            onFinish={() => toChecks(recordScreen(stage.sweep, stage.screen, stage.tapped))}
            screens={stage.sweep.screens}
          />
        )}
        {stage.name === 'check' && (
          <CheckQuestion
            key={stage.results.size}
            data={data}
            lesson={stage.checks[stage.results.size]}
            number={stage.results.size + 1}
            total={stage.checks.length}
            seed={seed + stage.results.size}
            onAnswer={(right) => {
              const results = new Map(stage.results).set(stage.checks[stage.results.size], right)
              setStage(results.size < stage.checks.length ? { ...stage, results } : { name: 'result', sweep: stage.sweep, results })
            }}
          />
        )}
        {stage.name === 'result' && (
          <Result
            data={data}
            sweep={stage.sweep}
            results={stage.results}
            onPlace={(lessons) => {
              onPlace(placementEvents(lessons, data))
              setStage({ name: 'done', placed: lessons.length })
            }}
          />
        )}
        {stage.name === 'done' && (
          <section>
            <p>{t('placement.done', { count: stage.placed })}</p>
            <p>
              <a className="button primary" href="#/">
                {t('nav.home')}
              </a>
            </p>
          </section>
        )}
      </div>
    </Page>
  )
}

function Intro({ onStart }: { onStart: () => void }) {
  const { t } = useText()
  return (
    <section className="prose">
      <p>{t('placement.intro1')}</p>
      <p>{t('placement.intro2')}</p>
      <Choices choices={[{ id: 'begin', label: t('placement.begin'), onClick: onStart, tone: 'primary', primary: true }]} />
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
  number,
  total,
  seed,
  onAnswer,
}: {
  data: AppData
  lesson: number
  number: number
  total: number
  seed: number
  onAnswer: (right: boolean) => void
}) {
  const { t } = useText()
  const record = data.lessonsByNumber.get(lesson)!
  const word = data.words.get(record.word)!
  const options = useMemo(() => pinyinOptions(record, data, seed), [record, data, seed])
  useAssessmentGuard({ withhold: hanSet(word.simplified) })
  return (
    <article className="card" data-testid="placement-check" data-family={cardFamily('quick-check')}>
      <CardHeader kind="quick-check" detail={t('placement.check', { number, total })} />
      <WordHanzi word={word.simplified} />
      <ReadingContext word={word} />
      <p className="prompt">{t('placement.how')}</p>
      <div className="pinyin-choices">
        <Choices
          choices={options.map((option) => ({
            id: option,
            label: option,
            lang: 'zh-Latn-pinyin',
            onClick: () => onAnswer(option === word.display),
          }))}
        />
      </div>
    </article>
  )
}

function Result({
  data,
  sweep,
  results,
  onPlace,
}: {
  data: AppData
  sweep: Sweep
  results: Map<number, boolean>
  onPlace: (lessons: number[]) => void
}) {
  const { t } = useText()
  const placed = placedLessons(sweep, results)
  const right = [...results.values()].filter(Boolean).length
  const missed = [...results.values()].filter((each) => !each).length
  const untrusted = sweep.tapped.length - placed.length - missed
  const days = Math.ceil(placed.length / QUICK_CHECKS_PER_DAY)
  const confirm = () => onPlace(placed)
  const words = (lessons: number[]) =>
    lessons.map((number) => data.lessonsByNumber.get(number)!.word).join('、')
  return (
    <section data-testid="placement-result">
      <p>
        {t('placement.tapped', { tapped: sweep.tapped.length, shown: sweep.shown.length })}
        {results.size > 0 && t('placement.checked', { right, checked: results.size })}
        {t('placement.period')}
      </p>
      {placed.length > 0 ? (
        <>
          <p>
            {t('placement.canSkip', { count: placed.length })}
            {days > 1
              ? t('placement.spread', { perDay: QUICK_CHECKS_PER_DAY, day: QUICK_CHECK_DAYS })
              : t('placement.inDays', { days: QUICK_CHECK_DAYS })}
          </p>
          <p className="placed-words" lang="zh-CN">
            {words(placed)}
          </p>
        </>
      ) : (
        <p>{t('placement.nothing')}</p>
      )}
      {missed > 0 && (
        <p className="note">{t('placement.missed', { count: missed })}</p>
      )}
      {untrusted > 0 && (
        <p className="note">{t('placement.untrusted', { count: untrusted })}</p>
      )}
      {placed.length > 0 ? (
        <Choices choices={[{ id: 'place', label: t('placement.place', { count: placed.length }), onClick: confirm, tone: 'primary', primary: true }]} />
      ) : (
        <p>
          <a className="button primary" href="#/">
            {t('nav.home')}
          </a>
        </p>
      )}
    </section>
  )
}
