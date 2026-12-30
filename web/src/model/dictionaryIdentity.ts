// Which reviewed sense of a dictionary word a saved or displayed reference
// names. A learner who knows 长 cháng as "long" must keep that report when
// the definition is reworded, and must get no credit for 长 zhǎng "grow".
//
// Only senses listed in the registry can be named. Definition wording, list
// order, script and search redirects never decide a sense, and anything not
// recognized exactly is handed back unchanged.

const V1 = 'huiyi-lookup-v1'
const V2 = 'huiyi-lookup-v2'

/** One enabled dictionary row: 里 has the rows 里|裡|li3|entry, 里|里|li3|entry and 里|里|Li3|surname. */
export interface CatalogRow {
  /** Simplified lookup head. */
  head: string
  /** The dictionary's own (traditional) form for this row. */
  form: string
  /** Lexical reading with tone numbers, case-sensitive ("Li3" is the surname). */
  pinyin: string
  category: 'entry' | 'surname'
}

/** A sense as a learner's report names it. `sense` means nothing without the word and reading. */
export interface SenseTarget {
  readonly word: string
  readonly pinyin: string
  readonly sense: string
}

/** [version, head], then form, pinyin and category for a reading, then a token for a sense. */
export type IdentityRef = readonly string[]

export type IdentityResolution =
  | { readonly status: 'active'; readonly ref: IdentityRef; readonly target: SenseTarget }
  | { readonly status: 'word' | 'reading'; readonly ref: IdentityRef }
  | { readonly status: 'unresolved' | 'retired'; readonly original: unknown }

type Active = Extract<IdentityResolution, { status: 'active' }>

// The lengths of a word, a reading and a sense reference.
const SIZES = [2, 5, 6]
const keyOf = (parts: readonly string[]) => JSON.stringify(parts)

function check(valid: unknown, problem: string): asserts valid {
  if (!valid) throw new Error(`Dictionary identity registry: ${problem}`)
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

const isText = (value: unknown): value is string => typeof value === 'string' && value.trim() !== ''

/** Array.from turns the holes of a sparse array into undefined, which `every` would skip. */
const isTexts = (value: unknown): value is string[] => Array.isArray(value) && Array.from(value).every(isText)

/** A value in; its [word, pinyin, sense] if it is a target with exactly those three fields. */
function targetParts(value: unknown): string[] | undefined {
  if (!isRecord(value) || Object.keys(value).length !== 3) return
  const parts = [value.word, value.pinyin, value.sense]
  return isTexts(parts) ? parts : undefined
}

/** Tone numbers, not tone marks. Letters may stand without a number, as in "T xu4" (T恤). */
const isNumbered = (pinyin: string) => /^[a-zü:]+[1-5]?( [a-zü:]+[1-5]?)*$/i.test(pinyin) && /[1-5]/.test(pinyin)

/** Whether a reading's last two parts are well formed: ("li3", "entry") or ("Li3", "surname"). */
const isReading = (pinyin: string, category: string) => isNumbered(pinyin) && (category === 'entry' || category === 'surname')

/** One registry binding in; its shared result and every key that names it. Throws if malformed. */
function readBinding(value: unknown, index: number): { active: Active; keys: string[] } {
  const at = `binding ${index}`
  check(isRecord(value), `${at} is malformed`)
  const { ref, aliases, legacy } = value
  check(isTexts(ref) && ref.length === 6 && ref[0] === V2, `${at} has a malformed reference`)
  const [, word, form, pinyin, category, sense] = ref
  check(isReading(pinyin, category) && /^[a-z0-9-]{1,64}$/i.test(sense), `${at} has a malformed reference`)
  const target = targetParts(value.target)
  check(target && keyOf(target) === keyOf([word, pinyin, sense]), `${at} has a target that does not match its reference`)
  check(isTexts(legacy) && legacy.length === 6 && keyOf(legacy.slice(0, 5)) === keyOf([V1, ...ref.slice(1, 5)]), `${at} has a legacy location on another row`)
  check(isTexts(aliases) && aliases.includes(word) && aliases.every((alias) => alias === word || alias === form), `${at} has an alias that is not a spelling of its row`)
  return {
    active: Object.freeze({ status: 'active', ref: Object.freeze([...ref]), target: Object.freeze({ word, pinyin, sense }) }),
    keys: [ref, legacy, ...aliases.map((alias) => [alias, pinyin, sense])].map(keyOf),
  }
}

/**
 * The parsed registry file and the rows of every loaded pack in; a function
 * that says what a reference names. Accepted inputs are a parsed v1 or v2
 * reference and a { word, pinyin, sense } target. Only `active` names a sense
 * a report can use, and all its spellings share one frozen `target`. When a
 * learner reported 長, keep that spelling in the report: `target` has the head.
 *
 * Throws if the registry is malformed or two bindings claim the same key.
 * Retirement is checked before availability, so a retired sense stays retired
 * when its pack is not loaded. A repeated row is ambiguous and names nothing.
 *
 * The caller checks that registry and packs come from the same snapshot and
 * builds a new resolver when a pack loads. Building reads each binding and row
 * once; each lookup is a fixed number of map lookups.
 */
export function createIdentityResolver(registry: unknown, catalog: Iterable<CatalogRow>): (input: unknown) => IdentityResolution {
  check(isRecord(registry) && registry.format === V2, 'unsupported format')
  const { bindings, retired, searchOnly } = registry
  check(Array.isArray(bindings) && Array.isArray(retired) && Array.isArray(searchOnly), 'missing list')

  // References, legacy locations and targets differ in length or version, so one map holds all three.
  const senses = new Map<string, Active>()
  const spellings = new Set<string>()
  bindings.forEach((value, index) => {
    const { active, keys } = readBinding(value, index)
    for (const key of keys) {
      check(!senses.has(key), `binding ${index} repeats ${key}`)
      senses.set(key, active)
    }
    for (const alias of value.aliases) spellings.add(alias)
  })

  const tombstones = new Set<string>()
  for (const ref of retired) {
    check(isTexts(ref) && SIZES.includes(ref.length) && ref[0] === V2, 'malformed retirement')
    check(ref.length === 2 || isReading(ref[3], ref[4]), `malformed retirement ${keyOf(ref)}`)
    // Without its binding, the sense's old locations and spellings would stop being recognized as retired.
    check(ref.length < 6 || senses.has(keyOf(ref)), `retired sense ${keyOf(ref)} has no binding`)
    tombstones.add(keyOf(ref))
  }
  for (const redirect of searchOnly) {
    check(isRecord(redirect) && isText(redirect.query) && isText(redirect.head), 'malformed search redirect')
    check(!spellings.has(redirect.query), `${redirect.query} is both a search redirect and an alias`)
  }

  const heads = new Set<string>()
  const rows = new Map<string, number>()
  for (const { head, form, pinyin, category } of catalog) {
    heads.add(head)
    const key = keyOf([V2, head, form, pinyin, category])
    rows.set(key, (rows.get(key) ?? 0) + 1)
  }

  /** The v2 reference an input stands for, before retirement and availability are checked. */
  function refOf(input: unknown): IdentityRef | undefined {
    if (!Array.isArray(input)) {
      const target = targetParts(input)
      return target && senses.get(keyOf(target))?.ref
    }
    if (!isTexts(input) || !SIZES.includes(input.length)) return
    if (input[0] === V2) return Object.freeze([...input])
    if (input[0] !== V1) return
    // A v1 sense was named by its wording, so only the exact frozen location counts.
    return input.length === 6 ? senses.get(keyOf(input))?.ref : Object.freeze([V2, ...input.slice(1)])
  }

  return (input) => {
    const ref = refOf(input)
    if (!ref) return { status: 'unresolved', original: input }
    if (SIZES.some((size) => tombstones.has(keyOf(ref.slice(0, size))))) return { status: 'retired', original: input }
    if (ref.length === 2) return heads.has(ref[1]) ? { status: 'word', ref } : { status: 'unresolved', original: input }
    if (rows.get(keyOf(ref.slice(0, 5))) !== 1) return { status: 'unresolved', original: input }
    if (ref.length === 5) return { status: 'reading', ref }
    return senses.get(keyOf(ref)) ?? { status: 'unresolved', original: input }
  }
}
