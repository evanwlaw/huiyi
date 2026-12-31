// The page shell (docs/design/DESIGN.md): the HUIYI lockup, one shared
// navigation and the philosophy panel around the workspace.
//
// One grid positions navigation, content, philosophy and footer on every route.
// The same navigation serves as the mobile menu and the persistent rail.

import { composing } from './keys.ts'
import { FeedbackButton } from './feedback/feedback.tsx'
import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { BrandText, useText } from './i18n.tsx'
import { Icon, type IconName } from './icons.tsx'
import type { MessageKey } from './messages.ts'
import type { Appearance, Language, Preferences } from './prefs.ts'
import { href, type Route } from './route.ts'

interface Destination {
  page: 'home' | 'search' | 'placement' | 'about' | 'sources' | 'settings'
  label: MessageKey
  icon: IconName
}

const INFORMATION = [
  { page: 'about', label: 'nav.about', icon: 'info' },
  { page: 'sources', label: 'nav.sources', icon: 'book' },
  { page: 'settings', label: 'nav.settings', icon: 'settings' },
] as const

const DESTINATIONS: Destination[] = [
  { page: 'home', label: 'nav.home', icon: 'home' },
  { page: 'search', label: 'nav.search', icon: 'search' },
  { page: 'placement', label: 'nav.placement', icon: 'skip' },
  ...INFORMATION,
]

// The navigation name stays Home in all three modes, even during a session.
// Placement instructions still use the localized return action.
function DestinationLabel({ label }: { label: MessageKey }) {
  const { t } = useText()
  return label === 'nav.home' ? <span lang="en">Home</span> : <span>{t(label)}</span>
}

/** The destination a page belongs to: word and character pages sit under Search. */
function section(route: Route): Destination['page'] {
  if (route.page === 'practice' || route.page === 'import' || route.page === 'skipped' || route.page === 'progress' || route.page === 'familiar' || route.page === 'known') return 'home'
  if (route.page === 'word' || route.page === 'character') return 'search'
  if (route.page === 'privacy') return 'about'
  return route.page
}

const WIDE = '(min-width: 768px)'

export function Shell({
  route,
  preferences,
  onPreferences,
  session,
  top,
  children,
}: {
  route: Route
  preferences: Preferences
  onPreferences: (change: Partial<Preferences>) => void
  /** A study session's header: when given, the page is the session's card. */
  session?: ReactNode
  /** A bar over the page's content: the way back to an open session. */
  top?: ReactNode
  children: ReactNode
}) {
  const { t, s } = useText()
  const [open, setOpen] = useState(false)
  const [themeOpen, setThemeOpen] = useState(false)
  const menuButton = useRef<HTMLButtonElement>(null)
  const navigation = useRef<HTMLDivElement>(null)
  const current = section(route)

  // Close the menu when the page changes or the rail takes over. If focus was
  // left in the header or footer, it moves to the new page's content.
  const firstRoute = useRef(true)
  const previous = useRef(route)
  // Browser Back has an entry per visit. Explicit return links create a new
  // entry, so also keep the last position for each list in this tab.
  const positions = useRef(new Map<string, { link: string; y: number }>())
  function rememberPosition(event: MouseEvent<HTMLElement>) {
    const link = (event.target as Element).closest<HTMLAnchorElement>('.stat a, .breakdown a, .progress-pages a, .skipped-words a')
    if (!link || event.metaKey || event.ctrlKey || event.shiftKey) return
    const position = { link: link.hash, y: window.scrollY }
    positions.current.set(href(route), position)
    window.history.replaceState({ ...window.history.state, progressPosition: position }, '')
  }
  useEffect(() => {
    setOpen(false)
    setThemeOpen(false)
    if (firstRoute.current) {
      firstRoute.current = false
      return
    }
    const last = previous.current
    previous.current = route
    const fromList = last.page === 'progress' || last.page === 'skipped'
    const returning = route.page === 'home' ? fromList
      : (route.page === 'progress' || route.page === 'skipped') &&
        (last.page === 'word' || last.page === 'character' || (last.page === 'progress' && last.reading))
    const position = window.history.state?.progressPosition ?? (returning && positions.current.get(href(route)))
    const target = route.page === 'home' && fromList
      ? document.getElementById(last.page === 'skipped' ? 'skipped' : last.topic)
      : (route.page === 'progress' || route.page === 'skipped') && position
        ? [...document.querySelectorAll<HTMLAnchorElement>('.breakdown a, .progress-pages a, .skipped-words a')].find(link => link.hash === position.link)
        : null
    if (target) {
      target.focus({ preventScroll: true })
      if (position) window.scrollTo(0, position.y)
      const rect = target.getBoundingClientRect()
      if (rect.bottom <= 0 || rect.top >= window.innerHeight) target.scrollIntoView({ block: 'nearest' })
      return
    }
    const active = document.activeElement
    if (!(active instanceof HTMLInputElement)) window.scrollTo(0, 0)
    if (!active || active === document.body || active.closest('.masthead, .site-footer')) {
      document.getElementById('main')?.focus({ preventScroll: true })
    }
  }, [route])
  useEffect(() => {
    const media = window.matchMedia?.(WIDE)
    if (!media) return
    const onChange = () => {
      setOpen(false)
      setThemeOpen(false)
      if (!media.matches && navigation.current?.contains(document.activeElement)) menuButton.current?.focus()
    }
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [])

  // Escape closes the innermost open thing first; only then does it reach the
  // page's own Esc shortcut. Captured so it runs before that shortcut.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || composing(event) || event.repeat) return
      if (themeOpen) {
        event.preventDefault()
        setThemeOpen(false)
        document.getElementById('theme-trigger')?.focus()
      } else if (open) {
        event.preventDefault()
        setOpen(false)
        menuButton.current?.focus()
      }
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [open, themeOpen])

  // A tap outside closes the menu and the appearance choices.
  useEffect(() => {
    if (!open && !themeOpen) return
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node
      if (themeOpen && !document.getElementById('quick-theme')?.contains(target)) setThemeOpen(false)
      if (open && !navigation.current?.contains(target) && !menuButton.current?.contains(target)) setOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [open, themeOpen])

  const skipLink = (
    <a
      className="skip-link"
      href="#main"
      onClick={(event) => {
        event.preventDefault()
        document.getElementById('main')?.focus()
      }}
    >
      {t('skip.content')}
    </a>
  )

  return (
    <div className={session ? 'shell studying' : 'shell'}>
      {skipLink}
      <div className="sidebar-track">
        <header
          className="masthead"
          onBlur={(event) => {
            if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) {
              setOpen(false)
              setThemeOpen(false)
            }
          }}
        >
          <BrandLockup />
          <button
            ref={menuButton}
            type="button"
            className="menu-button"
            aria-expanded={open}
            aria-controls="site-navigation"
            aria-label={s('nav.menu')}
            onClick={() => {
              setThemeOpen(false)
              setOpen((value) => !value)
            }}
          >
            <Icon name={open ? 'cross' : 'menu'} size={24} />
          </button>
          <div
            className="navigation"
            id="site-navigation"
            ref={navigation}
            data-open={open || undefined}
            data-blocks-shortcuts={open ? '' : undefined}
          >
            <nav aria-label={s('nav.label')}>
              <ul>
                {DESTINATIONS.map((destination) => (
                  <li key={destination.page}>
                    <a
                      href={href(destination.page === 'search' ? { page: 'search', query: '' } : { page: destination.page })}
                      aria-current={current === destination.page ? 'page' : undefined}
                      onClick={() => setOpen(false)}
                    >
                      <Icon name={destination.icon} size={20} />
                      <DestinationLabel label={destination.label} />
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
            {route.page !== 'settings' && (
              <QuickPreferences
                preferences={preferences}
                onPreferences={onPreferences}
                themeOpen={themeOpen}
                setThemeOpen={setThemeOpen}
              />
            )}
          </div>
        </header>
      </div>
      <main className="workspace" id="main" tabIndex={-1} onClickCapture={rememberPosition}>
        {session ?? top}
        {children}
      </main>
      <div className="philosophy-track">
        <Philosophy />
      </div>
      <SiteFooter />
    </div>
  )
}

/** HUIYI, with the vermilion underline under HUI only; 回忆 → 会意; the English tagline. */
function BrandLockup() {
  const { avoids } = useText()
  return (
    <a className="brand" href={href({ page: 'home' })} aria-label="HUIYI — Home" lang="en">
      <span className="wordmark">
        <span className="wordmark-hui">HUI</span>YI
      </span>
      <span className="brand-subtitle" lang="zh-CN">
        {!avoids('回忆会意') && (
          <>
            <span className="remember"><BrandText text="回忆" reading="huí yì" /></span>
            <span className="arrow" aria-hidden="true">→</span>
            <BrandText text="会意" reading="huì yì" />
          </>
        )}
      </span>
      <span className="brand-tagline">From remembering to understanding</span>
    </a>
  )
}

function SiteFooter() {
  return (
    <footer className="site-footer">
      <BrandLockup />
      <div className="footer-links">
        {INFORMATION.map(({ page, label }) => (
          <a key={page} href={href({ page })}><DestinationLabel label={label} /></a>
        ))}
        <a href={href({ page: 'privacy' })}><DestinationLabel label="nav.privacy" /></a>
        <FeedbackButton />
      </div>
    </footer>
  )
}

function Philosophy() {
  const { s, avoids } = useText()
  return (
    <aside className="philosophy" aria-label={s('philosophy.label')}>
      <div className="statement">
        <p className="eyebrow" lang="en">HUIYI / Philosophy</p>
        <p className="philosophy-zh" lang="zh-CN">
          {!avoids('不止于回忆更在会意') && (
            <>
              <BrandText text="不止于回忆，" reading="bù zhǐ yú huí yì" />
              <br />
              <span className="emphasis"><BrandText text="更在于会意。" reading="gèng zài yú huì yì" /></span>
            </>
          )}
        </p>
        <p className="philosophy-en" lang="en">
          Not just remembering,
          <br />
          <span className="emphasis">but understanding.</span>
        </p>
      </div>
      <div className="philosophy-art" aria-hidden="true" />
    </aside>
  )
}

/** One order everywhere: EN / 中文 / 拼音. Each name is written in its own language. */
const LANGUAGES: { value: Language; short: string; full: string; label: MessageKey; lang: string }[] = [
  { value: 'en', short: 'EN', full: 'English', label: 'language.en', lang: 'en' },
  { value: 'zh', short: '中文', full: '中文', label: 'language.zh', lang: 'zh-CN' },
  { value: 'zh-pinyin', short: '拼音', full: '中文 + 拼音', label: 'language.pinyin', lang: 'zh-CN' },
]

export const APPEARANCES: { value: Appearance; label: MessageKey; icon: IconName }[] = [
  { value: 'light', label: 'theme.light', icon: 'sun' },
  { value: 'dark', label: 'theme.dark', icon: 'moon' },
  { value: 'system', label: 'theme.system', icon: 'monitor' },
]

/** The menu's quiet preference row: EN / 中文 / 拼音, and one icon that opens Light / Dark / System. */
function QuickPreferences({
  preferences,
  onPreferences,
  themeOpen,
  setThemeOpen,
}: {
  preferences: Preferences
  onPreferences: (change: Partial<Preferences>) => void
  themeOpen: boolean
  setThemeOpen: (open: boolean) => void
}) {
  const { t, s } = useText()
  const popover = useRef<HTMLDivElement>(null)
  const currentTheme = APPEARANCES.find((each) => each.value === preferences.appearance)!
  useEffect(() => {
    if (themeOpen) popover.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus()
  }, [themeOpen])
  return (
    <section className="quick-preferences" aria-label={s('prefs.quick')}>
      <LanguagePicker compact language={preferences.language} onChange={(language) => onPreferences({ language })} />
      <div className="quick-theme" id="quick-theme">
        <button
          id="theme-trigger"
          type="button"
          className="theme-trigger"
          aria-expanded={themeOpen}
          aria-controls="theme-popover"
          aria-label={s('prefs.appearanceNow', { theme: s(currentTheme.label) })}
          title={s('prefs.appearanceNow', { theme: s(currentTheme.label) })}
          onClick={() => setThemeOpen(!themeOpen)}
        >
          <Icon name={currentTheme.icon} size={16} />
        </button>
        <div
          className="theme-popover"
          id="theme-popover"
          role="group"
          aria-label={s('prefs.appearance')}
          ref={popover}
          hidden={!themeOpen}
          data-blocks-shortcuts={themeOpen ? '' : undefined}
        >
          {APPEARANCES.map((each) => (
            <button
              key={each.value}
              type="button"
              aria-pressed={preferences.appearance === each.value}
              onClick={() => {
                onPreferences({ appearance: each.value })
                setThemeOpen(false)
                document.getElementById('theme-trigger')?.focus()
              }}
            >
              <Icon name={each.icon} size={16} />
              <span>{t(each.label)}</span>
              <span className="selected-mark">
                {preferences.appearance === each.value && <Icon name="check" size={14} />}
              </span>
            </button>
          ))}
        </div>
      </div>
    </section>
  )
}

/** EN / 中文 / 拼音: compact in the menu, labelled in Settings. */
export function LanguagePicker({ language, onChange, compact = false }: { language: Language; onChange: (language: Language) => void; compact?: boolean }) {
  const { s, avoids } = useText()
  function buttonText(each: (typeof LANGUAGES)[number]) {
    const text = compact ? each.short : each.full
    if (!avoids(text)) return text
    if (each.value === 'zh') return '汉语'
    return avoids('音') ? '拼读' : '注音'
  }
  return (
    <div className={`language-picker ${compact ? 'compact' : ''}`} role="group" aria-label={s('prefs.language')}>
      {LANGUAGES.map((each) => (
        <button
          key={each.value}
          type="button"
          lang={each.lang}
          aria-pressed={language === each.value}
          aria-label={compact || avoids(each.full) ? s(each.label) : undefined}
          onClick={() => onChange(each.value)}
        >
          {buttonText(each)}
        </button>
      ))}
    </div>
  )
}
