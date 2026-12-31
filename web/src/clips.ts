// The recorded clips beside the app's data, if there are any
// (audio/manifest.json, written by pipeline/clips.py). See
// docs/learning-design.md, "Hearing a word".

export interface Clip {
  /** Under audio/. */
  file: string
  /** Made of separately recorded syllables, so it does not sound like the word spoken as one. */
  isJoined: boolean
}
/** The clip for exactly this spelling and reading; nothing stands in for a missing one. */
export type Clips = (word: string, pinyin: string) => Clip | undefined

const isObject = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value)
const isName = (value: unknown) => typeof value === 'string' && /^[0-9a-f]{12}$/.test(value)

/** A parsed manifest in; the clips, or nothing if any part of it is not as agreed. */
export function readManifest(input: unknown): Clips | undefined {
  if (!isObject(input) || input.version !== 2) return
  const { recorded, joined } = input
  if (!isObject(recorded) || !isObject(joined)) return
  const names = [...Object.values(recorded), ...Object.values(joined)]
  if (!names.length || !names.every(isName)) return
  return (word, pinyin) => {
    const key = `${word} ${pinyin}`
    const list = [recorded, joined].find((each) => Object.hasOwn(each, key))
    return list && { file: `clips/${list[key]}.mp3`, isJoined: list === joined }
  }
}

/** The clips beside the app's data; none if the manifest is absent, invalid or slow. Never an error. */
export async function loadClips(base: string, waitMs: number): Promise<Clips | undefined> {
  try {
    const response = await fetch(`${base}audio/manifest.json`, { signal: AbortSignal.timeout(waitMs) })
    return response.ok ? readManifest(await response.json()) : undefined
  } catch {
    return undefined
  }
}
