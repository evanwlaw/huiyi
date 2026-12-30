import { useState } from 'react'
import { Choices, useShownRecord } from './components.tsx'
import { Icon } from './icons.tsx'
import { useText } from './i18n.tsx'
import { QUICK_CHECK_DAYS, QUICK_CHECKS_PER_DAY, type Sweep } from './model/placement.ts'
import type { SessionMode } from './model/session.ts'
import type { AppData, LessonWord } from './model/types.ts'
import type { Draft, placementResult } from './placementDraft.ts'
import { rememberCheck } from './previewExposure.ts'
import { href } from './route.ts'

type ResultsProps = ReturnType<typeof placementResult> & {
  data: AppData
  draft: Draft
  sweep: Sweep
  paused?: SessionMode
  onEdit: () => void
  onPractice: () => void
  onPlace: (lessons: number[]) => void
}

export function PlacementResults({ data, draft, sweep, placed, results, revised, paused, onEdit, onPractice, onPlace }: ResultsProps) {
  const { t } = useText()
  const [expanded, setExpanded] = useState(false)
  const selected = sweep.tapped.length
  const checked = sweep.tapped.filter(id => results.has(id))
  const practice = checked.filter(id => !results.get(id))
  const correct = checked.filter(id => results.get(id))
  const word = (id: number) => data.words.get(data.lessonsByNumber.get(id)!.word)!
  const row = (id: number) => <AnswerRow key={id} data={data} word={word(id)} answer={draft.answers[id]} />
  const action = !selected && sweep.shown.length ? { label: 'placement.edit', run: onEdit } as const
    : placed.length ? { label: 'placement.place', run: () => onPlace(placed) } as const
    : { label: paused === 'review' ? 'home.resumeReview' : paused === 'heard' ? 'heard.resume' : paused ? 'home.resume' : 'home.start', run: onPractice } as const

  return (
    <section className="placement-results" data-testid="placement-result">
      <h1 className="page-title">{t('placement.results')}</h1>
      <dl className="check-summary">
        <div><dt>{t('placement.selected')}</dt><dd>{selected} / {sweep.shown.length}</dd></div>
        {selected > 0 && <>
          <div><dt>{t('placement.checked')}</dt><dd>{checked.length}</dd></div>
          <div><dt>{t('placement.correct')}</dt><dd>{correct.length}</dd></div>
          <div><dt>{t('placement.practice')}</dt><dd>{practice.length}</dd></div>
        </>}
      </dl>
      {practice.length > 0 && (
        <section className="check-review">
          <h2>{t('placement.practice')}</h2>
          <ul>{practice.map(row)}</ul>
        </section>
      )}
      {correct.length > 0 && (
        <details className="check-review" onToggle={event => setExpanded(event.currentTarget.open)}>
          <summary>{t('placement.correct')} ({correct.length})</summary>
          {expanded && <ul>{correct.map(row)}</ul>}
        </details>
      )}
      <div className="check-outcome">
        {placed.length > 0 ? (
          <>
            <details>
              <summary>{t('placement.canSkip', { count: placed.length })}</summary>
              <p className="placed-words" lang="zh-CN">{placed.map(id => word(id).simplified).join('、')}</p>
            </details>
            <p>{placed.length > QUICK_CHECKS_PER_DAY
              ? t('placement.spread', { perDay: QUICK_CHECKS_PER_DAY, day: QUICK_CHECK_DAYS })
              : t('placement.inDays', { days: QUICK_CHECK_DAYS })}</p>
          </>
        ) : <h2>{t(selected ? 'placement.nothing' : 'placement.empty')}</h2>}
        {selected > 0 && revised && <p className="note">{t('placement.revised')}</p>}
        {selected > placed.length + practice.length && <p className="note">{t('placement.untrusted')}</p>}
        {paused && placed.length > 0 && <p className="note">{t('placement.warning')}</p>}
        <Choices choices={[{ id: 'outcome', label: t(action.label, { count: placed.length }), onClick: action.run, tone: 'primary', primary: true }]} />
      </div>
    </section>
  )
}

function AnswerRow({ data, word, answer }: { data: AppData; word: LessonWord; answer: Draft['answers'][number] }) {
  const { t, s } = useText()
  // Only mounted for visible rows. A revisit can refresh the exposure
  // window even after the original diagnostic prompt has expired.
  useShownRecord(word.simplified, () => rememberCheck(data, word, 'result'))
  const changed = answer.first !== answer.selected
  const corrected = changed && answer.selected === word.display
  const wrong = (value: string, first: boolean) => (
    <span>
      <span className={changed ? 'answer-caption' : 'visually-hidden'}>{t(first ? 'placement.first' : 'placement.chosen')} </span>
      <s lang="zh-Latn-pinyin">{value}</s>
    </span>
  )
  return (
    <li className="check-answer">
      <span className="check-word" lang="zh-CN">{word.simplified}</span>
      <div>
        <div className="check-readings">
          {changed && answer.first !== word.display && wrong(answer.first, true)}
          {answer.selected !== word.display && wrong(answer.selected, false)}
          <strong>
            <span className="visually-hidden">{t('placement.reading')} </span>
            <span lang="zh-Latn-pinyin">{word.display}</span>
          </strong>
          {corrected && <span className="answer-caption">{t('placement.corrected')}</span>}
          {answer.assisted && <span className="answer-caption">{t('placement.helped')}</span>}
        </div>
        <span className="check-meaning" lang="en">{word.meaning}</span>
      </div>
      <a className="quiet-button" href={href({ page: 'word', word: word.simplified })}
        aria-label={s('placement.entry', { word: word.simplified })} title={s('example.full')}>
        <Icon name="book" size={20} />
      </a>
    </li>
  )
}
