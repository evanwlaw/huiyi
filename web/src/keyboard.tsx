import { useContext, useLayoutEffect, useRef, type ReactNode } from 'react'
import { useText } from './i18n.tsx'
import { Icon } from './icons.tsx'
import { Keycap, NavigationKeys, SchemePicker, vocabularyKey } from './keycaps.tsx'
import { CharacterShortcuts, HELP, KeyboardContext, useShortcut, type Layout } from './keys.ts'
import { ClipContext, PLAY_KEY } from './play.tsx'
import type { MessageKey } from './messages.ts'
import fontLicense from './assets/fonts/Geist-Mono-OFL.txt?url'

const layouts: Layout[] = ['arrows', 'wasd']

/** About compares both layouts. In practice the diagram already explains movement and Space. */
export function ShortcutList({ elsewhere = false }: { elsewhere?: boolean }) {
  const { t } = useText()
  const { scheme } = useContext(KeyboardContext)
  const enabled = useContext(CharacterShortcuts)
  const { clips } = useContext(ClipContext)
  const columns = elsewhere || scheme === 'both' ? layouts : [scheme]
  const rows: [MessageKey, (layout: Layout) => ReactNode][] = []
  const common = (action: MessageKey, name: string) => rows.push([action, () => <Keycap name={name} />])
  if (elsewhere) {
    rows.push(['keys.navigate', layout => <NavigationKeys layout={layout} />])
    common('keys.space', 'Space')
    common('home.review', 'Enter')
  }
  if (enabled) {
    rows.push(['keys.newWord', layout => <Keycap name={vocabularyKey[layout]} />])
    common('keys.dictionary', 'E')
    common('keys.help', 'H')
    if (clips) common('audio.play', PLAY_KEY.label)
    if (elsewhere) common('keys.search', '/')
    if (elsewhere) common('heard.start', 'R')
  }
  common('keys.escape', 'Esc')
  common('keys.focus', 'Tab')
  return (
    <>
      {!enabled && <p className="note">{t('keys.disabled')}</p>}
      <table className="shortcut-table">
        <thead className={columns.length === 1 ? 'visually-hidden' : undefined}>
          <tr>
            <th scope="col">{t('keys.action')}</th>
            {columns.map(layout => <th key={layout} scope="col">{t(`settings.${layout}`)}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map(([action, keys]) => (
            <tr key={action}>
              <th scope="row">{t(action)}</th>
              {columns.map(layout => <td key={layout}>{keys(layout)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
      {elsewhere && <small className="font-credit"><a href={fontLicense} lang="en">Geist Mono · SIL OFL 1.1</a></small>}
    </>
  )
}

export function KeyboardHelp() {
  const { t, s } = useText()
  const { scheme, changeScheme, helpOpen, setHelpOpen } = useContext(KeyboardContext)
  const enabled = useContext(CharacterShortcuts)
  const dialog = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const element = dialog.current!
    if (helpOpen && !element.open) element.showModal()
    if (!helpOpen && element.open) element.close()
  }, [helpOpen])
  useShortcut(HELP, () => setHelpOpen(!helpOpen), true, true)
  return (
    <>
      <button
        type="button"
        className="quiet-button keyboard-help"
        aria-label={s('about.keyboardTitle')}
        aria-haspopup="dialog"
        aria-expanded={helpOpen}
        title={s('about.keyboardTitle')}
        onClick={event => {
          event.currentTarget.focus({ preventScroll: true })
          setHelpOpen(true)
        }}
      >
        <Icon name="keyboard" size={20} />
        {enabled && <Keycap name={HELP.label} decorative />}
      </button>
      <dialog
        ref={dialog}
        className="shortcut-dialog"
        aria-labelledby="shortcut-title"
        data-help=""
        onCancel={event => { event.preventDefault(); setHelpOpen(false) }}
        onClick={event => { if (event.target === event.currentTarget) setHelpOpen(false) }}
      >
        <div className="shortcut-dialog-body">
          <header className="shortcut-dialog-header">
            <h2 id="shortcut-title">{t('about.keyboardTitle')}</h2>
            <button type="button" className="icon-button" aria-label={s('keys.dismiss')} onClick={() => setHelpOpen(false)}>
              <Icon name="cross" size={18} />
            </button>
          </header>
          {helpOpen && (
            <>
              <SchemePicker value={scheme} onChange={changeScheme} />
              <div className="key-diagram">
                <div className="key-layouts">
                  {layouts.filter(layout => scheme === 'both' || layout === scheme).map(layout =>
                    <NavigationKeys key={layout} layout={layout} diagram />
                  )}
                </div>
                <span>{t(scheme === 'both' ? 'keys.either' : 'keys.navigate')}</span>
                <Keycap name="Space" />
                <span>{t('keys.space')}</span>
              </div>
              <ShortcutList />
            </>
          )}
        </div>
      </dialog>
    </>
  )
}
