// One keyboard cursor for the visible activity. Native button activation
// handles clicks, taps and Tab navigation independently of this cursor.
import { useContext, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { ControlHint, keysByLayout } from './keycaps.tsx'
import { acceptSpace, activatesFocused, blocked, composing, KeyboardContext, isTyping, PRIMARY, showKeyboardHints } from './keys.ts'

// Read the plain text paired with visual ruby, keeping the label and hint separate.
function buttonAnnouncement(button: HTMLButtonElement): string {
  const label = button.getAttribute('aria-label')
  if (label !== null) return label
  const copy = button.cloneNode(true) as HTMLButtonElement
  copy.querySelectorAll('[aria-hidden="true"]').forEach(node => node.remove())
  return Array.from(copy.childNodes, node => node.textContent).join(' ').trim()
}

// Derive rows from rendered buttons, including wrapping and the wide
// Next and Finish buttons below the placement grid.
function move(buttons: HTMLButtonElement[], cursor: number, direction: number) {
  const rows: number[][] = []
  const boxes = buttons.map(button => button.getBoundingClientRect())
  boxes.forEach((box, i) => {
    if (!i || box.top >= boxes[i - 1].bottom) rows.push([])
    rows[rows.length - 1].push(i)
  })
  if (cursor < 0) {
    if (direction === 0) return buttons.length - 1
    if (direction === 3) return rows[0][rows[0].length - 1]
    return 0
  }
  const row = rows.findIndex(indices => indices.includes(cursor))
  if (direction === 1 || direction === 3) {
    const next = cursor + (direction === 1 ? -1 : 1)
    return rows[row].includes(next) ? next : cursor
  }
  const next = rows[row + (direction === 0 ? -1 : 1)]
  if (!next) return cursor
  const center = (i: number) => boxes[i].left + boxes[i].width / 2
  const distance = (i: number) => Math.abs(center(i) - center(cursor))
  return next.reduce((a, b) => distance(a) <= distance(b) ? a : b)
}

export function Controls({ children, primary = -1, enabled = true, reveal = false }: {
  children: ReactNode
  primary?: number
  enabled?: boolean
  reveal?: boolean
}) {
  const { scheme, remember } = useContext(KeyboardContext)
  const root = useRef<HTMLDivElement>(null)
  const [grid, setGrid] = useState(false)
  const [cursor, select] = useState(-1)
  const [announcement, announce] = useState('')
  const [announcementLanguage, setAnnouncementLanguage] = useState<string>()
  // A row of grades can wrap at larger text sizes. Derive the available
  // directions from the same rendered arrangement that move() navigates.
  useLayoutEffect(() => {
    if (!enabled) return
    const group = root.current!
    const buttons = group.querySelectorAll('button')
    if (buttons.length < 2) return
    const measure = () => setGrid(buttons[buttons.length - 1].getBoundingClientRect().top >= buttons[0].getBoundingClientRect().bottom)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(group)
    return () => observer.disconnect()
  }, [enabled, children])

  useLayoutEffect(() => {
    if (!enabled) { announce(''); return }
    const group = root.current!
    const buttons = Array.from(group.querySelectorAll<HTMLButtonElement>('button:not(:disabled):not([aria-disabled="true"])'))
    const selected = buttons[cursor]
    selected?.setAttribute('aria-current', 'true')
    // Follow the answer label's language, never the decorative ruby inside it.
    setAnnouncementLanguage(selected?.querySelector<HTMLElement>(':scope > [lang]')?.lang)
    announce(selected ? buttonAnnouncement(selected) : '')
    function onKey(event: KeyboardEvent) {
      if (event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey ||
          (event.shiftKey && !/^[wasd]$/i.test(event.key)) ||
          composing(event) || isTyping(event.target) || blocked(PRIMARY)) return
      const target = event.target
      if (event.repeat && target instanceof HTMLButtonElement && group.contains(target) &&
          (event.key === 'Enter' || event.key === ' ')) {
        event.preventDefault()
        return
      }
      if (target instanceof HTMLElement && target.closest('.masthead, .site-footer, a, summary, input, button') &&
          !group.contains(target) && target.matches(':focus-visible')) return
      const layout = event.key.startsWith('Arrow') ? 'arrows' : 'wasd'
      const pressed = layout === 'arrows' ? event.key : event.key.toUpperCase()
      const dir = keysByLayout[layout].findIndex(name => name === pressed)
      if (dir >= 0 && buttons.length > 1 && (grid || dir === 1 || dir === 3) &&
          (scheme === 'both' || scheme === layout)) {
        event.preventDefault()
        if (event.repeat) return
        showKeyboardHints(event)
        remember(layout)
        const focused = buttons.indexOf(target as HTMLButtonElement)
        const next = move(buttons, focused >= 0 ? focused : cursor, dir)
        if (focused >= 0) group.focus({ preventScroll: true })
        select(next)
        buttons[next].scrollIntoView({ block: 'nearest' })
        return
      }
      if (event.key !== ' ' || activatesFocused(event)) return
      const action = selected ?? buttons[primary]
      if (!action) return
      event.preventDefault()
      if (event.repeat || !acceptSpace(!!selected)) return
      action.click()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      selected?.removeAttribute('aria-current')
      window.removeEventListener('keydown', onKey)
    }
  }, [cursor, scheme, enabled, primary, children, grid, remember])
  return (
    <div className="activity-controls" ref={root} tabIndex={-1}
      onPointerDown={() => select(-1)}
      onFocus={event => { if (event.target !== root.current) select(-1) }}>
      {children}
      <span className="visually-hidden" role="status" lang={announcementLanguage}>{announcement}</span>
      {enabled && (
        <ControlHint
          selection={primary === 0 ? 'none' : grid ? 'grid' : 'horizontal'}
          action={cursor >= 0 || primary < 0 ? 'keys.confirm' : reveal ? 'keys.reveal' : 'keys.advance'}
        />
      )}
    </div>
  )
}
