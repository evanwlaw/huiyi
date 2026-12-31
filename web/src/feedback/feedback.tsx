// "Send feedback": one dialog for the whole app, and the buttons that open it.
//
// The dialog takes what it says about a word from the card or entry on
// screen, which tells it (useFeedbackSubject) only what it shows itself: an
// unanswered question gives its characters, never its answer. The list the
// learner sees is made from the very object that is sent.
//
// Opening it records nothing and leaves the card as it is. Without a
// receiver address in the build there are no buttons and no dialog.

import { createContext, useCallback, useContext, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { ignorePointerBriefly } from '../careful.ts'
import { useText } from '../i18n.tsx'
import { Icon } from '../icons.tsx'
import { onHeldKey } from '../keys.ts'
import type { MessageKey } from '../messages.ts'
import { href } from '../route.ts'
import { buildReport, COMMENT_MAX, KINDS, type Kind, type Report, type Subject } from './report.ts'
import { sendReport } from './send.ts'

const URL = import.meta.env.VITE_FEEDBACK_URL as string | undefined

interface Feedback {
  isOpen: boolean
  open: () => void
  /** The part of the page that shows a word says so, and takes it back when it no longer does. */
  show: (owner: object, subject: Subject | null) => void
}

const FeedbackContext = createContext<Feedback>({ isOpen: false, open: () => {}, show: () => {} })

/** Whether the dialog is over the page: a card that moves on by itself waits. */
export const useFeedbackOpen = () => useContext(FeedbackContext).isOpen

/** What a card or an entry shows of its word right now; null for nothing. */
export function useFeedbackSubject(subject: Subject | null) {
  const { show } = useContext(FeedbackContext)
  const owner = useRef({})
  const { word, pinyin, meaning } = subject ?? { word: '' }
  useLayoutEffect(() => {
    if (!word) return
    show(owner.current, { word, pinyin, meaning })
    return () => show(owner.current, null)
  }, [show, word, pinyin, meaning])
}

interface Draft {
  kind: Kind | null
  comment: string
}
const EMPTY: Draft = { kind: null, comment: '' }
const DRAFTS = 'huiyi.feedback'

/** Unsent text by page and word, for this tab: it survives a reload where the browser allows it. */
function useDrafts() {
  const [drafts, setDrafts] = useState<Record<string, Draft>>(() => {
    try {
      return JSON.parse(sessionStorage.getItem(DRAFTS) ?? '{}') as Record<string, Draft>
    } catch {
      return {}
    }
  })
  const save = useCallback((key: string, draft: Draft | null) => setDrafts((current) => {
    const { [key]: _, ...others } = current
    const next = draft ? { ...others, [key]: draft } : others
    try {
      if (Object.keys(next).length) sessionStorage.setItem(DRAFTS, JSON.stringify(next))
      else sessionStorage.removeItem(DRAFTS)
    } catch { /* kept in memory */ }
    return next
  }), [])
  return { drafts, save }
}

export function FeedbackProvider({ page, children }: { page: string; children: ReactNode }) {
  const [subjects, setSubjects] = useState<{ owner: object; subject: Subject }[]>([])
  const show = useCallback((owner: object, subject: Subject | null) =>
    setSubjects((current) => [...current.filter((each) => each.owner !== owner), ...(subject ? [{ owner, subject }] : [])]), [])
  const subject = subjects.at(-1)?.subject ?? null
  // Open about one page and word: if either goes away, so does the dialog. Its text is kept.
  const about = `${page} ${subject?.word ?? ''}`
  const [openFor, setOpenFor] = useState<string | null>(null)
  const isOpen = openFor === about
  if (openFor !== null && !isOpen) setOpenFor(null)
  const open = useCallback(() => setOpenFor(about), [about])
  const { drafts, save } = useDrafts()
  const value = useMemo(() => ({ isOpen, open, show }), [isOpen, open, show])
  if (!URL) return children
  return (
    <FeedbackContext.Provider value={value}>
      {children}
      {isOpen && (
        <FeedbackDialog key={about} url={URL} page={page} subject={subject} draft={drafts[about] ?? EMPTY}
          onDraft={(draft) => save(about, draft)} onClose={() => setOpenFor(null)} />
      )}
    </FeedbackContext.Provider>
  )
}

/** `about`: the word on the page, or the app in general. `compact`: the icon alone, over a card. */
export function FeedbackButton({ about, compact = false }: { about?: 'word'; compact?: boolean }) {
  const { t, s } = useText()
  const { open } = useContext(FeedbackContext)
  if (!URL) return null
  const label = about === 'word' ? 'feedback.word' : 'feedback.open'
  return (
    <button type="button" className={compact ? 'quiet-button feedback-icon' : about ? 'quiet-button feedback-word' : 'feedback-link'}
      aria-haspopup="dialog" aria-label={compact ? s(label) : undefined} title={compact ? s(label) : undefined}
      onKeyDown={onHeldKey}
      onClick={(event) => {
        // The dialog appears under the finger: the second tap of a double tap must not use it.
        if (event.detail > 0) ignorePointerBriefly()
        event.currentTarget.focus({ preventScroll: true }) // Safari does not, and focus returns here
        open()
      }}>
      {(compact || about) && <Icon name="flag" size={compact ? 20 : 16} />}
      {!compact && <span>{t(label)}</span>}
    </button>
  )
}

const FIELDS: Record<keyof Report, MessageKey> = {
  kind: 'feedback.kind', comment: 'feedback.comment', page: 'feedback.page', word: 'feedback.theWord', pinyin: 'feedback.pinyin',
  meaning: 'feedback.meaning', language: 'prefs.language', version: 'feedback.version',
}

function FeedbackDialog({ url, page, subject, draft, onDraft, onClose }: {
  url: string
  page: string
  subject: Subject | null
  draft: Draft
  onDraft: (draft: Draft | null) => void
  onClose: () => void
}) {
  const { t, s, language } = useText()
  const dialog = useRef<HTMLDialogElement>(null)
  const [state, setState] = useState<'writing' | 'sending' | 'failed' | 'sent'>('writing')
  const isSending = useRef(false)
  useLayoutEffect(() => {
    const element = dialog.current!
    const opener = document.activeElement
    element.showModal()
    // The title, not a control: a key still held down from opening must press nothing.
    element.querySelector('h2')!.focus({ preventScroll: true })
    return () => {
      element.close()
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true })
    }
  }, [])
  const report = draft.kind && buildReport(draft.kind, draft.comment, { page, subject, language, version: __APP_VERSION__ })
  const change = (patch: Partial<Draft>) => {
    const next = { ...draft, ...patch }
    onDraft(next.kind || next.comment ? next : null)
  }
  const send = async () => {
    if (!report || isSending.current) return
    isSending.current = true
    setState('sending')
    const isStored = await sendReport(report, url)
    isSending.current = false
    if (isStored) onDraft(null)
    setState(isStored ? 'sent' : 'failed')
  }
  const close = (event?: MouseEvent) => {
    // The page appears under the finger again: a second tap must not answer a card.
    if (event && event.detail > 0) ignorePointerBriefly()
    onClose()
  }
  return (
    <dialog ref={dialog} className="shortcut-dialog feedback-dialog" aria-labelledby="feedback-title" data-testid="feedback"
      onKeyDown={onHeldKey} onCancel={(event) => { event.preventDefault(); close() }}>
      <div className="shortcut-dialog-body">
        <header className="shortcut-dialog-header">
          <h2 id="feedback-title" tabIndex={-1}>{t('feedback.open')}</h2>
          <button type="button" className="icon-button" aria-label={s('keys.dismiss')} onClick={close}><Icon name="cross" size={18} /></button>
        </header>
        {state === 'sent' ? <p role="status">{t('feedback.sent')}</p> : (
          <>
            <fieldset disabled={state === 'sending'}>
              <legend>{t('feedback.what')}</legend>
              {KINDS.map((kind) => (
                <label key={kind} className="feedback-kind">
                  <input type="radio" name="feedback-kind" checked={draft.kind === kind} onChange={() => change({ kind })} />
                  <span>{t(`feedback.kind.${kind}`)}</span>
                </label>
              ))}
            </fieldset>
            <label className="feedback-comment">
              <span>{t('feedback.more')}</span>
              <textarea rows={3} maxLength={COMMENT_MAX} value={draft.comment} disabled={state === 'sending'} aria-describedby="feedback-private"
                onChange={(event) => change({ comment: event.target.value })} />
            </label>
            <p className="note"><span id="feedback-private">{t('feedback.private')}</span> <a href={href({ page: 'privacy' })} target="_blank">{t('nav.privacy')}</a></p>
            {report ? (
              <section aria-labelledby="feedback-sends">
                <h3 className="support-label" id="feedback-sends">{t('feedback.sends')}</h3>
                <dl className="feedback-sends" data-testid="feedback-sends">
                  {(Object.keys(FIELDS) as (keyof Report)[]).filter((name) => report[name]).map((name) => (
                    <div key={name} data-field={name}>
                      <dt>{t(FIELDS[name])}</dt>
                      <dd lang={name === 'word' ? 'zh-CN' : name === 'pinyin' ? 'zh-Latn-pinyin' : undefined}>
                        {name === 'kind' ? t(`feedback.kind.${report.kind}`) : report[name]}
                      </dd>
                    </div>
                  ))}
                </dl>
              </section>
            ) : <p className="note">{t('feedback.choose')}</p>}
            {state === 'failed' && <p className="error" role="alert">{t('feedback.failed')}</p>}
            <button type="button" className="button primary" aria-disabled={!report || state === 'sending'} onClick={() => void send()}>
              {t(state === 'sending' ? 'feedback.sending' : 'feedback.send')}
            </button>
          </>
        )}
      </div>
    </dialog>
  )
}
