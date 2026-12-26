// Pages by the URL's hash, so the app stays a set of static files:
// #/ home, #/practice the current in-memory session, #/search?q=, #/word/银行, #/character/行, #/about, #/sources,
// #/placement, #/skipped, #/import, #/settings.

import { useEffect, useState } from 'react'

export type Route =
  | { page: 'home' }
  | { page: 'practice' }
  | { page: 'search'; query: string }
  | { page: 'word'; word: string }
  | { page: 'character'; character: string }
  | { page: 'about' }
  | { page: 'sources' }
  | { page: 'placement' }
  | { page: 'skipped' }
  | { page: 'import' }
  | { page: 'settings' }

/** A location hash in ('#/word/%E9%93%B6%E8%A1%8C'); the page it names out. Anything unknown is home. */
export function parseRoute(hash: string): Route {
  const path = hash.replace(/^#\/?/, '')
  const [head, ...rest] = path.split('/')
  const [name, queryString = ''] = head.split('?')
  if (name === 'practice') return { page: 'practice' }
  if (name === 'search') return { page: 'search', query: new URLSearchParams(queryString).get('q') ?? '' }
  if (name === 'word' || name === 'character') {
    try {
      const value = decodeURIComponent(rest.join('/'))
      if (value) return name === 'word' ? { page: 'word', word: value } : { page: 'character', character: value }
    } catch {
      // A malformed percent escape in a shared link should not break the app.
      return { page: 'home' }
    }
  }
  if (name === 'sources') return { page: 'sources' }
  if (name === 'about') return { page: 'about' }
  if (name === 'placement') return { page: 'placement' }
  if (name === 'skipped') return { page: 'skipped' }
  if (name === 'import') return { page: 'import' }
  if (name === 'settings') return { page: 'settings' }
  return { page: 'home' }
}

/** A page in; its hash out. */
export function href(route: Route): string {
  switch (route.page) {
    case 'home':
      return '#/'
    case 'search':
      return route.query ? `#/search?q=${encodeURIComponent(route.query)}` : '#/search'
    case 'word':
      return `#/word/${encodeURIComponent(route.word)}`
    case 'character':
      return `#/character/${encodeURIComponent(route.character)}`
    default:
      return `#/${route.page}`
  }
}

export function navigate(route: Route): void {
  window.location.hash = href(route)
}

/** The current page, updated when the hash changes. */
export function useRoute(): [Route, (route: Route) => void] {
  const [route, setRoute] = useState<Route>(() => parseRoute(window.location.hash))
  useEffect(() => {
    const update = () => setRoute(parseRoute(window.location.hash))
    window.addEventListener('hashchange', update)
    update() // the address may have changed since the first render
    return () => window.removeEventListener('hashchange', update)
  }, [])
  // Commit the new URL and the card together. Waiting for hashchange
  // would leave Home listening to the first key intended for the card.
  function openPage(next: Route) {
    window.history.pushState(null, '', href(next))
    setRoute(next)
  }
  return [route, openPage]
}
