// The audio clips on this computer, if there are any (audio/manifest.json).
// The app knows nothing about what made them: another voice can replace the
// files. See docs/learning-design.md, "Hearing a word".

export interface Voice {
  id: string
  label: string
}

export interface Clips {
  voices: Voice[]
  /** The file, under audio/, for exactly this spelling, reading and voice; nothing stands in for a missing one. */
  file(word: string, pinyin: string, voice: string): string | undefined
  /** The voices that have a clip of exactly this spelling and reading. */
  has(word: string, pinyin: string): boolean
}

const isObject = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value)
const isText = (value: unknown): value is string => typeof value === 'string' && value.length > 0
/** A plain relative path: no scheme, no leading slash, no "..", no query. */
const isFile = (value: unknown): value is string => isText(value) && /^[\w-]+(\/[\w-]+)*\.[a-z0-9]{2,4}$/i.test(value)

/** A parsed manifest in; the clips, or nothing if any part of it is not as agreed. */
export function readManifest(input: unknown): Clips | undefined {
  if (!isObject(input) || input.version !== 1 || !Array.isArray(input.voices) || !Array.isArray(input.clips)) return
  const voices: Voice[] = []
  for (const voice of input.voices as unknown[]) {
    if (!isObject(voice) || !isText(voice.id) || !isText(voice.label) || voices.some((each) => each.id === voice.id)) return
    voices.push({ id: voice.id, label: voice.label })
  }
  const clips = new Map<string, Map<string, string>>()
  for (const clip of input.clips as unknown[]) {
    if (!isObject(clip) || !isText(clip.word) || !isText(clip.pinyin) || !isObject(clip.files)) return
    const key = `${clip.word}|${clip.pinyin}`
    const files = Object.entries(clip.files)
    if (clips.has(key) || !files.every((entry): entry is [string, string] => isFile(entry[1]))) return
    clips.set(key, new Map(files.filter(([id]) => voices.some((voice) => voice.id === id))))
  }
  if (!voices.length || !clips.size) return
  return {
    voices,
    file: (word, pinyin, voice) => clips.get(`${word}|${pinyin}`)?.get(voice),
    has: (word, pinyin) => !!clips.get(`${word}|${pinyin}`)?.size,
  }
}

/** The clips beside the app's data; none if the manifest is absent, invalid or slow. Never an error. */
export async function loadClips(base: string, waitMs = 2000): Promise<Clips | undefined> {
  try {
    const response = await fetch(`${base}audio/manifest.json`, { signal: AbortSignal.timeout(waitMs) })
    return response.ok ? readManifest(await response.json()) : undefined
  } catch {
    return undefined
  }
}
