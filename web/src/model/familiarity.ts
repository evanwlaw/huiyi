// Durable spoken reports. The resolver is supplied by the dictionary caller;
// the storage path never loads a lexicon or reads the learner's grades.
import type { IdentityResolution, SenseTarget } from './dictionaryIdentity.ts'
import { canonicalJson } from './events.ts'
import { isWord, isWordPinyin } from './storage.ts'

export type ResolveSense = (input: unknown) => IdentityResolution
export type Familiarity = 'use' | 'understand' | 'sounds' | 'new'
export interface Report {
  id: string
  author: string
  target: SenseTarget
  after: string[]
  value: Familiarity | null
}

export interface ReportWarning {
  reason: 'section' | 'record' | 'ambiguous-id' | 'links' | 'sense'
  original: unknown
}

export interface ReportHistory {
  version: 1
  // Keep invalid rows, including both sides of ID collisions. Validate the
  // union again since another copy may contain a missing predecessor.
  records: unknown[]
  quarantine?: ReportWarning[]
}

export interface ReportSection extends ReportHistory {
  revision: string
  author?: string
}

export interface PendingReports {
  generation: string
  historyKey?: string
  author?: string
  revision: string | undefined
  history: ReportHistory
}

const object = (input: unknown): input is Record<string, unknown> =>
  typeof input === 'object' && input !== null && !Array.isArray(input)
const token = (input: unknown): input is string => typeof input === 'string' && /^[a-zA-Z0-9-]{1,64}$/.test(input)
export { token as isReportToken }

// Invalid metadata never inherits the grade device's old ownership.
export function localReportAuthor(given: unknown, device: string, pending?: string) {
  if (token(given)) return given
  if (token(pending)) return pending
  return given === undefined && token(device) ? device : crypto.randomUUID()
}
const valueOf = (input: unknown): input is Report['value'] =>
  input === null || input === 'use' || input === 'understand' || input === 'sounds' || input === 'new'

function isTarget(input: unknown): input is SenseTarget {
  return object(input) && Object.keys(input).length === 3 && isWord(input.word) && isWordPinyin(input.pinyin) && token(input.sense)
}

export function isReport(input: unknown): input is Report {
  return object(input) && Object.keys(input).length === 5 && token(input.id) && token(input.author) &&
    isTarget(input.target) && valueOf(input.value) && Array.isArray(input.after) &&
    Array.from(input.after).every(token) && new Set(input.after).size === input.after.length
}

export function readReports(raw: unknown): ReportHistory | undefined {
  if (raw === undefined) return
  if (!object(raw) || raw.version !== 1 || !Array.isArray(raw.records) ||
      Object.keys(raw).some((key) => key !== 'version' && key !== 'records' && key !== 'quarantine') ||
      (raw.quarantine !== undefined && (!Array.isArray(raw.quarantine) ||
        !Array.from(raw.quarantine).every((item) => object(item) && item.reason === 'section' && Object.hasOwn(item, 'original')))))
    return { version: 1, records: [], quarantine: [{ reason: 'section', original: raw }] }
  return { version: 1, records: raw.records, ...(raw.quarantine?.length ? { quarantine: raw.quarantine as ReportWarning[] } : {}) }
}

/** Remove device-local metadata even when the payload itself is quarantined. */
export function readStoredReports(section: unknown) {
  if (!object(section)) return readReports(section)
  const { revision: _revision, author: _author, ...payload } = section
  return readReports(payload)
}

export const reportCount = (history?: ReportHistory) => (history?.records.length ?? 0) + (history?.quarantine?.length ?? 0)

function union<T>(left: readonly T[], right: readonly T[]): T[] {
  const known = new Set(left.map(canonicalJson))
  const all = [...left]
  for (const row of right) {
    const key = canonicalJson(row)
    if (known.has(key)) continue
    known.add(key)
    all.push(row)
  }
  return all
}

export function mergeReports(left?: ReportHistory, right?: ReportHistory): ReportHistory | undefined {
  const records = union(union([], left?.records ?? []), right?.records ?? [])
  const quarantine = union(union([], left?.quarantine ?? []), right?.quarantine ?? [])
  if (records.length || quarantine.length) return { version: 1, records, ...(quarantine.length ? { quarantine } : {}) }
}

const targetKey = ({ word, pinyin, sense }: SenseTarget) => JSON.stringify([word, pinyin, sense])

/** Each link is visited once. Invalid and unavailable links cannot supersede
 * a report. A later catalog or complete history can be projected anew. */
export function inspectReports(history?: ReportHistory, resolve?: ResolveSense) {
  const warnings = [...history?.quarantine ?? []]
  const byId = new Map<string, unknown[]>()
  const seen = new Set<string>()
  for (const raw of history?.records ?? []) {
    const serialized = canonicalJson(raw)
    if (seen.has(serialized)) continue
    seen.add(serialized)
    if (object(raw) && token(raw.id)) {
      const same = byId.get(raw.id)
      if (same) same.push(raw)
      else byId.set(raw.id, [raw])
    } else warnings.push({ reason: 'record', original: raw })
  }

  const nodes = new Map<string, { report: Report; key?: string; eligible: boolean; remaining: number; children: string[] }>()
  for (const [id, rows] of byId) {
    if (rows.length > 1) {
      for (const row of rows) warnings.push({ reason: 'ambiguous-id', original: row })
    } else if (isReport(rows[0])) {
      const report = rows[0]
      const identity = resolve?.(report.target)
      nodes.set(id, { report, ...(identity?.status === 'active' && { key: targetKey(identity.target) }), eligible: true, remaining: report.after.length, children: [] })
    } else warnings.push({ reason: 'record', original: rows[0] })
  }
  const ready: string[] = []
  for (const [id, node] of nodes) {
    for (const parent of node.report.after) nodes.get(parent)?.children.push(id)
    if (!node.remaining) ready.push(id)
  }

  const heads = new Map<string, Map<string, Report>>()
  for (let index = 0; index < ready.length; index++) {
    const node = nodes.get(ready[index])!
    const { report, key } = node
    if (resolve) {
      const parents = report.after.map((id) => nodes.get(id)!)
      const crosses = key !== undefined && parents.some((parent) => parent.key !== undefined && parent.key !== key)
      if (crosses) warnings.push({ reason: 'sense', original: report })
      node.eligible = key !== undefined && !crosses && parents.every((parent) => parent.eligible)
      if (node.eligible) {
        let group = heads.get(key!)
        if (!group) heads.set(key!, group = new Map())
        for (const parent of report.after) group.delete(parent)
        group.set(report.id, report)
      }
    }
    for (const child of node.children) if (--nodes.get(child)!.remaining === 0) ready.push(child)
  }
  for (const node of nodes.values()) if (node.remaining) warnings.push({ reason: 'links', original: node.report })
  return { warnings, heads, nodes }
}

export function familiarityView(history: ReportHistory | undefined, resolve: ResolveSense) {
  const { warnings, heads, nodes } = inspectReports(history, resolve)
  function forTarget(target: SenseTarget) {
    const identity = isTarget(target) ? resolve(target) : undefined
    return identity?.status === 'active' ? [...heads.get(targetKey(identity.target))?.values() ?? []] : undefined
  }
  function edit(author: string, target: SenseTarget, value: Report['value'] | undefined): Report | undefined {
    if (value === undefined) return // Skip
    const current = forTarget(target)
    if (!current || !token(author) || !valueOf(value)) throw new Error('This report does not name an active sense.')
    return { id: crypto.randomUUID(), author, target: { ...target }, after: current.map(({ id }) => id).sort(), value }
  }
  return {
    warnings,
    answer(target: SenseTarget): Familiarity | undefined {
      const current = forTarget(target)
      const value = current?.[0]?.value
      return value && current?.every((head) => head.value === value) ? value : undefined
    },
    edit,
    undo(author: string, target: SenseTarget): Report {
      const current = forTarget(target)
      if (current?.length !== 1 || current[0].author !== author) throw new Error('Only an unambiguous local edit can be undone.')
      const prior = current[0].after.map((id) => nodes.get(id)!.report.value)
      if (prior.some((value) => value !== prior[0])) throw new Error('The prior report was conflicting.')
      return edit(author, target, prior[0] ?? null)!
    },
  }
}

export function hasReportNews(known?: ReportHistory, incoming?: ReportHistory): boolean {
  const includes = (here: readonly unknown[], there: readonly unknown[]) => {
    const keys = new Set(here.map(canonicalJson))
    return there.every((row) => keys.has(canonicalJson(row)))
  }
  return !includes(known?.records ?? [], incoming?.records ?? []) ||
    !includes(known?.quarantine ?? [], incoming?.quarantine ?? [])
}

export function reportRevision(section: ReportSection | undefined): string | undefined {
  if (section === undefined) return
  return token(section?.revision) ? section.revision : 'damaged:' + canonicalJson(section)
}

export const reviseReports = (history?: ReportHistory): ReportSection | undefined =>
  history && reportCount(history) ? { ...history, revision: crypto.randomUUID() } : undefined
