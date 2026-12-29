import { useId, useMemo, useRef, useState } from 'react'
import { RubyWord } from './components.tsx'
import type { ReportSense } from './familiarityPack.ts'
import { useText } from './i18n.tsx'
import type { SenseTarget } from './model/dictionaryIdentity.ts'
import { familiarityView, inspectReports, isReport, type Familiarity, type ResolveSense } from './model/familiarity.ts'
import type { Journal, ReportSave } from './model/journal.ts'
import './familiarity.css'

const VALUES = ['use', 'understand', 'sounds', 'new'] as const
export type ChangeReport = (target: SenseTarget, action: Familiarity | 'undo' | undefined) => Promise<ReportSave>

export function FamiliarityControls({ senses, journal, resolve, pendingIsNoted, busy, onChange }: {
  senses: readonly ReportSense[]
  journal: Journal
  resolve: ResolveSense
  pendingIsNoted: boolean
  busy: boolean
  onChange: ChangeReport
}) {
  const context = journal.mode === 'new' ? journal.reportContext : undefined
  const history = context?.history
  const { view, heads, nodes } = useMemo(() => ({
    view: familiarityView(history, resolve),
    ...inspectReports(history, resolve),
  }), [history, resolve])
  const disabled = !context || journal.role !== 'writer' || !!journal.pendingReports || busy
  return (
    <div className="familiarity-controls">
      {senses.map(sense => {
        const key = JSON.stringify([sense.target.word, sense.target.pinyin, sense.target.sense])
        const answers = [...heads.get(key)?.values() ?? []]
        const current = answers[0]
        const conflict = answers.some(answer => answer.value !== current.value)
        const canUndo = answers.length === 1 && current.author === context?.author &&
          new Set(current.after.map(id => nodes.get(id)!.report.value)).size <= 1
        const pending = journal.reportError && journal.pendingReports?.history.records.some(report =>
          // The resolver interns each active binding and shares it across allowed spellings.
          isReport(report) && resolve(report.target) === resolve(sense.target))
        return <SenseControl
          key={key} sense={sense} answer={view.answer(sense.target)} canUndo={canUndo} conflict={conflict}
          pending={pending ? pendingIsNoted ? 'pending' : 'unsaved' : undefined}
          available={!!context} reader={journal.role !== 'writer'} disabled={disabled} onChange={onChange}
        />
      })}
    </div>
  )
}

function SenseControl({ sense, answer, canUndo, conflict, pending, available, reader, disabled, onChange }: {
  sense: ReportSense
  answer?: Familiarity
  canUndo: boolean
  conflict: boolean
  pending?: 'pending' | 'unsaved'
  available: boolean
  reader: boolean
  disabled: boolean
  onChange: ChangeReport
}) {
  const { t } = useText()
  const labelId = useId()
  const questionId = useId()
  const details = useRef<HTMLDetailsElement>(null)
  const summary = useRef<HTMLElement>(null)
  const [problem, setProblem] = useState<string>()
  const [undone, setUndone] = useState(false)
  const change = async (action: Familiarity | 'undo' | undefined) => {
    if (action !== undefined && (disabled || action === answer)) return
    setProblem(undefined)
    setUndone(false)
    try {
      const status = await onChange(sense.target, action)
      if (status === 'saved' && action === 'undo') setUndone(true)
      if (status === 'skipped' && details.current) {
        details.current.open = false
        summary.current?.focus()
      }
    } catch (error) {
      setProblem((error as Error).message)
    }
  }
  const status = conflict ? t('familiarity.conflict') : answer
    ? t('familiarity.saved', { answer: t(`familiarity.${answer}`) })
    : t('familiarity.optional')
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
          <div className="tool-row">
            {VALUES.map(value => (
              <button key={value} className="button" type="button" aria-disabled={disabled} aria-pressed={answer === value} onClick={() => void change(value)}>
                {t(`familiarity.${value}`)}
              </button>
            ))}
            <button className="button" type="button" onClick={() => void change(undefined)}>{t('familiarity.skip')}</button>
            {canUndo && <button className="button" type="button" aria-disabled={disabled} onClick={() => void change('undo')}>{t('familiarity.undo')}</button>}
          </div>
        )}
        {pending && <p className="note" role="status">{t(`recovery.${pending}`)}</p>}
        {problem && <p className="error" role="alert">{t('familiarity.failed', { message: problem })}</p>}
        {undone && <p className="note" role="status">{t('familiarity.undoDone')}</p>}
      </fieldset>
    </details>
  )
}
