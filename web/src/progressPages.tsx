// Pages about the saved progress itself: when it cannot be used, and
// importing a file.

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { useFocusOnChange, useFocusReturn, useReady } from './careful.ts'
import { downloadText } from './download.ts'
import { useText } from './i18n.tsx'
import { Icon } from './icons.tsx'
import type { MessageKey } from './messages.ts'
import { StoreError } from './model/eventStore.ts'
import { inspectReports, mergeReports, readStoredReports, reportCount, type PendingReports, type ReportHistory, type ResolveSense } from './model/familiarity.ts'
import type { Journal } from './model/journal.ts'
import type { LearnerState } from './model/learner.ts'
import { replayEvents } from './model/merge.ts'
import type { Copies, Copy } from './model/moveProgress.ts'
import { copyText, ProgressError, type ProgressStore, type Role } from './model/progressStore.ts'
import { progress } from './model/session.ts'
import { FileError, unsavedText, type ImportPlan } from './model/transfer.ts'
import type { AppData } from './model/types.ts'
import { Page } from './pages.tsx'
import { href } from './route.ts'

const downloadProgress = (text: string, name = 'huiyi-progress.json') => downloadText(text, name, 'application/json')
const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error))

function DownloadButton({ label, onClick }: { label: ReactNode; onClick: () => void }) {
  return (
    <button type="button" className="button" onClick={onClick}>
      <Icon name="download" size={16} />
      {label}
    </button>
  )
}

/** A download can fail to attach an orphaned report to the current history. Keep both files available. */
export function downloadCurrent(store: ProgressStore, journal: Journal, pending: PendingReports | undefined, name?: string): boolean {
  try {
    downloadProgress(store.exportText(journal.pending, pending), name)
    return true
  } catch (error) {
    if (!(error instanceof StoreError) || error.reason !== 'conflict' || !pending) throw error
    downloadProgress(store.exportText(journal.pending), name)
    return false
  }
}

export function PendingReportRecovery({ store, pending, noted, role, problem, onRetry, onDiscard }: {
  store: ProgressStore
  pending: PendingReports
  noted: boolean
  role: Role
  problem?: string
  onRetry?: () => Promise<void>
  onDiscard: () => Promise<void>
}) {
  const { t, s } = useText()
  const panel = useFocusReturn<HTMLElement>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const run = async (work: () => Promise<void>) => {
    setBusy(true)
    setError(null)
    try {
      await work()
    } catch (failure) {
      setError(messageOf(failure))
    } finally {
      setBusy(false)
    }
  }
  return (
    <section ref={panel} className="page familiarity-recovery" data-testid="report-recovery" aria-label={s('familiarity.title')}>
      <p className="note" role="status">{t(noted ? 'recovery.pending' : 'recovery.unsaved')}</p>
      {(error || problem) && <p className="note">{t('familiarity.failed', { message: error ?? problem })}</p>}
      <div className="tool-row">
        <DownloadButton label={t('recovery.downloadReport')} onClick={() => downloadProgress(store.exportPendingReports(pending), 'huiyi-spoken-report-pending.json')} />
        {role === 'writer' && onRetry && <button type="button" className="button" disabled={busy} onClick={() => void run(onRetry)}>{t('app.retry')}</button>}
        {role === 'writer' && <button type="button" className="button danger" disabled={busy} onClick={() => {
          if (window.confirm(s('recovery.confirmReport'))) void run(onDiscard)
        }}>{t('recovery.discardReport')}</button>}
      </div>
      <p className="note">{t('recovery.older')}</p>
    </section>
  )
}

export function PendingAnswerDownload({ journal }: { journal: Journal }) {
  const { t } = useText()
  return <DownloadButton label={t('recovery.downloadAnswers')} onClick={() => downloadProgress(unsavedText(journal.pending, Date.now()), 'huiyi-progress-unsaved.json')} />
}

/** The progress cannot be used: why, and what the learner can do about it. */
export function ProgressProblem({ error, store, role, journal, hasReportDraft, allowReports, onDiscardAnswers, onRetry }: {
  error: Error
  store: ProgressStore
  role: Role
  journal: Journal | null
  hasReportDraft: boolean
  allowReports: boolean
  onDiscardAnswers: () => void
  onRetry: () => void
}) {
  const { t, s } = useText()
  const canChoose = error instanceof ProgressError && error.place !== 'unreachable'
  const page = useFocusReturn<HTMLDivElement>()
  const hasAnswers = !!journal?.pending.length
  const blocked = hasReportDraft || hasAnswers
  const [trying, setTrying] = useState(false)
  useEffect(() => setTrying(false), [error])
  return (
    <div ref={page} className="page storage-error" data-testid="progress-problem" data-place={error instanceof ProgressError ? error.place : 'unreadable'}>
      {canChoose ? (
        <ChooseCopy error={error} store={store} role={role} blocked={blocked} allowReports={allowReports} onDone={onRetry} />
      ) : (
        <>
          <h1 className="page-title">{t('app.unreachableTitle')}</h1>
          <p className="error" role="alert">{t('app.unreachable', { message: error.message })}</p>
          <button type="button" className="button primary" aria-busy={trying} onClick={() => {
            if (trying) return
            setTrying(true)
            onRetry()
          }}>{t('app.retry')}</button>
        </>
      )}
      {blocked && <p className="note">{t('recovery.blocked')}</p>}
      {hasAnswers && journal && (
        <>
          <p className="error">{t('app.keepOpen', { count: journal.pending.filter(event => event.kind !== 'vocab').length })}</p>
          <div className="tool-row">
            <PendingAnswerDownload journal={journal} />
            {role === 'writer' && journal.role === 'writer' && <button type="button" className="button danger" onClick={() => {
              if (window.confirm(s('recovery.confirmAnswers'))) onDiscardAnswers()
            }}>{t('recovery.discardAnswers')}</button>}
          </div>
        </>
      )}
    </div>
  )
}

/** Two copies of the progress, or one that is damaged: the learner chooses, after seeing what that deletes. */
function ChooseCopy({ error, store, role, blocked, allowReports, onDone }: {
  error: ProgressError
  store: ProgressStore
  role: Role
  blocked: boolean
  allowReports: boolean
  onDone: () => void
}) {
  const { t, language } = useText()
  const [copies, setCopies] = useState<Copies | null>(null)
  const [chosen, setChosen] = useState<'old' | 'new' | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [changed, setChanged] = useState(false)
  const [confirmLoss, setConfirmLoss] = useState(false)
  const [busy, setBusy] = useState(false)
  const ready = useReady(chosen)
  const part = useFocusOnChange<HTMLDivElement>(chosen)
  const latest = useRef(0)
  const compare = useCallback(() => {
    const request = ++latest.current
    setChosen(null)
    setProblem(null)
    setConfirmLoss(false)
    setCopies(null)
    store.copies().then((found) => {
      if (request !== latest.current) return
      if (found) setCopies(found)
      else onDone()
    }, (failure) => {
      if (request === latest.current) setProblem(messageOf(failure))
    })
  }, [store, onDone])
  useEffect(compare, [compare])
  const run = async (work: () => Promise<void>) => {
    setBusy(true)
    try {
      if (store.notedReports()) throw new StoreError('conflict', 'Recover the pending spoken report first.')
      await work()
      onDone()
    } catch (failure) {
      if (failure instanceof StoreError && failure.reason === 'conflict') {
        compare()
        setChanged(true)
      } else setProblem(messageOf(failure))
    } finally {
      setBusy(false)
    }
  }
  const textOf = (which: 'old' | 'new') => (which === 'new' ? copyText(copies!.new.text!) : copies!.old.text!)
  const download = (which: 'old' | 'new') => {
    const isWhole = copies![which].answers !== null
    downloadText(textOf(which), isWhole ? `huiyi-progress-${which}.json` : `huiyi-progress-${which}-unreadable.txt`, isWhole ? 'application/json' : 'text/plain')
  }
  const other = chosen === 'old' ? 'new' : 'old'
  // Even a grade-damaged database can contain report evidence in its metadata.
  const reports = copies ? (JSON.parse(copies.seen.database || '{}').about as { reports?: unknown }[] | undefined)
    ?.reduce((count, row) => count + reportCount(readStoredReports(row?.reports)), 0) ?? 0 : 0
  const checkLoss = (
    <label className="familiarity-confirm">
      <input type="checkbox" checked={confirmLoss} onChange={event => setConfirmLoss(event.target.checked)} />
      {t('recovery.loseReportsCheck')}
    </label>
  )
  const raw = store.raw()
  if (problem || !copies) {
    return (
      <>
        <p className="error" role="alert">{t('copies.damaged', { message: problem ?? error.message })}</p>
        {problem && (
          <div className="tool-row">
            <button type="button" className="button primary" onClick={onDone}>{t('app.retry')}</button>
            {raw !== null && <DownloadButton label={t('tools.download')} onClick={() => downloadText(raw, 'huiyi-progress-unreadable.txt', 'text/plain')} />}
          </div>
        )}
      </>
    )
  }
  const writer = role === 'writer'
  const mayLoseReports = reports === 0 || allowReports
  const neither = !copies.old.usable && !copies.new.usable
  const card = (which: 'old' | 'new', copy: Copy) => (
    <section className="copy" key={which} data-testid={`copy-${which}`}>
      <h2>{t(which === 'new' ? 'copies.new' : copies.isOriginal ? 'copies.original' : 'copies.old')}</h2>
      {copy.answers === null ? <p>{t('copies.unreadable')}</p> : copy.answers === 0 ? <p>{t('copies.empty')}</p> : <p>{t('copies.answers', { count: copy.answers })}</p>}
      {which === 'new' && reports > 0 && <p>{t('recovery.copyReports', { count: reports })}</p>}
      {copy.last && <p>{t('copies.last', { word: <span lang="zh-CN">{copy.last.word}</span>, date: new Date(copy.last.at).toLocaleString(language) })}</p>}
      {copies.suggested === which && <p className="note">{t('copies.suggested')}</p>}
      <div className="tool-row">
        {writer && copy.usable && (which === 'new' || mayLoseReports) && <button type="button" className={copies.suggested === which ? 'button primary' : 'button'} aria-disabled={!ready || blocked} onClick={() => { if (ready && !blocked) { setConfirmLoss(false); setChosen(which) } }}>{t('copies.use')}</button>}
        {copy.text !== null && (copy.answers !== 0 || (which === 'new' && reports > 0)) && (
          <DownloadButton label={t(copy.answers === null && which === 'new' && reports > 0 ? 'recovery.raw' : 'copies.downloadThis')} onClick={() => download(which)} />
        )}
      </div>
    </section>
  )
  return (
    <div ref={part} tabIndex={-1}>
      <h1 className="page-title">{t('copies.title')}</h1>
      <p role="alert">{error.place === 'unclear' ? t('copies.why') : t('copies.damaged', { message: error.message })}</p>
      {changed && <p className="error" role="alert">{t('copies.changed')}</p>}
      {!writer && <p className="note">{t('app.otherTab')}</p>}
      {!mayLoseReports && <p className="note">{t('recovery.replaceOlder')}</p>}
      {chosen ? (
        <section className="copy" data-testid="copy-confirm">
          <h2>{t(chosen === 'new' ? 'copies.new' : copies.isOriginal ? 'copies.original' : 'copies.old')}</h2>
          <p role="alert">{copies[other].onlyHere === null ? t('copies.losesUnknown') : t('copies.loses', { count: copies[other].onlyHere })}</p>
          {chosen === 'old' && reports > 0 && <><p role="alert">{t('recovery.loseReports', { count: reports })}</p>{checkLoss}</>}
          <div className="tool-row">
            {copies[other].text !== null && <DownloadButton label={t('copies.downloadOther')} onClick={() => download(other)} />}
            <button type="button" className="button danger" aria-disabled={!ready || blocked || busy || (chosen === 'old' && reports > 0 && !confirmLoss)}
              onClick={() => ready && !blocked && !busy && (chosen !== 'old' || !reports || confirmLoss) && void run(() => store.choose(copies, chosen, confirmLoss))}>{t('copies.confirm')}</button>
            <button type="button" className="button" aria-disabled={!ready} onClick={() => ready && setChosen(null)}>{t('action.cancel')}</button>
          </div>
        </section>
      ) : (
        <>
          {card('new', copies.new)}
          {card('old', copies.old)}
          {neither && (
            <>
              <p>{t('copies.neither')}</p>
              {writer && mayLoseReports && reports > 0 && <><p role="alert">{t('recovery.loseReports', { count: reports })}</p>{checkLoss}</>}
              {writer && mayLoseReports && <StartOver disabled={blocked || busy || (reports > 0 && !confirmLoss)} onConfirm={() => void run(async () => {
                if (!copies.seen.database && store.raw() !== copies.seen.entry) throw new StoreError('conflict', 'The saved progress changed.')
                await store.startOver(copies.seen)
              })} />}
            </>
          )}
        </>
      )}
    </div>
  )
}

function StartOver({ disabled, onConfirm }: { disabled: boolean; onConfirm: () => void }) {
  const { t, s } = useText()
  return (
    <button type="button" className="button danger" disabled={disabled} onClick={() => {
      if (window.confirm(s('tools.confirmReset'))) onConfirm()
    }}>
      <Icon name="reset" size={16} />
      {t('copies.startOver')}
    </button>
  )
}

/** Answers of this tab whose history was reset or replaced in another: they can be downloaded, not saved. */
export function GoneAnswers({ journal, hasReportDraft, onContinue }: { journal: Journal; hasReportDraft: boolean; onContinue: () => void }) {
  const { t, s } = useText()
  const count = journal.pending.filter((event) => event.kind !== 'vocab').length
  const page = useFocusReturn<HTMLDivElement>()
  return (
    <div ref={page} className="page storage-error" data-testid="gone-answers">
      <h1 className="page-title">{t('app.goneTitle')}</h1>
      <p className="error" role="alert">{t('app.gone', { count })}</p>
      <div className="tool-row">
        <DownloadButton label={t('tools.download')} onClick={() => downloadProgress(unsavedText(journal.pending, Date.now()), 'huiyi-progress-unsaved.json')} />
        {journal.role === 'writer' && <button type="button" className="button" onClick={() => {
          if (!hasReportDraft || window.confirm(s('recovery.confirmAnswers'))) onContinue()
        }}>{t('app.goneContinue')}</button>}
      </div>
    </div>
  )
}

const REFUSED: Record<FileError['reason'], MessageKey> = { newer: 'import.newer', format: 'import.format', incomplete: 'import.incomplete', empty: 'import.empty' }

/** Importing a file (#/import): what it holds is shown first, and nothing here is deleted without a second confirmation and the offer of a backup. */
export function ImportPage({ data, state, store, blocked, allowReports, resolve, onBackup, onImport }: {
  data: AppData
  state: LearnerState
  store: ProgressStore
  blocked: boolean
  allowReports: boolean
  resolve?: ResolveSense
  onBackup: () => void
  onImport: (plan: ImportPlan, how: 'combine' | 'replace') => Promise<void>
}) {
  const { t, s } = useText()
  const [plan, setPlan] = useState<ImportPlan | null>(null)
  const [stage, setStage] = useState<'choose' | 'preview' | 'replace' | 'busy' | 'done'>('choose')
  const [problem, setProblem] = useState<ReactNode>(null)
  const ready = useReady(stage)
  const part = useFocusOnChange<HTMLDivElement>(stage)
  const refuse = (key: MessageKey, message = '') => {
    setPlan(null)
    setStage('choose')
    setProblem(t(key, { message }))
  }
  const read = async (file: File) => {
    setProblem(null)
    setStage('busy')
    try {
      const next = await store.plan(await file.text())
      setPlan(next)
      setStage('preview')
    } catch (error) {
      if (error instanceof FileError) refuse(REFUSED[error.reason])
      else refuse(error instanceof StoreError && error.reason === 'conflict' ? 'import.format' : 'import.failed', messageOf(error))
    }
  }
  const run = async (how: 'combine' | 'replace') => {
    if (!plan || blocked) return
    setStage('busy')
    try {
      await onImport(plan, how)
      setStage('done')
    } catch (error) {
      if (error instanceof StoreError && error.reason === 'conflict') refuse('import.changed')
      else refuse('import.failed', messageOf(error))
    }
  }
  return (
    <Page title={t('tools.import')}>
      <div ref={part} tabIndex={-1} data-testid="import" data-stage={stage}>
        {problem && <p className="error" role="alert">{problem}</p>}
        {blocked && <p className="note">{t('recovery.blocked')}</p>}
        {stage === 'choose' && (
          <>
            <p>{t('import.explain')}</p>
            <label className="button primary file-button">
              <Icon name="upload" size={16} />
              {t('import.choose')}
              <input type="file" accept=".json,application/json" className="visually-hidden" aria-label={s('import.choose')} onChange={(event) => {
                const file = event.target.files?.[0]
                event.target.value = '' // so that the same file can be chosen again
                if (file) void read(file)
              }} />
            </label>
          </>
        )}
        {stage === 'busy' && <p className="loading" role="status">{t('app.loading')}</p>}
        {stage === 'done' && (
          <>
            <p role="status">{t('import.done')}</p>
            <p><a className="button primary" href={href({ page: 'home' })}>{t('nav.home')}</a></p>
          </>
        )}
        {plan && stage === 'preview' && <Preview plan={plan} data={data} state={state} ready={ready} blocked={blocked} allowReports={allowReports} resolve={resolve} onRun={(how) => void run(how)} onReplace={() => setStage('replace')} onCancel={() => { setPlan(null); setStage('choose') }} />}
        {plan && stage === 'replace' && (
          <section className="copy" data-testid="import-confirm">
            <p role="alert">{t('import.loses', { count: plan.onlyHere })}</p>
            {!!plan.reportsOnlyHere && <p role="alert">{t('recovery.loseReports', { count: plan.reportsOnlyHere })}</p>}
            <ReportEvidence history={plan.file.reports} resolve={resolve} />
            <div className="tool-row">
              <DownloadButton label={t('import.backup')} onClick={onBackup} />
              <button type="button" className="button danger" aria-disabled={!ready || blocked} onClick={() => ready && !blocked && void run('replace')}>{t('import.confirm')}</button>
              <button type="button" className="button" aria-disabled={!ready} onClick={() => ready && setStage('preview')}>{t('action.cancel')}</button>
            </div>
          </section>
        )}
      </div>
    </Page>
  )
}

function Preview({ plan, data, state, ready, blocked, allowReports, resolve, onRun, onReplace, onCancel }: {
  plan: ImportPlan
  data: AppData
  state: LearnerState
  blocked: boolean
  allowReports: boolean
  resolve?: ResolveSense
  ready: boolean // the buttons may be used: useReady
  onRun: (how: 'combine' | 'replace') => void
  onReplace: () => void
  onCancel: () => void
}) {
  const { t, language } = useText()
  const [inFile] = useState(() => {
    try {
      return progress(replayEvents(plan.file.events, data).state, data, Date.now())
    } catch {
      return null
    }
  })
  const here = progress(state, data, Date.now())
  const date = (at: string) => new Date(at).toLocaleDateString(language)
  const { relation, canCombine, hasNews } = plan
  const answersHere = plan.answers - plan.added + plan.onlyHere
  const hereReports = readStoredReports(plan.saved.about.reports)
  const fileReports = reportCount(plan.file.reports)
  const reportsHere = reportCount(hereReports)
  const canReplaceReports = allowReports || reportsHere === 0
  const nothing = !hasNews && relation !== 'empty'
  const mayReplace = relation !== 'empty' && relation !== 'same' ? true : relation === 'same' && !canCombine && hasNews
  const explain: MessageKey | null = nothing ? 'import.nothing' : relation === 'empty' ? null : relation === 'same' ? 'import.same' : relation === 'deleted' ? 'import.deleted' : 'import.other'
  return (
    <section data-testid="import-preview" data-relation={relation}>
      <table className="import-figures">
        <thead>
          <tr><td /><th scope="col">{t('import.inFile')}</th><th scope="col">{t('import.here')}</th></tr>
        </thead>
        <tbody>
          <tr><th scope="row">{t('import.answers')}</th><td data-testid="import-answers">{plan.answers}</td><td>{answersHere}</td></tr>
          {(fileReports > 0 || reportsHere > 0) && (
            <tr><th scope="row">{t('familiarity.count')}</th><td data-testid="import-report-count">{fileReports}</td><td>{reportsHere}</td></tr>
          )}
          {inFile && <tr><th scope="row">{t('progress.lessonsDone')}</th><td>{inFile.lessonsDone}</td><td>{here.lessonsDone}</td></tr>}
          {inFile && <tr><th scope="row">{t('progress.wordsIntroduced')}</th><td>{inFile.wordsIntroduced}</td><td>{here.wordsIntroduced}</td></tr>}
        </tbody>
      </table>
      <dl className="facts">
        {plan.from && <><dt>{t('import.dates')}</dt><dd>{date(plan.from)} – {date(plan.until)}</dd></>}
        <dt>{t('import.added')}</dt><dd data-testid="import-added">{plan.added}</dd>
        <dt>{t('import.onlyHere')}</dt><dd>{plan.onlyHere}</dd>
      </dl>
      {explain && <p>{t(explain)}</p>}
      <ReportEvidence history={canCombine ? mergeReports(hereReports, plan.file.reports) : plan.file.reports} resolve={resolve} />
      {(fileReports > 0 || reportsHere > 0) && <p className="note">{t('recovery.older')}</p>}
      {!canReplaceReports && mayReplace && <p className="note">{t('recovery.replaceOlder')}</p>}
      {!nothing && relation !== 'empty' && !canCombine && <p>{t('import.onlyReplace')}</p>}
      <div className="tool-row">
        {!nothing && canCombine && (
          <button type="button" className={relation === 'empty' || relation === 'same' ? 'button primary' : 'button'} aria-disabled={!ready || blocked} onClick={() => ready && !blocked && onRun('combine')}>
            {t(relation === 'empty' ? 'import.import' : relation === 'same' ? 'import.add' : 'import.combine')}
          </button>
        )}
        {!nothing && mayReplace && canReplaceReports && <button type="button" className="button danger" aria-disabled={!ready || blocked} onClick={() => ready && !blocked && onReplace()}>{t('import.replace')}</button>}
        <button type="button" className="button" aria-disabled={!ready} onClick={() => ready && onCancel()}>{t('action.cancel')}</button>
      </div>
    </section>
  )
}

function ReportEvidence({ history, resolve }: { history?: ReportHistory; resolve?: ResolveSense }) {
  const { t } = useText()
  if (!history) return null
  const { heads, nodes, warnings } = inspectReports(history, resolve)
  const conflicts = [...heads.values()].filter(group => new Set([...group.values()].map(report => report.value)).size > 1).length
  const unavailable = [...nodes.values()].filter(node => !node.remaining && (!resolve || resolve(node.report.target).status !== 'active')).length
  return (
    <>
      {warnings.length > 0 && <p className="note">{t('recovery.warningCount', { count: warnings.length })}</p>}
      {conflicts > 0 && <p className="note">{t('recovery.conflictCount', { count: conflicts })}</p>}
      {unavailable > 0 && <p className="note">{t('recovery.unavailableCount', { count: unavailable })}</p>}
    </>
  )
}
