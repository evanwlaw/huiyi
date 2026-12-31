import { useEffect, useState } from 'react'
import { createIdentityResolver, type CatalogRow, type IdentityRef, type SenseTarget } from './model/dictionaryIdentity.ts'
import { currentReading } from './model/curriculum.ts'
import type { ResolveSense } from './model/familiarity.ts'
import type { AppData, Lesson } from './model/types.ts'

export interface ReportSense {
  target: SenseTarget
  form: string
  display: string
  label: string
  /** The character the marking page lists the word under, if it lists it. */
  group?: string
}

export interface FamiliarityPack {
  resolve: ResolveSense
  forWord(word: string): readonly ReportSense[]
  forLesson(lesson: Lesson): ReportSense | undefined
  senses: readonly ReportSense[]
  /** The marking page's groups, in the order it shows them. */
  groups: readonly { character: string; senses: readonly ReportSense[] }[]
}

const isObject = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value)
const text = (value: unknown): value is string => typeof value === 'string' && !!value.trim()
const sameRef = (left: IdentityRef, right: IdentityRef) => JSON.stringify(left) === JSON.stringify(right)
const rowKey = ({ head, form, pinyin, category }: CatalogRow) => JSON.stringify([head, form, pinyin, category])

/** A private catalog and a pinned registry in. A row must also exist exactly in the loaded course. */
export function readFamiliarityPack(input: unknown, data: AppData): FamiliarityPack | undefined {
  if (!isObject(input) || !isObject(input.registry) || !Array.isArray(input.rows) || !Array.isArray(input.senses) ||
      typeof input.snapshot !== 'string' || !/^[a-f0-9]{64}$/.test(input.snapshot) || input.registry.snapshot !== input.snapshot) return

  const rows = new Map<string, CatalogRow & { display: string }>()
  for (const row of input.rows as unknown[]) {
    if (!isObject(row)) return
    const { head, form, pinyin, category, display } = row
    if (!text(head) || !text(form) || !text(pinyin) || !text(display) || (category !== 'entry' && category !== 'surname')) return
    const entries = data.words.get(head)?.entries?.filter(entry =>
      entry.traditional === form && entry.pinyin === pinyin && (entry.is_surname ? 'surname' : 'entry') === category)
    if (entries?.length !== 1 || entries[0].display !== display) return
    const key = rowKey({ head, form, pinyin, category })
    if (rows.has(key)) return
    rows.set(key, { head, form, pinyin, category, display })
  }

  let resolveExact: ResolveSense
  try {
    resolveExact = createIdentityResolver(input.registry, rows.values())
  } catch {
    return
  }
  // A mark saved under a reading that was corrected since still names its sense.
  const resolve: ResolveSense = (target) => {
    if (!isObject(target) || !text(target.word) || !text(target.pinyin)) return resolveExact(target)
    const pinyin = currentReading(target.word, target.pinyin, data)
    return resolveExact(pinyin === target.pinyin ? target : { ...target, pinyin })
  }
  const words = new Map<string, ReportSense[]>()
  const lessons = new Map<string, ReportSense>()
  const seen = new Set<string>()
  const all: ReportSense[] = []
  const order = input.groups ?? []
  if (!Array.isArray(order) || !order.every(text) || new Set(order).size !== order.length) return
  const groups = new Map<string, ReportSense[]>(order.map(character => [character, []]))
  for (const sense of input.senses as unknown[]) {
    if (!isObject(sense) || !Array.isArray(sense.ref) || !text(sense.label) ||
        (sense.lesson !== undefined && sense.lesson !== true) ||
        (sense.group !== undefined && !(text(sense.group) && groups.has(sense.group)))) return
    const identity = resolve(sense.ref)
    if (identity.status !== 'active' || !sameRef(identity.ref, sense.ref)) return
    const row = rows.get(JSON.stringify(identity.ref.slice(1, 5)))!
    const key = JSON.stringify(identity.ref)
    if (seen.has(key)) return
    seen.add(key)

    const option: ReportSense = { target: identity.target, display: row.display, form: row.form, label: sense.label }
    if (text(sense.group)) {
      option.group = sense.group
      groups.get(sense.group)!.push(option)
    }
    all.push(option)
    const options = words.get(row.head) ?? []
    options.push(option)
    words.set(row.head, options)
    if (sense.lesson) {
      const word = data.words.get(row.head)!
      const lessonKey = `${row.head}|${row.pinyin}`
      if (row.category !== 'entry' || word.pinyin !== row.pinyin || (word.traditional || row.head) !== row.form ||
          !data.lessonByAnchor.has(lessonKey) || lessons.has(lessonKey)) return
      lessons.set(lessonKey, option)
    }
  }
  return {
    resolve,
    forWord: word => words.get(word) ?? [],
    forLesson: lesson => lessons.get(`${lesson.word}|${lesson.pinyin}`),
    senses: all,
    groups: [...groups].flatMap(([character, senses]) => senses.length ? [{ character, senses }] : []),
  }
}

/**
 * The pack at `source`, read again on focus until it has loaded. An absent or
 * invalid pack leaves history untouched. `live`: a local preview being edited,
 * so a later failure withdraws the pack; the app's own file keeps the copy it
 * has, so going offline changes nothing.
 */
export function useFamiliarityPack(data: AppData | null, source: string | undefined, live: boolean): { pack?: FamiliarityPack; isLoading: boolean } {
  const [pack, setPack] = useState<FamiliarityPack>()
  const [isLoading, setLoading] = useState(!!source)
  useEffect(() => {
    if (!data || !source) {
      setPack(undefined)
      setLoading(!!source)
      return
    }
    if (!URL.canParse(source, window.location.href)) return setLoading(false)

    const url = new URL(source, window.location.href)
    if (url.origin !== window.location.origin) return setLoading(false)
    let active: AbortController | undefined
    let last: string | undefined
    const refresh = async () => {
      if (!live && last !== undefined) return
      active?.abort()
      const request = active = new AbortController()
      try {
        const response = await fetch(url, { signal: request.signal, cache: 'no-store' })
        if (!response.ok) throw new Error('Dictionary preview unavailable.')
        const raw = await response.text()
        if (request.signal.aborted || raw === last) return
        last = raw
        setPack(readFamiliarityPack(JSON.parse(raw), data))
        setLoading(false)
      } catch {
        if (!request.signal.aborted) {
          last = undefined
          setPack(undefined)
          setLoading(false)
        }
      }
    }
    void refresh()
    window.addEventListener('focus', refresh)
    return () => {
      active?.abort()
      window.removeEventListener('focus', refresh)
    }
  }, [data, source, live])
  return { pack, isLoading }
}
