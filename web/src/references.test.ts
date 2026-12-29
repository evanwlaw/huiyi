import { describe, expect, it } from 'vitest'
import { loadData } from '../scripts/data.ts'
import { DATA } from './model/testing.ts'
import { indexData, type Entry, type LessonWord } from './model/types.ts'
import { furtherEntries, glossReferences, parseReferences, pinyinIn, plainDefinition, readableDefinition, toneMarks } from './references.ts'

const entry = (pinyin: string, ...definitions: string[]): Entry => ({ pinyin, display: '', traditional: '', definitions, proper_name: false, is_surname: false })
const word = (simplified: string, pinyin: string, entries: Entry[] = []): LessonWord => ({
  simplified, traditional: '', pinyin, display: toneMarks(pinyin), meaning: 'meaning of ' + simplified, character_readings: pinyin.split(' '),
  frequency_rank: 1, depends_on_g2pw: false, entries,
})
const data = (...words: LessonWord[]) => indexData([], words, [])

describe('a definition as a learner reads it', () => {
  it('has tone marks and plain words for the notation, and keeps both scripts', () => {
    const pairs = [
      ['CL:家[jia1],個|个[ge4]', 'Measure word: 家 jiā, 个/個 gè'],
      ['person; people (CL:個|个[ge4],位[wei4])', 'person; people (measure word: 个/個 gè, 位 wèi)'],
      ['behavior; conduct (Taiwan pr. [xing4])', 'behavior; conduct (Taiwan pr. xìng)'],
      ['as in 忘不了[wang4 bu5 liao3] "cannot forget"', 'as in 忘不了 wàng bu liǎo "cannot forget"'],
      ['variant of 岡|冈 [gang1]', 'variant of 冈/岡 gāng'],
      ['see 女紅|女红[nu : 3 gong1]', 'see 女红/女紅 nǚ gōng'],
      ['as in 除了他，誰也沒來|除了他，谁也没来[chu2 le5 ta1 , shei2 ye3 mei2 lai2] "x"', 'as in 除了他，谁也没来/除了他，誰也沒來 chú le tā, shéi yě méi lái "x"'],
      ['e.g. 237號房間|237号房间[er4 san1 qi1 hao4 fang2 jian1] "Room 237"', 'e.g. 237号房间/237號房間 èr sān qī hào fáng jiān "Room 237"'],
      ['preceded by 對…|对…[dui4 xx5] etc', 'preceded by 对…/對… duì xx etc'],
      ['also written 哪裡|哪里', 'also written 哪里/哪裡'],
      ['at 7:30 [sic]; line of business', 'at 7:30 [sic]; line of business'],
    ]
    for (const [raw, shown] of pairs) expect(readableDefinition(raw)).toBe(shown)
  })

  it('tells which words it gives the pinyin of', () => {
    expect(pinyinIn('CL:家[jia1],個|个[ge4]', '银行')).toEqual([{ word: '家', pinyin: 'jia1' }, { word: '个', pinyin: 'ge4' }])
    expect(pinyinIn('Taiwan pr. [xing4]', '行')).toEqual([{ word: '行', pinyin: 'xing4' }])
    expect(pinyinIn('除了他，誰也沒來|除了他，谁也没来[chu2 le5 ta1 , shei2 ye3 mei2 lai2]', '除了')).toEqual([{ word: '除了他谁也没来', pinyin: 'chu2 le5 ta1 shei2 ye3 mei2 lai2' }])
    expect(pinyinIn('also written 哪裡|哪里', '哪里')).toEqual([])
  })

  it('is listed only if the meaning above does not say it', () => {
    const list = (meaning: string, ...definitions: string[]) => furtherEntries([entry('x1', ...definitions)], meaning, () => false).flatMap((each) => each.definitions)
    expect(list('operation; action', 'operation', 'action', 'mobile')).toEqual(['mobile'])
    expect(list('used in 道行', 'used in 道行[dao4 heng2]')).toEqual([])
    expect(list('OK; all right', 'all right; OK!; will do')).toEqual(['all right; OK!; will do'])
    expect(list('variant of 冈', 'variant of 岡|冈[gang1]')).toEqual(['variant of 岡|冈[gang1]'])
  })
})

it('writes tone marks where pinyin puts them', () => {
  const pairs = [['dao4 heng2', 'dào héng'], ['gui4 liu2', 'guì liú'], ['kou3 xue2', 'kǒu xué'], ['nü3 lüe4', 'nǚ lüè'], ['zi4 ge3 r5', 'zì gě r'], ['hu2 tong5', 'hú tong'], ['Hong2 tong2', 'Hóng tóng'], ['m1 ma1', 'm̄ mā']]
  for (const [numbers, marks] of pairs) expect(toneMarks(numbers)).toBe(marks.normalize('NFC'))
})

describe('definitions that only name a word', () => {
  it('give the word, its reading and any note', () => {
    expect(parseReferences('used in 道行[dao4 heng2]')).toEqual([{ word: '道行', pinyin: 'dao4 heng2' }])
    expect(parseReferences('used in 提防[di1 fang5] and 提溜[di1 liu5]')!.map(({ word }) => word)).toEqual(['提防', '提溜'])
    expect(parseReferences('used in 女紅|女红[nu : 3 gong1]')).toEqual([{ word: '女红', traditional: '女紅', pinyin: 'nü3 gong1' }])
    expect(parseReferences('used in 洪洞[Hong2 tong2] (the name of a place in Shanxi)')![0].note).toBe('the name of a place in Shanxi')
  })

  it('leave every other definition as it is', () => {
    for (const definition of ['used in place names', 'line of business', 'used in place names, notably 高丽 and 丽水', 'bound form, used in 答應|答应[da1 ying5], 答理[da1 li5] etc', 'CL:家[jia1],個|个[ge4]']) {
      expect(parseReferences(definition)).toBeNull()
    }
    expect(readableDefinition('used in 便便[pian2 pian2]')).toBe('used in 便便 pián pián')
    expect(plainDefinition('used in 可汗[ke4 han2]')).toBe('used in 可汗')
    expect(plainDefinition('variant of 岡|冈 [gang1]')).toBe('variant of 冈')
  })
})

describe('the words a character’s gloss names', () => {
  const heng = { pinyin: 'heng2', meaning: 'used in 道行' }

  it('take the reading from the character’s own record, and link only a lesson word', () => {
    const xing = word('行', 'xing2', [entry('heng2', 'used in 道行[dao4 heng2]'), entry('xing2', 'to walk')])
    expect(glossReferences('行', heng, data(xing))).toMatchObject([{ word: '道行', pinyin: 'dao4 heng2', display: 'dào héng', target: undefined }])
    const taught = word('道行', 'dao4 heng2')
    expect(glossReferences('行', heng, data(xing, taught))![0].target).toBe(taught)
  })

  it('never link or borrow a reading that disagrees', () => {
    // 道行 with 行 read another way is not this word.
    expect(glossReferences('行', heng, data(word('道行', 'dao4 hang5')))).toEqual([{ word: '道行' }])
    const xing = word('行', 'xing2', [entry('heng2', 'used in 道行[dao4 heng2]')])
    expect(glossReferences('行', heng, data(xing, word('道行', 'dao4 hang5')))![0]).toMatchObject({ pinyin: 'dao4 heng2', target: undefined })
    // Nor is a reference under another reading of the character.
    expect(glossReferences('行', heng, data(word('行', 'xing2', [entry('hang2', 'used in 道行[dao4 hang2]')])))).toEqual([{ word: '道行' }])
  })

  it('use another definition only when it names one matching reading', () => {
    const cen = { pinyin: 'cen1', meaning: 'used in 参差' }
    const one = word('差', 'cha4', [entry('ci1', 'used in 參差|参差[cen1 ci1]')])
    expect(glossReferences('参', cen, data(one))![0]).toMatchObject({ pinyin: 'cen1 ci1', display: 'cēn cī' })
    expect(glossReferences('参', cen, data(one, word('齐', 'qi2', [entry('qi2', 'see 参差[cen1 cha1]')])))).toEqual([{ word: '参差' }])
  })

  it('keep a neutral syllable neutral', () => {
    expect(glossReferences('便', { pinyin: 'pian2', meaning: 'used in 便宜' }, data(word('便宜', 'pian2 yi5')))![0]).toMatchObject({ pinyin: 'pian2 yi5', display: 'pián yi' })
  })

  it('are absent for an ordinary meaning', () => {
    expect(glossReferences('了', { pinyin: 'le5', meaning: 'used in place names' }, DATA)).toBeNull()
  })
})

// The whole lesson export, where it is available (HUIYI_DATA).
describe.skipIf(!process.env.HUIYI_DATA)('the lesson export', () => {
  it('explains every "used in" gloss without raw markup, and links only an agreeing word', () => {
    const all = loadData()
    const found = [...all.characters.values()].flatMap((record) => record.readings.flatMap((reading) =>
      (glossReferences(record.simplified, reading, all) ?? []).map((reference) => ({ at: record.simplified + ' ' + reading.pinyin, reading, ...reference }))))
    for (const { at, reading, word, pinyin, display, target } of found) {
      expect(reading.meaning, at).toContain(word)
      if (pinyin) expect(pinyin.toLowerCase().split(' '), at).toContain(reading.pinyin)
      if (display) expect(display, at).not.toMatch(/[\d[\]:]/)
      if (target) expect(all.words.get(word)!.pinyin.toLowerCase(), at).toBe(pinyin!.toLowerCase())
    }
    expect(found.find(({ at }) => at === '行 heng2')).toMatchObject({ word: '道行', display: 'dào héng' })
  })
})
