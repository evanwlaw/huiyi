// The app's data, as written by `python -m pipeline.mvp`.
// See docs/learning-design.md, "Data for the app".

export interface NewReading {
  character: string
  pinyin: string // tone numbers, lower case: "hang2"
}

export interface SayItIn {
  character: string
  pinyin: string
  words: string[]
}

export interface Lesson {
  number: number
  word: string // the anchor word
  pinyin: string // the anchor word's taught reading, tone numbers
  new: NewReading[]
  say_it_in: SayItIn[]
  unlocks: string[] // words readable once this lesson is done (in lesson order)
}

export interface Entry {
  pinyin: string
  display: string
  traditional: string
  definitions: string[]
  proper_name: boolean
  is_surname: boolean
}

export interface LessonWord {
  simplified: string
  traditional: string // "" when it is the same as simplified
  pinyin: string // lexical reading, tone numbers
  display: string // tone marks, with the spoken tone changes of 一 and 不
  meaning: string
  character_readings: string[]
  frequency_rank: number | null
  depends_on_g2pw: boolean
  entries: Entry[]
  context?: string // unpronounced example disambiguating the target sense
  alternatives?: string[] // same-sense pronunciations, display only
  former_readings?: string[] // taught before a correction: saved progress may name them (curriculum.ts)
}

/** How close a reading is to its sound component's (pipeline/families.py). */
export type SoundMatch = 'same' | 'tone' | 'rhyme'

export interface SoundSibling {
  character: string
  pinyin: string
  display: string
  match: SoundMatch
  lesson: number
}

/** A sound-component clue: 请 qǐng has 青 qīng; so do 情 qíng and 清 qīng. */
export interface SoundClue {
  component: string
  component_pinyin: string
  component_display: string
  match: SoundMatch
  siblings: SoundSibling[]
}

export interface CharacterReading {
  pinyin: string
  display: string
  meaning: string
  lesson: number | null
  sound?: SoundClue
}

export interface LessonCharacter {
  simplified: string
  traditional: string[]
  readings: CharacterReading[]
  similar: string[] // taught characters that look alike, most alike first: wrong answers on choice cards
}

export interface AppData {
  lessons: Lesson[]
  lessonsByNumber: ReadonlyMap<number, Lesson>
  lessonByAnchor: ReadonlyMap<string, number>
  taughtReadings: ReadonlySet<string>
  words: Map<string, LessonWord>
  characters: Map<string, LessonCharacter>
  corrected: ReadonlyMap<string, ReadonlyMap<string, string>> // word -> a reading it was taught with before -> the one taught now
}

/** The raw files in; the app's indexed data out. */
export function indexData(lessons: Lesson[], words: LessonWord[], characters: LessonCharacter[]): AppData {
  return {
    lessons,
    lessonsByNumber: new Map(lessons.map(lesson => [lesson.number, lesson])),
    lessonByAnchor: new Map(lessons.map(lesson => [`${lesson.word}|${lesson.pinyin}`, lesson.number])),
    taughtReadings: new Set(characters.flatMap(record =>
      record.readings.filter(reading => reading.lesson !== null).map(reading => readingKey(record.simplified, reading.pinyin)),
    )),
    words: new Map(words.map((word) => [word.simplified, word])),
    characters: new Map(characters.map((record) => [record.simplified, record])),
    corrected: new Map(words.flatMap((word) => (word.former_readings?.length ? [[word.simplified, new Map(word.former_readings.map((old) => [old, word.pinyin]))]] : []))),
  }
}

/** A character and its reading in; the key used for character readings ("行|hang2"). */
export function readingKey(character: string, pinyin: string): string {
  return `${character}|${pinyin}`
}

/** A word in; the keys of the character readings it uses, without repeats (妈妈 -> ["妈|ma1"]). */
export function wordReadingKeys(word: LessonWord): string[] {
  const characters = Array.from(word.simplified)
  return [...new Set(characters.map((character, index) => readingKey(character, word.character_readings[index])))]
}
