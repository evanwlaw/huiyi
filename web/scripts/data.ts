// CLI entry points share the same lesson export and HUIYI_DATA override.
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { indexData, type AppData } from '../src/model/types.ts'

export function loadData(folder = process.env.HUIYI_DATA ?? '../data/build/mvp'): AppData {
  const directory = resolve(folder)
  const read = (name: string) => JSON.parse(readFileSync(join(directory, name), 'utf-8'))
  return indexData(read('lessons.json'), read('lesson_words.json'), read('lesson_characters.json'))
}
