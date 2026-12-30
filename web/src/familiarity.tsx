import { useId, useMemo, useRef, useState, type ReactNode } from 'react'
import { PAUSE_MS } from './careful.ts'
import { RubyWord } from './components.tsx'
import type { ReportSense } from './familiarityPack.ts'
import { useText } from './i18n.tsx'
import { Keycap } from './keycaps.tsx'
import type { SenseTarget } from './model/dictionaryIdentity.ts'
import { familiarityView, inspectReports, isReport, type Familiarity, type ResolveSense } from './model/familiarity.ts'
import type { Journal, ReportSave } from './model/journal.ts'
import './familiarity.css'

const VALUES = ['use', 'understand', 'sounds', 'new'] as const
export type ChangeReport = (target: SenseTarget, action: Familiarity | 'undo' | undefined) => Promise<ReportSave>

/** What the saved reports say about a sense, and whether this tab may change it. */
export function useReports({ journal, resolve, pendingIsNoted, busy }: {
  journal: Journal
  resolve: ResolveSense
  pendingIsNoted: boolean
  busy: boolean
}) {
  const context = journal.mode === 'new' ? journal.reportContext : undefined
  const history = context?.history
  const { view, heads, nodes } = useMemo(() => ({
    view: familiarityView(history, resolve),
    ...inspectReports(history, resolve),
  }), [history, resolve])
  return {
    available: !!context,
    reader: journal.role !== 'writer',
    disabled: !context || journal.role !== 'writer' || !!journal.pendingReports || busy,
    of(sense: ReportSense) {
      const key = JSON.stringify([sense.target.word, sense.target.pinyin, sense.target.sense])
      const answers = [...heads.get(key)?.values() ?? []]
      const current = answers[0]
      const conflict = answers.some(answer => answer.value !== current.value)
      const canUndo = answers.length === 1 && current.author === context?.author &&
        new Set(current.after.map(id => nodes.get(id)!.report.value)).size <= 1
      const pending = journal.reportError && journal.pendingReports?.history.records.some(report =>
        // The resolver interns each active binding and shares it across allowed spellings.
        isReport(report) && resolve(report.target) === resolve(sense.target))
      return {
        key, answer: view.answer(sense.target), canUndo, conflict,
        pending: pending ? pendingIsNoted ? 'pending' as const : 'unsaved' as const : undefined,
      }
    },
  }
}

export function FamiliarityControls({ senses, journal, resolve, pendingIsNoted, busy, onChange }: {
  senses: readonly ReportSense[]
  journal: Journal
  resolve: ResolveSense
  pendingIsNoted: boolean
  busy: boolean
  onChange: ChangeReport
}) {
  const reports = useReports({ journal, resolve, pendingIsNoted, busy })
  return (
    <div className="familiarity-controls">
      {senses.map(sense => {
        const { key, ...state } = reports.of(sense)
        return <SenseControl
          key={key} sense={sense} {...state}
          available={reports.available} reader={reports.reader} disabled={reports.disabled} onChange={onChange}
        />
      })}
    </div>
  )
}

interface ReportState {
  answer?: Familiarity
  canUndo: boolean
  conflict: boolean
  pending?: 'pending' | 'unsaved'
  disabled: boolean
}

/** One change at a time to one sense, and what to say about how it went. */
function useReportChange(sense: ReportSense, answer: Familiarity | undefined, disabled: boolean, onChange: ChangeReport, onSkipped?: () => void) {
  const [problem, setProblem] = useState<string>()
  const [undone, setUndone] = useState(false)
  const lastUndo = useRef(-Infinity)
  const change = async (action: Familiarity | 'undo' | undefined) => {
    if (action !== undefined && (disabled || action === answer)) return
    if (action === 'undo') {
      // Undoing an undo restores the answer: a double tap must not.
      if (performance.now() - lastUndo.current < PAUSE_MS) return
      lastUndo.current = performance.now()
    }
    setProblem(undefined)
    setUndone(false)
    try {
      const status = await onChange(sense.target, action)
      if (status === 'saved' && action === 'undo') setUndone(true)
      if (status === 'skipped') onSkipped?.()
    } catch (error) {
      setProblem((error as Error).message)
    }
  }
  return { change, problem, undone }
}

function AnswerButtons({ answer, canUndo, disabled, change, keys, children }: Pick<ReportState, 'answer' | 'canUndo' | 'disabled'> & {
  change: (action: Familiarity | 'undo') => Promise<void>
  /** The number key that gives each answer: shown, or only its room kept, so no button changes size with focus. */
  keys?: 'shown' | 'reserved'
  children?: ReactNode
}) {
  const { t } = useText()
  return (
    <div className="tool-row">
      {VALUES.map((value, index) => (
        <button key={value} className="button" type="button" data-answer={value} aria-disabled={disabled} aria-pressed={answer === value}
          aria-keyshortcuts={keys === 'shown' ? String(index + 1) : undefined} onClick={() => void change(value)}>
          {keys && <Keycap name={String(index + 1)} decorative />}
          {t(`familiarity.${value}`)}
        </button>
      ))}
      {children}
      {canUndo && <button className="button" type="button" aria-disabled={disabled} onClick={() => void change('undo')}>{t('familiarity.undo')}</button>}
    </div>
  )
}

function ReportNotes({ pending, problem, undone }: { pending?: 'pending' | 'unsaved'; problem?: string; undone: boolean }) {
  const { t } = useText()
  return (
    <>
      {pending && <p className="note" role="status">{t(`recovery.${pending}`)}</p>}
      {problem && <p className="error" role="alert">{t('familiarity.failed', { message: problem })}</p>}
      {undone && <p className="note" role="status">{t('familiarity.undoDone')}</p>}
    </>
  )
}

function useStatus(answer: Familiarity | undefined, conflict: boolean) {
  const { t } = useText()
  return conflict ? t('familiarity.conflict') : answer
    ? t('familiarity.saved', { answer: t(`familiarity.${answer}`) })
    : t('familiarity.optional')
}

/** One word on the marking page: the same answers, one press each. */
export function FamiliarWordRow({ sense, answer, canUndo, conflict, pending, disabled, onChange, current, hasNumberKeys, onFocus }: ReportState & {
  sense: ReportSense
  onChange: ChangeReport
  /** The row the number keys answer. */
  current: boolean
  hasNumberKeys: boolean
  onFocus: () => void
}) {
  const { t } = useText()
  const labelId = useId()
  const { change, problem, undone } = useReportChange(sense, answer, disabled, onChange)
  const status = useStatus(answer, conflict)
  return (
    <li className="familiar-row familiarity-options" data-testid="familiar-word" data-word={sense.target.word}
      data-current={(current && hasNumberKeys) || undefined} tabIndex={-1} aria-labelledby={labelId} onFocus={onFocus}>
      <div className="familiar-word" id={labelId}>
        <RubyWord word={sense.target.word} display={sense.display} />
        <span lang="en">{sense.label}</span>
      </div>
      <p className="note" aria-live="polite">{status}</p>
      {conflict && <p className="note">{t('familiarity.conflictHelp')}</p>}
      <div role="group" aria-labelledby={labelId}>
        <AnswerButtons answer={answer} canUndo={canUndo} disabled={disabled} change={change} keys={hasNumberKeys ? current ? 'shown' : 'reserved' : undefined} />
      </div>
      <ReportNotes pending={pending} problem={problem} undone={undone} />
    </li>
  )
}

function SenseControl({ sense, answer, canUndo, conflict, pending, available, reader, disabled, onChange }: ReportState & {
  sense: ReportSense
  available: boolean
  reader: boolean
  onChange: ChangeReport
}) {
  const { t } = useText()
  const labelId = useId()
  const questionId = useId()
  const details = useRef<HTMLDetailsElement>(null)
  const summary = useRef<HTMLElement>(null)
  const { change, problem, undone } = useReportChange(sense, answer, disabled, onChange, () => {
    if (!details.current) return
    details.current.open = false
    summary.current?.focus()
  })
  const status = useStatus(answer, conflict)
  return (
    <details className="familiarity-sense" ref={details} data-testid="familiarity-sense">
      <summary ref={summary}>
        <span className="familiarity-summary">
          <span>{t('familiarity.title')}</span>
          <span className="familiarity-target" id={labelId}>
            <RubyWord word={sense.target.word} display={sense.display} />
            {sense.form !== sense.target.word && <span lang="zh-Hant">({sense.form})</span>}
            <span lang="en">{sense.label}</span>
          </span>
          <span className="note" aria-live="polite">{status}</span>
        </span>
      </summary>
      <fieldset className="familiarity-options" aria-labelledby={`${labelId} ${questionId}`}>
        <legend id={questionId}>{t('familiarity.ask')}</legend>
        <p className="note">{t('familiarity.explain')}</p>
        {conflict && <p className="note">{t('familiarity.conflictHelp')}</p>}
        {reader ? <p className="note">{t('app.otherTab')}</p> : !available && <p className="note">{t('familiarity.unavailable')}</p>}
        {available && !reader && (
          <AnswerButtons answer={answer} canUndo={canUndo} disabled={disabled} change={change}>
            <button className="button" type="button" onClick={() => void change(undefined)}>{t('familiarity.skip')}</button>
          </AnswerButtons>
        )}
        <ReportNotes pending={pending} problem={problem} undone={undone} />
      </fieldset>
    </details>
  )
}
