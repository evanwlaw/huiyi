import { expect, it } from 'vitest'
import { familiarWords, markedWords } from './familiarWords.ts'
import type { Familiarity } from './familiarity.ts'
import { indexData, type LessonCharacter, type LessonWord } from './types.ts'

function word(simplified: string, pinyin: string, rank: number, mapped = pinyin.replace(/5/g, '1')): LessonWord {
  return {
    simplified, traditional: '', pinyin, display: pinyin, meaning: simplified, depends_on_g2pw: false, entries: [],
    frequency_rank: rank, character_readings: mapped.split(' '),
  }
}

function character(simplified: string, ...readings: string[]): LessonCharacter {
  return { simplified, traditional: [], similar: [], readings: readings.map(pinyin => ({ pinyin, display: pinyin, meaning: '', lesson: 1 })) }
}

const data = indexData([], [
  word('学校', 'xue2 xiao4', 5), word('学生', 'xue2 sheng5', 2, 'xue2 sheng1'), word('大学', 'da4 xue2', 3),
  word('同学', 'tong2 xue2', 9), word('上学', 'shang4 xue2', 1), word('科学', 'ke1 xue2', 4),
  word('笑话', 'xiao4 hua5', 1, 'xiao4 hua4'), word('电话', 'dian4 hua4', 7), word('头发', 'tou2 fa5', 3, 'tou2 fa4'),
  word('发现', 'fa1 xian4', 8), word('银行', 'yin2 hang2', 6),
], [
  character('学', 'xue2'), character('话', 'hua4'), character('发', 'fa1', 'fa4'), character('行', 'xing2', 'hang2'),
])

const senses = [...data.words.values()].map(each => ({ target: { word: each.simplified, pinyin: each.pinyin, sense: 's' } }))
const marked = (answers: Record<string, Familiarity>) => (target: { word: string }) => answers[target.word]
const names = (answers: Record<string, Familiarity>, of: string, reading: string, exclude: string[] = []) =>
  familiarWords(data, senses, marked(answers), of, reading, new Set(exclude)).map(each => each.simplified)

it('shows exactly the words the learner said they use or understand', () => {
  expect(names({ 学校: 'use', 学生: 'understand', 大学: 'sounds', 同学: 'new' }, '学', 'xue2')).toEqual(['学生', '学校'])
  expect(names({}, '学', 'xue2')).toEqual([])
})

it('lists at most four, most frequent first, without the current word or a repeat', () => {
  const all = { 学校: 'use', 学生: 'use', 大学: 'use', 同学: 'use', 上学: 'use', 科学: 'use' } as const
  expect(names(all, '学', 'xue2', ['学校'])).toEqual(['上学', '学生', '大学', '科学'])
  const twice = familiarWords(data, [...senses, ...senses], marked(all), '学', 'xue2', new Set())
  expect(new Set(twice).size).toBe(4)
})

it('puts a neutral-tone syllable after the full tone', () => {
  expect(names({ 笑话: 'use', 电话: 'use' }, '话', 'hua4')).toEqual(['电话', '笑话'])
})

it('needs the same reading: 头发 does not support fā, 银行 does not support xíng', () => {
  const all = { 头发: 'use', 发现: 'use', 银行: 'use' } as const
  expect(names(all, '发', 'fa1')).toEqual(['发现'])
  expect(names(all, '行', 'hang2')).toEqual(['银行'])
  expect(names(all, '行', 'xing2')).toEqual([])
})

it('ignores a report about another reading of the same spelling', () => {
  const other = [{ target: { word: '发现', pinyin: 'fa4 xian4', sense: 's' } }]
  expect(familiarWords(data, other, () => 'use', '发', 'fa1', new Set())).toEqual([])
})

it('lists a marked word once per reading, under I use it if any sense is used', () => {
  const sense = (word: string, pinyin: string, label: string) =>
    ({ target: { word, pinyin, sense: label }, display: pinyin, label })
  const all = [sense('行', 'xing2', 'okay'), sense('行', 'xing2', 'walk'), sense('行', 'hang2', 'business'), sense('清', 'qing1', 'clear'), sense('请', 'qing3', 'please')]
  const answers: Record<string, Familiarity> = { okay: 'understand', walk: 'use', business: 'understand', clear: 'sounds', please: 'new' }
  expect(markedWords(all, target => answers[target.sense])).toEqual({
    use: [{ word: '行', pinyin: 'xing2', display: 'xing2', meaning: 'okay; walk' }],
    understand: [{ word: '行', pinyin: 'hang2', display: 'hang2', meaning: 'business' }],
  })
})
