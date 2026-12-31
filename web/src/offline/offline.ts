// The page's side of offline use: starts the service worker (sw.ts), asks
// for new versions, and knows when one is ready.
//
// The page is served from the copy of one version and stays on it until it is
// loaded again. App.tsx decides when that may happen by itself.

import { useEffect, useSyncExternalStore } from 'react'

/** none: no copy on this device. ready: this version opens without a connection. update: a newer version is on the device. */
export type OfflineState = 'none' | 'ready' | 'update'

const CHECK_EVERY = 60 * 60_000
const CHECK_AGAIN_AFTER = 10 * 60_000
const TRIED = 'huiyi.updated'

let state: OfflineState = 'none'
let newest = ''
const listeners = new Set<() => void>()

/** The version of this page, put there by the build. */
const pageVersion = () => document.querySelector<HTMLMetaElement>('meta[name="huiyi-build"]')?.content

async function removeEverything() {
  for (const registration of await navigator.serviceWorker.getRegistrations()) await registration.unregister()
  for (const name of await caches.keys()) if (name.startsWith('huiyi-')) await caches.delete(name)
}

/** Called once, when the app starts. Does nothing in a development server, or where service workers are not available. */
export function startOffline() {
  const { serviceWorker } = navigator
  if (!serviceWorker || !import.meta.env.PROD) return
  if (!__OFFLINE__) {
    void removeEverything().catch(() => {})
    return
  }
  const mine = pageVersion()
  serviceWorker.addEventListener('message', ({ data }: MessageEvent<{ huiyi?: unknown; isAnswer?: boolean }>) => {
    if (data?.huiyi === null) { // offline use was switched off, and the copies are gone
      newest = ''
      state = 'none'
    } else if (typeof data?.huiyi === 'string') {
      // This page came past the worker (Shift+reload), so it may be the newer one: the worker says so once it has caught up.
      if (data.isAnswer && data.huiyi !== mine && !serviceWorker.controller) return
      newest = data.huiyi
      state = newest === mine ? 'ready' : 'update'
    } else return
    listeners.forEach((listener) => listener())
  })
  serviceWorker.startMessages?.()
  // Not only the controller: a page loaded with Shift+reload has none.
  void serviceWorker.ready.then(({ active }) => active?.postMessage('version'))
  const register = () => serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, { updateViaCache: 'none' })
  register().catch(() => {}) // refused, or no storage: the app goes on online
  let checked = Date.now()
  const check = () => {
    if (document.visibilityState === 'hidden' || Date.now() - checked < CHECK_AGAIN_AFTER) return
    checked = Date.now()
    serviceWorker.getRegistration().then((registration) => registration ? registration.update() : register()).catch(() => {}) // the next check
  }
  window.addEventListener('focus', check)
  window.addEventListener('online', check)
  document.addEventListener('visibilitychange', check)
  window.setInterval(check, CHECK_EVERY)
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
export const useOffline = (): OfflineState => useSyncExternalStore(subscribe, () => state)

/**
 * Loads the new version by itself, once, while nobody is looking and there is
 * nothing to lose. `isBusy`: an open session, unsaved answers, unsent text.
 */
export function useQuietUpdate(isBusy: boolean) {
  const offline = useOffline()
  useEffect(() => {
    if (offline !== 'update' || isBusy) return
    const update = () => {
      if (document.visibilityState !== 'hidden' || document.querySelector('dialog[open]')) return
      try {
        if (sessionStorage.getItem(TRIED) === newest) return
        sessionStorage.setItem(TRIED, newest)
      } catch {
        return // it could not be stopped from happening again and again
      }
      window.location.reload()
    }
    update()
    document.addEventListener('visibilitychange', update)
    return () => document.removeEventListener('visibilitychange', update)
  }, [offline, isBusy])
}

/** Keeps a clip that was just played, whole, for the next time without a connection. */
export async function keepClip(url: string): Promise<void> {
  if (!navigator.serviceWorker?.controller) return
  try {
    const clips = await caches.open('huiyi-clips')
    if (await clips.match(url)) return
    const response = await fetch(url)
    if (response.status === 200) await clips.put(url, response)
  } catch { /* no space or no connection: it plays online */ }
}
