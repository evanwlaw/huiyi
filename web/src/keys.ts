// A shortcut lives only while its action is available. Use the same binding
// for dispatch and hints, including the opt-out for character shortcuts.
import { createContext, useContext, useLayoutEffect, useRef } from 'react'

import type { Controls } from './prefs.ts'

export type Layout = Exclude<Controls, 'both'>

interface KeyboardState {
  scheme: Controls
  layout: Layout
  changeScheme: (scheme: Controls) => void
  remember: (layout: Layout) => void
  helpOpen: boolean
  setHelpOpen: (open: boolean) => void
}

export const KeyboardContext = createContext<KeyboardState>({
  scheme: 'arrows', layout: 'arrows', helpOpen: false,
  changeScheme: () => {}, remember: () => {}, setHelpOpen: () => {},
})
export const CharacterShortcuts = createContext(true)

export interface Shortcut {
  keys: string[] // KeyboardEvent.key values, letters in lower case
  label: string // what the button shows
}

export const PRIMARY: Shortcut = { keys: [' '], label: 'Space' }
export const ENTER: Shortcut = { keys: ['Enter'], label: 'Enter' }
export const ESCAPE: Shortcut = { keys: ['Escape'], label: 'Esc' }
export const HELP = key('H')

/** Suppress a burst across aliases and mutually exclusive answers. */
export const SETTLE_MS = 250

/** A single character in; the shortcut for that key ("n" -> N). */
export function key(character: string): Shortcut {
  return { keys: [character.toLowerCase()], label: character.toUpperCase() }
}

export function characterKey(shortcut: Shortcut): boolean {
  return shortcut.keys.every((value) => value.length === 1 && value !== ' ')
}

export function isTyping(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || target.closest('input:not([type="checkbox"]):not([type="radio"]), textarea, select, [role="textbox"]') !== null)
  )
}

/** Whether Space or Enter is meant for a control focused with the keyboard. */
export function activatesFocused(event: Pick<KeyboardEvent, 'key' | 'target'>): boolean {
  if (event.key !== ' ' && event.key !== 'Enter') return false
  const target = event.target
  if (!(target instanceof HTMLElement) || target.closest('button, a[href], summary, input, [role="button"]') === null) return false
  try {
    return target.matches(':focus-visible')
  } catch {
    return false
  }
}

/** A key event and a shortcut in; whether the event is that shortcut. Shift can produce uppercase letters. */
export function matches(event: Pick<KeyboardEvent, 'key' | 'altKey' | 'ctrlKey' | 'metaKey' | 'shiftKey'>, shortcut: Shortcut): boolean {
  if (event.altKey || event.ctrlKey || event.metaKey || (event.shiftKey && !/^[a-z]$/i.test(event.key))) return false
  const pressed = event.key.length === 1 ? event.key.toLowerCase() : event.key
  return shortcut.keys.includes(pressed)
}

/** Whether the key belongs to an input method composing text (229: the IME's key code). */
export function composing(event: Pick<KeyboardEvent, 'isComposing' | 'keyCode' | 'key'>): boolean {
  return event.isComposing || event.keyCode === 229 || event.key === 'Process'
}

/** Whether something open on the page (a menu, a popover, the shortcut list) takes the keys instead. */
export function blocked(shortcut: Shortcut): boolean {
  if (typeof document === 'undefined') return false
  const open = document.querySelectorAll('[data-blocks-shortcuts], dialog[open], [role="dialog"]:not([hidden])')
  // The shortcut list's own H key must still close it.
  return Array.from(open).some((element) => !(shortcut.keys.includes(HELP.keys[0]) && element.hasAttribute('data-help')))
}

// Pointer media queries set the initial presentation. On touch-oriented
// devices keep the first keyboard signal for this document, even after a
// tap. Browsers cannot tell us whether a physical keyboard is attached.
export function showKeyboardHints(event: KeyboardEvent) {
  if (event.isTrusted && !event.repeat) document.documentElement.dataset.keyboard = ''
}

export function useKeyboardHints() {
  useLayoutEffect(() => {
    // Native focus and activation also count. App shortcuts report their
    // own accepted keys, so unrelated letters and unavailable actions do not.
    const keyboard = (event: KeyboardEvent) => {
      if (composing(event) || isTyping(event.target) || event.altKey || event.ctrlKey || event.metaKey) return
      if (event.key === 'Tab' || (!event.shiftKey && (event.key === ' ' || event.key === 'Enter'))) showKeyboardHints(event)
    }
    window.addEventListener('keydown', keyboard)
    return () => window.removeEventListener('keydown', keyboard)
  }, [])
}

let lastSpace = -Infinity

// One guard across changes of card, including the transition from Home.
export function acceptSpace(deliberate = false) {
  const now = performance.now()
  const accept = deliberate || now - lastSpace >= SETTLE_MS
  lastSpace = now
  return accept
}

/** For a button's onKeyDown. Held down, a key acts once: not on the dialog it opened, nor again and again. */
export const onHeldKey = (event: { repeat: boolean; key: string; target: EventTarget; preventDefault(): void }) => {
  if (event.repeat && (event.key === 'Enter' || event.key === ' ') && (event.target as Element).closest('button')) event.preventDefault()
}

/**
 * Runs the action when the shortcut is pressed, while the calling component
 * is shown. `toggle`: the action switches something on and off, so a quick
 * second press is meant and is not ignored.
 */
export function useShortcut(shortcut: Shortcut | undefined, action: () => void, enabled = true, toggle = false, isMovement = false): void {
  const allowCharacters = useContext(CharacterShortcuts)
  const latest = useRef(action)
  useLayoutEffect(() => {
    latest.current = action
  })
  // Movement keys are the chosen controls, not single-key shortcuts.
  const signature = shortcut && (isMovement || allowCharacters || !characterKey(shortcut)) ? shortcut.keys.join('\u0000') : ''
  useLayoutEffect(() => {
    if (!signature || !enabled) return
    const wanted: Shortcut = { keys: signature.split('\u0000'), label: '' }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || composing(event) || isTyping(event.target) || activatesFocused(event) || !matches(event, wanted)) return
      if (blocked(wanted)) return
      // Tabbing into navigation gives it the keyboard until focus leaves.
      if (characterKey(wanted) && event.target instanceof HTMLElement &&
          event.target.closest('.masthead, .site-footer') && event.target.matches(':focus-visible')) return
      event.preventDefault()
      if (event.repeat) return
      if (!toggle && wanted.keys.includes(' ') && !acceptSpace()) return
      showKeyboardHints(event)
      latest.current()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [signature, enabled, toggle])
}
