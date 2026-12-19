// Interface language: English, Simplified Chinese, or Simplified Chinese
// with pinyin (docs/interface.md, "Interface language and pinyin").
//
// Only the interface is translated. Lesson words, meanings and dictionary
// entries are content and stay as they are. Pinyin annotates the Chinese
// text of a message, never a value filled into it: in 'Sound clue: {character}
// has …' the character is learner content and is never annotated.
//
// The pinyin is visual help: screen readers, which voice the characters
// themselves, get the plain text instead, so accessible names stay plain
// Chinese (设置, not 设 shè 置 zhì) and match what voice control users say.
//
// While a question is open, the card under test sets a guard
// (useAssessmentGuard) that applies to the whole page, navigation included:
// - `withhold`: characters whose pinyin is not shown anywhere. On a card that
//   asks the learner to read 银行, the 行 in 导航 keeps its character but
//   loses its háng.
// - `avoid`: use a different Chinese phrase if the normal wording
//   contains the answer character. English is the last resort.
// Everything else keeps its pinyin, and the guard lifts when the answer shows.
// If the learner leaves an unanswered question for another page (Settings,
// Search), its guard stays on there (App) until the card is answered or the
// session ends: the menu, settings and page text cannot show its pinyin.

import { createContext, Fragment, useContext, useLayoutEffect, type ReactNode } from 'react'
import type { Language } from './prefs.ts'
import { ALTERNATIVES, MESSAGES, type MessageKey } from './messages.ts'

export type Vars = Record<string, string | number>
export type NodeVars = Record<string, ReactNode>

export interface Guard {
  /** Characters shown without their pinyin. */
  withhold: ReadonlySet<string>
  /** Characters never shown in interface text: even in accessible names. */
  avoid: ReadonlySet<string>
}

export interface TextSettings extends Guard {
  language: Language
}

const NONE: ReadonlySet<string> = new Set()
export const NO_GUARD: Guard = { withhold: NONE, avoid: NONE }

export const TextContext = createContext<TextSettings>({ language: 'en', ...NO_GUARD })

/**
 * Where a card reports what its open question tests (App holds the guard):
 * the guard, or null once the answer shows. `unmounted`: the card left the
 * screen without being answered, so App may keep its guard while the
 * learner is on another page.
 */
export const GuardContext = createContext<(guard: Guard | null, unmounted?: boolean) => void>(() => {})

/** Both guards at once: every character either withholds or avoids. */
export function mergeGuards(a: Guard, b: Guard): Guard {
  if (b.withhold.size === 0 && b.avoid.size === 0) return a
  if (a.withhold.size === 0 && a.avoid.size === 0) return b
  return { withhold: new Set([...a.withhold, ...b.withhold]), avoid: new Set([...a.avoid, ...b.avoid]) }
}

const HAN = /\p{Script=Han}/u
const PLACEHOLDER = /\{(\w+)\}/g

/** Han characters of the given texts, as a set. */
export function hanSet(...texts: string[]): Set<string> {
  return new Set(texts.flatMap((text) => Array.from(text).filter((character) => HAN.test(character))))
}

/**
 * While `guard` is given, interface text across the page follows it (see the
 * header). Set before the browser paints, so guarded pinyin is never on
 * screen; lifted when the card passes null (its answer shows) or unmounts.
 */
export function useAssessmentGuard(guard: { withhold?: Iterable<string>; avoid?: Iterable<string> } | null) {
  const setGuard = useContext(GuardContext)
  const withhold = guard ? [...new Set(guard.withhold ?? [])].sort().join('') : ''
  const avoid = guard ? [...new Set(guard.avoid ?? [])].sort().join('') : ''
  const active = guard !== null
  useLayoutEffect(() => {
    setGuard(active ? { withhold: new Set(withhold), avoid: new Set(avoid) } : null)
  }, [active, withhold, avoid, setGuard])
  useLayoutEffect(() => () => setGuard(null, true), [setGuard])
}

function contains(text: string, characters: ReadonlySet<string>): boolean {
  return characters.size > 0 && Array.from(text).some((character) => characters.has(character))
}

/** Resolve the wording and its matching reading together, including plain labels. */
function wording(key: MessageKey, settings: TextSettings, vars: Vars = {}) {
  const message = MESSAGES[key]
  if (settings.language !== 'en') {
    const version = !contains(message.zh, settings.avoid) ? message
      : ALTERNATIVES[key]?.find((candidate) => !contains(candidate.zh, settings.avoid))
    if (version) return { text: version.zh, py: settings.language === 'zh-pinyin' ? version.py : '' }
  }
  return { text: template(key, 'en', vars), py: '' }
}

function label(key: MessageKey, settings: TextSettings, vars: Vars = {}): string {
  return wording(key, settings, vars).text.replace(PLACEHOLDER, (_, name: string) => String(vars[name] ?? ''))
}

/** A message's template in the language, with plural forms chosen from the numbers given. */
export function template(key: MessageKey, language: Language, vars: Vars = {}): string {
  const message = MESSAGES[key]
  if (language !== 'en') return message.zh
  return typeof message.en === 'function' ? message.en(vars) : message.en
}

/** A message as plain text, for attributes such as aria-label and placeholder. */
export function plain(key: MessageKey, language: Language, vars: Vars = {}): string {
  return template(key, language, vars).replace(PLACEHOLDER, (_, name: string) => String(vars[name] ?? ''))
}

/**
 * Text in; one ruby element per Han character, with the next syllable of the
 * reading, except for withheld characters, which stay bare. The ruby is
 * hidden from assistive technology and paired with the plain text, which is
 * what screen readers and voice control get: browsers do not reliably name a
 * button or heading from ruby (Chromium gives none).
 */
function annotateText(
  text: string,
  syllables: string[],
  cursor: { at: number },
  keyPrefix: string,
  withhold: ReadonlySet<string>,
): ReactNode[] {
  const nodes: ReactNode[] = []
  let plainRun = ''
  Array.from(text).forEach((character, index) => {
    if (!HAN.test(character)) {
      plainRun += character
      return
    }
    const syllable = syllables[cursor.at++] ?? ''
    if (withhold.has(character)) {
      plainRun += character
      return
    }
    if (plainRun) nodes.push(plainRun)
    plainRun = ''
    nodes.push(
      <ruby key={`${keyPrefix}-${index}`}>
        {character}
        <rt lang="zh-Latn-pinyin">{syllable}</rt>
      </ruby>,
    )
  })
  if (plainRun) nodes.push(plainRun)
  if (!nodes.some((node) => typeof node !== 'string')) return [text]
  return [
    <span key={`${keyPrefix}-shown`} className="ruby-run" aria-hidden="true">
      {nodes}
    </span>,
    <span key={`${keyPrefix}-read`} className="visually-hidden">
      {text}
    </span>,
  ]
}

/** A message in the current language, with values (text or elements) filled in. */
export function render(key: MessageKey, settings: TextSettings, vars: NodeVars = {}): ReactNode {
  const numbers: Vars = {}
  for (const [name, value] of Object.entries(vars)) if (typeof value === 'number' || typeof value === 'string') numbers[name] = value
  const { text, py } = wording(key, settings, numbers)
  const annotate = !!py
  const syllables = py.split(' ')
  const cursor = { at: 0 }
  const parts = text.split(/(\{\w+\})/)
  const nodes = parts.map((part, index) => {
    const name = /^\{(\w+)\}$/.exec(part)?.[1]
    if (name) return <Fragment key={index}>{vars[name] ?? ''}</Fragment>
    if (!annotate) return part
    return <Fragment key={index}>{annotateText(part, syllables, cursor, String(index), settings.withhold)}</Fragment>
  })
  return annotate ? <span className="pinyin-text">{nodes}</span> : <>{nodes}</>
}

/** The text helpers for the current language: t() for elements, s() for plain strings. */
export function useText() {
  const settings = useContext(TextContext)
  return {
    language: settings.language,
    avoids: (text: string) => contains(text, settings.avoid),
    protectedCharacter: (text: string) => contains(text, settings.withhold) || contains(text, settings.avoid),
    t: (key: MessageKey, vars?: NodeVars) => render(key, settings, vars),
    s: (key: MessageKey, vars?: Vars) => label(key, settings, vars),
  }
}

/**
 * Text helpers for a card whose answer is a character: its own messages
 * avoid that character from the first render, before the page-wide guard takes effect.
 */
export function useTextAvoiding(answer: string) {
  const settings = useContext(TextContext)
  const guarded: TextSettings = { ...settings, avoid: new Set([...settings.avoid, answer]), withhold: new Set([...settings.withhold, answer]) }
  return {
    t: (key: MessageKey, vars?: NodeVars) => render(key, guarded, vars),
    s: (key: MessageKey, vars?: Vars) => label(key, guarded, vars),
  }
}

/** Fixed Chinese brand text with its own reading, annotated in pinyin mode, guarded characters bare. */
export function BrandText({ text, reading }: { text: string; reading: string }) {
  const { language, withhold } = useContext(TextContext)
  if (language !== 'zh-pinyin') return <>{text}</>
  return <span className="pinyin-text">{annotateText(text, reading.split(' '), { at: 0 }, 'brand', withhold)}</span>
}

/** Han characters in, counted (what a message's pinyin must cover). */
export function hanCount(text: string): number {
  return Array.from(text.replace(PLACEHOLDER, '')).filter((character) => HAN.test(character)).length
}
