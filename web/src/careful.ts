// Buttons that change place after a press, and where the keyboard goes then.

import { useEffect, useLayoutEffect, useRef, useState } from 'react'

export const PAUSE_MS = 600 // longer than a double-click

/**
 * Something that changes when buttons appear or move in; false for a moment
 * after each change. A button used while it is false should do nothing: the
 * second click of a double-click on "Keep this copy" would otherwise confirm
 * deleting the other one, unread.
 */
export function useReady(shown: unknown): boolean {
  const [readyFor, setReadyFor] = useState<{ shown: unknown }>({ shown })
  useEffect(() => {
    const timer = setTimeout(() => setReadyFor({ shown }), PAUSE_MS)
    return () => clearTimeout(timer)
  }, [shown])
  return Object.is(readyFor.shown, shown)
}

/**
 * False for a moment after a part first shows: the second tap of a double tap
 * that brought the learner there lands on it. `useReady` covers later changes.
 */
export function useSettled(): boolean {
  const [isSettled, settle] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => settle(true), PAUSE_MS)
    return () => clearTimeout(timer)
  }, [])
  return isSettled
}

/**
 * Ignores mouse and touch presses anywhere for a moment, for a press that
 * leaves for another page: a second tap must not use what appears there.
 * Keyboard presses (no click count) still work.
 */
export function ignorePointerBriefly() {
  const ignore = (event: MouseEvent) => {
    if (event.detail === 0) return
    event.preventDefault()
    event.stopPropagation()
  }
  window.addEventListener('click', ignore, true)
  setTimeout(() => window.removeEventListener('click', ignore, true), PAUSE_MS)
}

let wasPressed = false
let forget: number | undefined
if (typeof window !== 'undefined') {
  window.addEventListener('click', (event) => {
    if (event.detail === 0) return
    wasPressed = true
    window.clearTimeout(forget)
    forget = window.setTimeout(() => { wasPressed = false }, PAUSE_MS)
  }, true)
  window.addEventListener('keydown', () => { wasPressed = false }, true)
}

/** As ignorePointerBriefly, for a change that a mouse or touch press may have caused or not: does nothing after a key. */
export function ignoreSecondTap() {
  if (wasPressed) ignorePointerBriefly()
}

/** What a part of the page shows in; a ref for that part, which takes the focus when it shows something else. */
export function useFocusOnChange<Element extends HTMLElement>(shown: unknown) {
  const part = useRef<Element>(null)
  const last = useRef(shown)
  useEffect(() => {
    if (Object.is(last.current, shown)) return
    last.current = shown
    part.current?.focus({ preventScroll: true })
  }, [shown])
  return part
}

/** A ref for a part of the page; when it goes away with the focus inside, the page content takes the focus. */
export function useFocusReturn<Element extends HTMLElement>() {
  const part = useRef<Element>(null)
  useLayoutEffect(() => {
    const element = part.current
    return () => {
      if (element?.contains(document.activeElement)) setTimeout(() => document.getElementById('main')?.focus({ preventScroll: true }))
    }
  }, [])
  return part
}
