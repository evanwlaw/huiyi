// One audio element for the whole app, so clips never overlap. A clip is
// "heard" from the moment sound starts until it stops.

export interface Listener {
  onStart(): void // sound has started
  onStop(): void // it has ended or been stopped, after starting
  onFail(): void // it could not be played
}

let element: HTMLAudioElement | null = null
let current: { owner: object; listener: Listener; isStarted: boolean } | null = null

/** Ends the current clip, playing or still loading; `owner`: only if it is that button's. */
export function stopClip(owner?: object) {
  const playing = current
  if (!playing || (owner && playing.owner !== owner)) return
  current = null
  if (element) {
    element.pause()
    element.removeAttribute('src')
    element.load() // drops a download that is still under way, with its queued events
  }
  if (playing.isStarted) playing.listener.onStop()
}

function fail(playing: NonNullable<typeof current>) {
  if (current !== playing) return
  stopClip()
  playing.listener.onFail()
}

export function playClip(url: string, owner: object, listener: Listener) {
  stopClip()
  element ??= new Audio()
  const playing: NonNullable<typeof current> = { owner, listener, isStarted: false }
  current = playing
  element.onplaying = () => {
    if (current !== playing || playing.isStarted) return
    playing.isStarted = true
    listener.onStart()
  }
  element.onended = () => {
    if (current === playing) stopClip()
  }
  // Paused by the system (a call, headphones removed). A late event from the
  // clip before finds the element playing again and is ignored.
  element.onpause = () => {
    if (current === playing && playing.isStarted && element!.paused) stopClip()
  }
  element.onerror = () => fail(playing)
  element.src = url
  element.play().catch((error: unknown) => {
    // Stopping a clip before it starts rejects the promise; that is not a failure.
    if (!(error instanceof DOMException && error.name === 'AbortError')) fail(playing)
  })
}

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => stopClip())
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') stopClip()
  })
}
