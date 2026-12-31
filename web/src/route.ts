// Pages by the URL's hash, so the app stays a set of static files:
// #/ home, #/progress/wordsIntroduced, #/practice the current in-memory session, #/search?q=, #/word/银行, #/character/行?as=hang2, #/about, #/sources, #/privacy,
// #/placement, #/skipped, #/import, #/settings, #/familiar, #/known.

import { useEffect, useState } from 'react'

import type { progressLists } from './model/session.ts'

export type Topic = keyof ReturnType<typeof progressLists>
export type ProgressRoute = { page: 'progress'; topic: Topic; part?: number; reading?: string }

export type DictionaryOrigin = ProgressRoute | { page: 'skipped' } | { page: 'known' }

function progressRoute(topic: string, params: URLSearchParams): ProgressRoute | undefined {
  const topics: Topic[] = ['lessonsDone', 'readingsIntroduced', 'readingsRecognized', 'wordsIntroduced', 'wordsMastered', 'newVocabulary']
  const name = topics.find(each => each === topic)
  if (!name) return
  const part = Number(params.get('part'))
  return {
    page: 'progress', topic: name,
    part: Number.isSafeInteger(part) && part > 1 ? part : undefined,
    reading: name.startsWith('readings') ? params.get('reading') || undefined : undefined,
  }
}

export type Route =
  | ProgressRoute
  | { page: 'home' }
  | { page: 'practice' }
  | { page: 'search'; query: string }
  /** `reading`: the character reading the learner came from, shown first. Only its form is checked here. */
  | { page: 'word'; word: string; reading?: string; from?: DictionaryOrigin }
  | { page: 'character'; character: string; reading?: string; from?: DictionaryOrigin }
  | { page: 'about' }
  | { page: 'sources' }
  | { page: 'privacy' }
  | { page: 'placement' }
  | { page: 'skipped' }
  | { page: 'import' }
  | { page: 'settings' }
  /** "Words you know by ear"; `group` counts from 1. */
  | { page: 'familiar'; group?: number }
  /** The words marked there as used or understood. */
  | { page: 'known' }

/** A location hash in ('#/word/%E9%93%B6%E8%A1%8C'); the page it names out. Anything unknown is home. */
export function parseRoute(hash: string): Route {
  const path = hash.replace(/^#\/?/, '')
  const [address, queryString] = path.split('?')
  const [name, ...rest] = address.split('/')
  const params = new URLSearchParams(queryString)
  if (name === 'progress') return progressRoute(rest[0], params) ?? { page: 'home' }
  if (name === 'practice') return { page: 'practice' }
  if (name === 'search') return { page: 'search', query: params.get('q') ?? '' }
  if (name === 'word' || name === 'character') {
    try {
      const value = decodeURIComponent(rest.join('/'))
      const origin = params.get('from')
      const from: DictionaryOrigin | undefined = origin === 'skipped' || origin === 'known' ? { page: origin } : progressRoute(origin ?? '', params)
      const hint = params.get('as') ?? ''
      const reading = Array.from(value).length === 1 && /^[a-zü]+[1-5]$/.test(hint) ? hint : undefined
      if (value) return name === 'word' ? { page: 'word', word: value, reading, from } : { page: 'character', character: value, reading, from }
    } catch {
      // A malformed percent escape in a shared link should not break the app.
      return { page: 'home' }
    }
  }
  if (name === 'sources') return { page: 'sources' }
  if (name === 'privacy') return { page: 'privacy' }
  if (name === 'about') return { page: 'about' }
  if (name === 'placement') return { page: 'placement' }
  if (name === 'skipped') return { page: 'skipped' }
  if (name === 'import') return { page: 'import' }
  if (name === 'settings') return { page: 'settings' }
  if (name === 'known') return { page: 'known' }
  if (name === 'familiar') {
    const group = Number(params.get('group'))
    return { page: 'familiar', group: Number.isSafeInteger(group) && group > 1 ? group : undefined }
  }
  return { page: 'home' }
}

/** A page in; its hash out. */
export function href(route: Route): string {
  const source = route.page === 'word' || route.page === 'character' ? route.from : undefined
  const list = route.page === 'progress' ? route : source?.page === 'progress' ? source : undefined
  const params = new URLSearchParams()
  if ((route.page === 'word' || route.page === 'character') && route.reading) params.set('as', route.reading)
  if (source) params.set('from', source.page === 'progress' ? source.topic : source.page)
  if (list?.part && list.part > 1) params.set('part', String(list.part))
  if (list?.reading) params.set('reading', list.reading)
  if (route.page === 'familiar' && route.group && route.group > 1) params.set('group', String(route.group))
  const suffix = params.size ? '?' + params : ''
  switch (route.page) {
    case 'home':
      return '#/'
    case 'search':
      return route.query ? `#/search?q=${encodeURIComponent(route.query)}` : '#/search'
    case 'progress':
      return `#/progress/${route.topic}${suffix}`
    case 'word':
      return `#/word/${encodeURIComponent(route.word)}${suffix}`
    case 'character':
      return `#/character/${encodeURIComponent(route.character)}${suffix}`
    case 'familiar':
      return `#/familiar${suffix}`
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
