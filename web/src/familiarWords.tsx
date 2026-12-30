// "Words you already know with 学": the learner's own reports as the way into
// a character. Cards show it only once nothing is being asked, and record the
// pinyin it shows.
import { createContext, useContext } from 'react'
import { useShownRecord } from './components.tsx'
import { ExampleRows } from './examples.tsx'
import { useText } from './i18n.tsx'
import { rememberExamples } from './previewExposure.ts'
import type { AppData, LessonWord, NewReading } from './model/types.ts'

/** A character reading and the words to leave out in; the familiar words for it out. */
export type FindFamiliar = (character: string, reading: string, exclude: ReadonlySet<string>) => LessonWord[]

export const FamiliarContext = createContext<FindFamiliar>(() => [])

export interface FamiliarGroup extends NewReading {
  words: LessonWord[]
}

/** For each reading with any: the familiar words, none twice and never `current`. */
export function useFamiliarWords(readings: readonly NewReading[], current: readonly string[]): FamiliarGroup[] {
  const find = useContext(FamiliarContext)
  const used = new Set(current)
  return readings.flatMap(({ character, pinyin }) => {
    const words = find(character, pinyin, used)
    words.forEach(word => used.add(word.simplified))
    return words.length ? [{ character, pinyin, words }] : []
  })
}

export function FamiliarWords({ data, groups }: { data: AppData; groups: readonly FamiliarGroup[] }) {
  const { t } = useText()
  const names = groups.flatMap(group => group.words.map(word => word.simplified)).join(' ')
  useShownRecord(names, () => rememberExamples(data, names.split(' ').flatMap(name => data.words.get(name) ?? [])))
  return groups.map(group => (
    <section className="say-it-in familiar-words" data-testid="familiar-words" key={group.character + group.pinyin}>
      <h2 className="support-label">{t('familiar.with', { character: <span lang="zh-CN">{group.character}</span> })}</h2>
      <ExampleRows data={data} rows={[{ character: group.character, words: group.words.map(word => word.simplified) }]} />
    </section>
  ))
}
