import { afterEach, describe, expect, it } from 'vitest'
import { canonicalJson, isLocalDate, isProgressEvent, legacyEvents, legacyLine, parseEvents, recordEvents, RULES_VERSION } from './events.ts'
import { eventDay, type LearnerEvent } from './learner.ts'
import { lessonEvent, readEvent, START, vocabEvent } from './testing.ts'

const MINUTE = 60_000
const ids = () => {
  let count = 0
  return () => `id-${++count}`
}
const zone = process.env.TZ
afterEach(() => {
  if (zone === undefined) delete process.env.TZ
  else process.env.TZ = zone
})

describe('recording events', () => {
  const answer = { kind: 'review', card: 'read', word: '不是', pinyin: 'bu4 shi4', answer: 'got', first: true } as const
  const known = { kind: 'vocab', word: '不是', pinyin: 'bu4 shi4', answer: 'known' } as const

  it('numbers a batch after the device\'s last event, with one time, its local date and the rules version', () => {
    const recorded = recordEvents([answer, known], 'phone', 41, START, ids())
    expect(recorded.map((event) => [event.id, event.device, event.sequence, event.at, event.rulesVersion])).toEqual([
      ['id-1', 'phone', 42, new Date(START).toISOString(), RULES_VERSION],
      ['id-2', 'phone', 43, new Date(START).toISOString(), RULES_VERSION],
    ])
    expect(recorded.every(isProgressEvent)).toBe(true)
  })

  it('keeps the device clock as it is, even when it was set back: order comes from the sequence', () => {
    const later = recordEvents([answer], 'phone', 1, START + 10 * MINUTE, ids())[0]
    const corrected = recordEvents([answer], 'phone', 2, START, ids())[0]
    expect(corrected.at).toBe(new Date(START).toISOString())
    expect(corrected.sequence).toBeGreaterThan(later.sequence)
  })

  it('names what came before only on the first event of a batch, and only when asked to', () => {
    const [first, second] = recordEvents([answer, known], 'phone', 0, START, ids(), ['v1-last'])
    expect(first.after).toEqual(['v1-last'])
    expect(second).not.toHaveProperty('after')
    expect(recordEvents([answer], 'phone', 2, START, ids())[0]).not.toHaveProperty('after')
    expect(isProgressEvent(first)).toBe(true)
  })

  it('gives new events random UUIDs by default', () => {
    const [first, second] = recordEvents([answer, known], 'phone', 0, START)
    expect(first.id).toMatch(/^[0-9a-f-]{36}$/)
    expect(first.id).not.toBe(second.id)
  })

  it('records the learner\'s date where they are, either side of midnight', () => {
    process.env.TZ = 'America/Toronto'
    const beforeMidnight = Date.parse('2027-03-01T23:59:00-05:00')
    const recorded = recordEvents([answer, answer], 'phone', 0, beforeMidnight, ids())
    const after = recordEvents([answer], 'phone', 2, beforeMidnight + 2 * MINUTE, ids())
    expect(recorded.map((event) => event.localDate)).toEqual(['2027-03-01', '2027-03-01'])
    expect(after[0].localDate).toBe('2027-03-02')
    // In Shanghai the same moment is already the next afternoon: the recorded date stands.
    process.env.TZ = 'Asia/Shanghai'
    expect(eventDay(recorded[0])).toBe('2027-03-01')
  })
})

describe('validating recorded events', () => {
  const valid = recordEvents([{ kind: 'review', card: 'read', word: '不是', pinyin: 'bu4 shi4', answer: 'got', first: false }], 'phone', 0, START, ids())[0]
  const skip = recordEvents([{ kind: 'skip', word: '他', pinyin: 'ta1' }], 'phone', 1, START, ids())[0]

  it('accepts every kind, with and without the optional local date and rules version', () => {
    const restore = { ...skip, id: 'restore-1', sequence: 3, kind: 'restore', skips: [skip.id] }
    const older = { ...valid, localDate: undefined, rulesVersion: undefined }
    for (const event of [valid, skip, restore, older]) expect(isProgressEvent(event)).toBe(true)
  })

  it('refuses damaged records rather than replaying them', () => {
    const damaged: unknown[] = [
      { ...valid, id: '' },
      { ...valid, id: 'has space' },
      { ...valid, device: undefined },
      { ...valid, sequence: 0 },
      { ...valid, sequence: 1.5 },
      { ...valid, localDate: '2027-02-30' },
      { ...valid, localDate: '1 March' },
      { ...valid, rulesVersion: 0 },
      { ...valid, after: [] },
      { ...valid, after: 'id-0' },
      { ...valid, after: ['has space'] },
      { ...valid, after: ['x', 'x'] },
      { ...valid, after: [valid.id] }, // after itself
      { ...valid, pinyin: 'bushi' }, // the learner event itself must still be valid
      { ...valid, kind: 'unknown' },
      { ...skip, kind: 'restore', skips: [] },
      { ...skip, pinyin: 'ta' },
      null,
      [],
    ]
    for (const event of damaged) expect(isProgressEvent(event)).toBe(false)
  })

  it('accepts only the exact UTC times the app writes: others mean different moments in different time zones', () => {
    for (const at of ['2027-03-01 10:00', '2027-03-01T10:00:00', '2027-03-01T10:00:00-05:00', '2027-03-01', '1', '', 'soon', 0]) {
      expect(isProgressEvent({ ...valid, at })).toBe(false)
      expect(isProgressEvent({ ...skip, at })).toBe(false)
    }
  })

  it('tells progress from a newer version apart from damaged progress, whatever its kind', () => {
    const newer = RULES_VERSION + 1
    expect(parseEvents([valid, skip])).toEqual([valid, skip])
    for (const event of [{ ...valid, rulesVersion: newer }, { ...skip, rulesVersion: newer }, { ...skip, kind: 'introduction', rulesVersion: newer }]) {
      expect(isProgressEvent(event)).toBe(false)
      expect(() => parseEvents([valid, event])).toThrow('newer version of HUIYI')
    }
    expect(() => parseEvents([valid, { ...skip, kind: 'introduction' }])).toThrow('not in the expected format')
    expect(() => parseEvents('[]')).toThrow('not in the expected format')
  })

  it('knows a real date from an impossible one', () => {
    expect(isLocalDate('2028-02-29')).toBe(true)
    expect(isLocalDate('2027-02-29')).toBe(false)
  })
})

describe('progress saved in the older format (v1)', () => {
  const review = readEvent('不是', 'got', START + MINUTE)
  // Three identical answers: possible when one card is answered three times within a millisecond's stamp.
  const log: LearnerEvent[] = [lessonEvent(7), review, { ...review }, { ...review }, vocabEvent('不是', 'known', START + 2 * MINUTE)]

  it('keeps repeated events with identical content as separate events, in their order', async () => {
    const events = await legacyEvents(log)
    expect(new Set(events.map((event) => event.id)).size).toBe(log.length)
    expect(events.map((event) => event.sequence)).toEqual([1, 2, 3, 4, 5])
    expect(events.map(({ id: _id, device: _device, sequence: _sequence, after: _after, ...event }) => event)).toEqual(log)
  })

  it('gives a download taken earlier the same IDs, so importing it adds nothing', async () => {
    const full = (await legacyEvents(log)).map((event) => event.id)
    const download = (await legacyEvents(log.slice(0, 3))).map((event) => event.id)
    expect(full.slice(0, 3)).toEqual(download)
  })

  it('names the event before each one, so two copies that diverged can be told apart', async () => {
    const [one, two] = await Promise.all(['got', 'missed'].map((answer) => legacyEvents([...log, readEvent('他', answer as 'got', START + 3 * MINUTE), review])))
    expect(one[0]).not.toHaveProperty('after')
    for (const copy of [one, two]) copy.slice(1).forEach((event, index) => expect(event.after).toEqual([copy[index].id]))
    expect(one.slice(0, 5)).toEqual(two.slice(0, 5)) // the shared part is the same events
    expect(one[6].id).not.toBe(two[6].id) // the same answer after different ones is a different event
  })

  it('gives the same IDs whatever the order of keys in the saved JSON', async () => {
    const reordered = log.map((event) => JSON.parse(canonicalJson(event)) as LearnerEvent)
    expect((await legacyEvents(reordered)).map((event) => event.id)).toEqual((await legacyEvents(log)).map((event) => event.id))
  })

  it('migrates identically twice and adds no local date or rules version', async () => {
    const once = await legacyEvents(log)
    expect(await legacyEvents(log)).toEqual(once)
    expect(once.some((event) => 'localDate' in event || 'rulesVersion' in event)).toBe(false)
    expect(once.every(isProgressEvent)).toBe(true)
  })

  it('gives different logs different identities, even where later events are identical', async () => {
    const other = [lessonEvent(9), ...log.slice(1)]
    expect(await legacyLine(other)).not.toBe(await legacyLine(log))
    const ours = new Set((await legacyEvents(log)).map((event) => event.id))
    expect((await legacyEvents(other)).some((event) => ours.has(event.id))).toBe(false)
  })

  it('has no events and no identity when empty', async () => {
    expect(await legacyEvents([])).toEqual([])
    expect(await legacyLine([])).toBeNull()
  })

  it('infers a date the same way as before: from the time, in the current time zone', () => {
    const late = readEvent('不是', 'got', Date.parse('2027-03-01T23:30:00-05:00'))
    process.env.TZ = 'America/Toronto'
    expect(eventDay(late)).toBe('2027-03-01')
    process.env.TZ = 'Asia/Shanghai'
    expect(eventDay(late)).toBe('2027-03-02')
  })
})
