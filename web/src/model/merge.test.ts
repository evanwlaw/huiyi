import { afterEach, describe, expect, it } from 'vitest'
import { random, shuffle } from './choices.ts'
import { reconcile } from './curriculum.ts'
import { legacyEvents, recordEvents, RULES_VERSION, type ProgressEvent, type UnrecordedEvent } from './events.ts'
import { cardKey, emptyState, lessonRecord, replay, wordKey, type LearnerEvent, type LearnerState, type Recognition } from './learner.ts'
import { activeSkips, combine, replayEvents, replayOrder } from './merge.ts'
import { nextScreen, pickChecks, placedLessons, placementEvents, recordScreen, startSweep } from './placement.ts'
import { DAY_MS, LADDER_DAYS, type Grade } from './scheduler.ts'
import { DEFAULT_SETTINGS } from './session.ts'
import { PROFILES, simulate } from './simulate.ts'
import { DATA, START } from './testing.ts'

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const zone = process.env.TZ
afterEach(() => {
  if (zone === undefined) delete process.env.TZ
  else process.env.TZ = zone
})

const pinyinOf = (word: string) => DATA.words.get(word)!.pinyin
const read = (word: string, answer: Grade, first = false): UnrecordedEvent => ({ kind: 'review', card: 'read', word, pinyin: pinyinOf(word), answer, first })
const lesson = (number: number, recognition: Recognition = 'not_yet'): UnrecordedEvent => lessonRecord(DATA.lessonsByNumber.get(number)!, recognition)

/** An event as `device` recorded it, `minutes` after START, with a readable ID. */
function on(device: string, sequence: number, minutes: number, event: UnrecordedEvent): ProgressEvent {
  return { id: `${device}-${sequence}`, device, sequence, at: new Date(START + minutes * MINUTE).toISOString(), ...event } as ProgressEvent
}

const stateOf = (events: readonly ProgressEvent[]) => replayEvents(events, DATA).state
const readCard = (state: LearnerState, word: string) => state.cards.get(cardKey('read', word, pinyinOf(word)))
/** Events (v1 or recorded) in; the state the app replays from them today, in the order given. */
const current = (log: readonly (LearnerEvent | ProgressEvent)[]) =>
  replay(reconcile(log.filter((event): event is LearnerEvent => event.kind !== 'skip' && event.kind !== 'restore'), DATA))

/** Events in; them in a shuffled order with some delivered twice, as syncs and imports might. */
function arrival(events: readonly ProgressEvent[], seed: number): ProgressEvent[] {
  const chance = random(seed)
  return shuffle([...events, ...events.filter(() => chance() < 0.3)], chance)
}

/** A placement in which the learner taps every other word and gets every check right, as one batch. */
function placement(seed: number, at = START - DAY_MS): LearnerEvent[] {
  let sweep = startSweep(DATA, emptyState(), seed)
  for (let screen = nextScreen(sweep); screen; screen = nextScreen(sweep)) {
    sweep = recordScreen(sweep, screen, screen.lessons.filter((_, index) => index % 2 === 0))
  }
  const checks = new Map(pickChecks(sweep, seed).map((number) => [number, true] as const))
  const time = new Date(at).toISOString()
  return placementEvents(placedLessons(sweep, checks), DATA).map((event) => ({ ...event, at: time }) as LearnerEvent)
}

/** A simulated learner's v1 log, optionally after a placement. */
function learnerLog(profile: number, seed: number, days: number, placed: boolean): LearnerEvent[] {
  return simulate(DATA, PROFILES[profile % PROFILES.length], undefined, days, seed, DEFAULT_SETTINGS, START, placed ? placement(seed) : []).log
}

/** A log in; its sittings: runs of events less than two hours apart. */
function sittings(log: readonly LearnerEvent[]): LearnerEvent[][] {
  const groups: LearnerEvent[][] = []
  log.forEach((event, index) => {
    if (index === 0 || Date.parse(event.at) - Date.parse(log[index - 1].at) > 2 * HOUR) groups.push([])
    groups.at(-1)!.push(event)
  })
  return groups
}

/** Events tagged with their device, in recording order per device, in; recorded events numbered per device. */
function numbered(entries: readonly { device: string; event: LearnerEvent }[]): ProgressEvent[] {
  const next = new Map<string, number>()
  return entries.map(({ device, event }) => {
    const sequence = (next.get(device) ?? 0) + 1
    next.set(device, sequence)
    return { id: `${device}-${sequence}`, device, sequence, ...event }
  })
}

describe('combining events', () => {
  const events = [on('A', 1, 0, lesson(7)), on('A', 2, 1, read('不是', 'got', true)), on('B', 1, 5, read('他', 'missed', true))]

  it('adds nothing for an event delivered again, as after a retried sync or a repeated import', () => {
    expect(combine(events, events, events.slice(1))).toHaveLength(3)
    expect(replayEvents([...events, ...events], DATA)).toEqual(replayEvents(events, DATA))
  })

  it('treats one event with its keys in another order as the same event', () => {
    const reordered = JSON.parse(JSON.stringify(Object.fromEntries(Object.entries(events[1]).reverse())))
    expect(combine(events, [reordered])).toHaveLength(3)
  })

  it('refuses two different events with one ID instead of choosing between them', () => {
    expect(() => combine(events, [{ ...events[1], answer: 'missed' } as ProgressEvent])).toThrow('share the ID A-2')
  })

  it('keeps both branches of copied browser storage: one device ID and sequence, different events', () => {
    const original = { ...on('A', 3, 60, read('不是', 'got')), id: 'original' }
    const copy = { ...on('A', 3, 90, read('不是', 'missed')), id: 'copy' }
    const orders = [0, 1, 2, 3].map((seed) => replayOrder(combine(arrival([...events, original, copy], seed))).map((event) => event.id))
    expect(new Set(orders.map((order) => order.join())).size).toBe(1)
    expect(orders[0]).toEqual(['A-1', 'A-2', 'B-1', 'copy', 'original'])
  })
})

describe('replay order', () => {
  it('keeps each device\'s order when its clock was set back, without a cycle (A1 10:10, A2 10:00, B1 10:05)', () => {
    const a1 = on('A', 1, 10, read('不是', 'got'))
    const a2 = on('A', 2, 0, read('他', 'got'))
    const b1 = on('B', 1, 5, read('我们', 'got'))
    for (let seed = 0; seed < 10; seed++) expect(replayOrder(combine(arrival([a1, a2, b1], seed))).map((event) => event.id)).toEqual(['B-1', 'A-1', 'A-2'])
  })

  it('keeps every device\'s sequence order for any clocks, and gives one order for any arrival', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const chance = random(seed)
      const events: ProgressEvent[] = []
      for (const device of ['A', 'B', 'C']) {
        let minutes = 0
        for (let sequence = 1; sequence <= 20; sequence++) {
          minutes += chance() < 0.2 ? -Math.floor(chance() * 30) : Math.floor(chance() * 10) // clocks set back now and then
          events.push(on(device, sequence, minutes, read('不是', 'got')))
        }
      }
      const order = replayOrder(combine(events))
      for (const device of ['A', 'B', 'C']) {
        const sequences = order.filter((event) => event.device === device).map((event) => event.sequence)
        expect(sequences).toEqual([...sequences].sort((a, b) => a - b))
      }
      expect(replayOrder(combine(arrival(events, seed))).map((event) => event.id)).toEqual(order.map((event) => event.id))
    }
  })

  it('breaks equal times by device ID: fixed, though not necessarily the order things happened', () => {
    const phone = on('phone', 1, 0, read('不是', 'got'))
    const laptop = on('laptop', 1, 0, read('他', 'got'))
    expect(replayOrder([phone, laptop]).map((event) => event.device)).toEqual(['laptop', 'phone'])
    expect(replayOrder([laptop, phone]).map((event) => event.device)).toEqual(['laptop', 'phone'])
  })
})

describe('one device: replay is unchanged', () => {
  it('migrated simulated learners replay to the same state as today, with and without a placement batch', async () => {
    for (let profile = 0; profile < PROFILES.length; profile++) {
      for (const placed of [false, true]) {
        const log = learnerLog(profile, profile + 1, 60, placed)
        if (placed) expect(log[0].kind === 'lesson' && log[0].recognition === 'placed').toBe(true)
        const replayed = replayEvents(await legacyEvents(log), DATA)
        expect(replayed.state).toEqual(current(log))
        expect(replayed.log.map(({ id: _id, device: _device, sequence: _sequence, ...event }) => event)).toEqual(reconcile(log, DATA))
      }
    }
  })

  it('a placement batch shares one time and replays in its recorded order', async () => {
    const batch = placement(3)
    expect(batch.length).toBeGreaterThan(3)
    expect(new Set(batch.map((event) => event.at)).size).toBe(1)
    const replayed = replayEvents(await legacyEvents(batch), DATA)
    expect(replayed.log.map((event) => event.kind === 'lesson' && event.lesson)).toEqual(batch.map((event) => event.kind === 'lesson' && event.lesson))
    expect(replayed.state).toEqual(current(batch))
  })

  it('a log from an earlier curriculum, with several lessons no longer taught, replays as today', async () => {
    const obsolete = (word: string, pinyin: string, at: number): LearnerEvent => ({
      at: new Date(at).toISOString(), kind: 'lesson', lesson: 900, word, pinyin, readings: [], recognition: 'read_wrong',
    })
    // Both anchors no longer exist and both become lesson 0: they are still two different lessons.
    const log = [obsolete('结果', 'jie1 guo3', START), obsolete('便宜', 'bian4 yi2', START + MINUTE), ...learnerLog(1, 4, 20, false)]
    const replayed = replayEvents(await legacyEvents(log), DATA)
    expect(replayed.state).toEqual(current(log))
    expect(replayed.log.slice(0, 2).map((event) => event.kind === 'lesson' && event.lesson)).toEqual([0, 0])
  })

  it('answers recorded after the clock was set back mid-session replay in the order they were given', () => {
    const answers: [number, UnrecordedEvent][] = [
      [0, lesson(7)], [1, read('不是', 'got', true)], [2, read('不是', 'missed')], // the clock is then set back 5 minutes
      [-3, read('不是', 'got')], [-2, read('是不是', 'got', true)],
    ]
    const events = answers.map(([minutes, event], index) => on('A', index + 1, minutes, event))
    const log = events.map(({ id: _id, device: _device, sequence: _sequence, ...event }) => event as LearnerEvent)
    expect(stateOf(events)).toEqual(current(log))
  })

  it('learning dates come from the recorded date, so a learner who flies from Toronto to Shanghai keeps them', () => {
    process.env.TZ = 'America/Toronto'
    const night = Date.parse('2027-03-01T23:58:00-05:00')
    const events = [
      ...recordEvents([lesson(1)], 'A', 0, night),
      ...recordEvents([lesson(2)], 'A', 1, night + 4 * MINUTE), // after midnight in Toronto
    ]
    process.env.TZ = 'Asia/Shanghai' // where both moments are on 2 March
    expect(Object.fromEntries(stateOf(events).lessonsByDay)).toEqual({ '2027-03-01': 1, '2027-03-02': 1 })
  })
})

describe('one learner moving between devices', () => {
  it('replays to the same state as one device when each sitting synced before the next', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const log = learnerLog(seed, seed, 45, seed % 2 === 0)
      const chance = random(seed)
      const devices = seed % 3 === 0 ? ['phone', 'laptop', 'tablet'] : ['phone', 'laptop']
      const entries = sittings(log).flatMap((sitting) => {
        const device = devices[Math.floor(chance() * devices.length)]
        return sitting.map((event) => ({ device, event }))
      })
      const events = numbered(entries)
      expect(new Set(events.map((event) => event.device)).size).toBeGreaterThan(1)
      expect(stateOf(arrival(events, seed))).toEqual(current(log))
    }
  })
})

describe('two devices studying offline at once', () => {
  // 不是 learned on device A and reviewed until it is due on day 26, synced to both devices.
  const shared = [
    on('A', 1, 0, read('不是', 'got', true)), // first try right: quick check in 3 days
    on('A', 2, 3 * 24 * 60 + 10, read('不是', 'got')),
    on('A', 3, 10 * 24 * 60 + 20, read('不是', 'got')), // due again on day 26
  ]
  const day26 = 26 * 24 * 60 + 30

  it('a card answered right on both the same day moves up once, whichever syncs first', () => {
    const a = on('A', 4, day26 + 60, read('不是', 'got'))
    const b = on('B', 1, day26 + 600, read('不是', 'got'))
    const reference = readCard(stateOf([...shared, a]), '不是')!
    expect(LADDER_DAYS[reference.step]).toBe(35)
    for (const events of [[...shared, a, b], [...shared, b, a], [b, ...shared, a, a]]) {
      expect(readCard(stateOf(events), '不是')).toEqual(reference)
    }
    // Without the rule the second success would promote it again, to 80 days.
    expect(LADDER_DAYS[readCard(current([...shared, a, b]), '不是')!.step]).toBe(80)
  })

  it('a miss on the other device still counts', () => {
    const a = on('A', 4, day26 + 60, read('不是', 'got'))
    const b = on('B', 1, day26 + 600, read('不是', 'missed'))
    const card = readCard(stateOf([...shared, b, a]), '不是')!
    expect(card.step).toBe(-1)
    expect(card.lapses).toBe(1)
  })

  it('only the earliest first attempt is a first attempt, and a later miss still moves the card', () => {
    const a = on('A', 1, 60, read('就是', 'got', true))
    const b = on('B', 1, 300, read('就是', 'missed', true))
    for (const events of [[a, b], [b, a]]) {
      const state = stateOf(events)
      expect(state.firstAttempts.map((attempt) => attempt.answer)).toEqual(['got'])
      expect(readCard(state, '就是')!.step).toBe(-1)
      expect([...state.newWordsByDay.values()].reduce((sum, count) => sum + count, 0)).toBe(1)
    }
  })

  it('a lesson taught on both devices counts once, with the earlier device\'s result', () => {
    const a = on('A', 1, 0, lesson(7, 'not_yet'))
    const b = on('B', 1, 180, lesson(7, 'read_correct'))
    for (const events of [[a, b], [b, a]]) {
      const state = stateOf(events)
      expect(state.lessons.get(7)).toBe('not_yet')
      expect([...state.lessonsByDay.values()]).toEqual([1])
      expect(readCard(state, '不')!.step).toBe(-1)
    }
  })

  it('placements on both devices place each lesson once, with quick checks from the earlier placement', async () => {
    const first = (await legacyEvents(placement(1, START))).map((event) => ({ ...event, device: 'A', id: `A-${event.sequence}` }))
    const second = (await legacyEvents(placement(2, START + HOUR))).map((event) => ({ ...event, device: 'B', id: `B-${event.sequence}` }))
    const overlap = first.filter((event) => second.some((other) => other.kind === 'lesson' && event.kind === 'lesson' && other.word === event.word))
    expect(overlap.length).toBeGreaterThan(0)
    const state = stateOf([...second, ...first])
    expect(state).toEqual(stateOf([...first, ...second]))
    const anchors = new Set([...first, ...second].map((event) => event.kind === 'lesson' && event.lesson))
    expect(state.lessons.size).toBe(anchors.size)
    const onlyFirst = current(first)
    for (const [key, card] of onlyFirst.cards) expect(state.cards.get(key)).toEqual(card)
  })
})

describe('clocks and causal order', () => {
  // A misses 不是 and syncs; B sees the miss and relearns it. The real order is miss, then success.
  const shared = [on('phone', 1, 0, read('不是', 'got', true)), on('phone', 2, 3 * 24 * 60 + 10, read('不是', 'got'))]
  const dueTime = 10 * 24 * 60 + 20 // due at day 10 + 10 minutes; asked 10 minutes later
  const miss = on('phone', 3, dueTime, read('不是', 'missed'))
  const truth = readCard(current([...shared, miss, on('laptop', 1, dueTime, read('不是', 'got'))]), '不是')!

  for (const [label, offset] of [['at the same millisecond', 0], ['five minutes earlier, by a slow clock', -5]] as const) {
    it(`a relearned card stamped ${label} than the miss it follows is due again no later than in the real order`, () => {
      const relearned = on('laptop', 1, dueTime + offset, read('不是', 'got'))
      const states = [[...shared, miss, relearned], [relearned, ...shared, miss]].map((events) => readCard(stateOf(events), '不是')!)
      expect(states[0]).toEqual(states[1]) // the same however it arrives
      expect(truth.step).toBe(0) // in the real order: relearned, back tomorrow
      expect(states[0].step).toBe(-1) // merged: the miss comes last, so it is asked again at once
      expect(states[0].due).toBeLessThanOrEqual(truth.due)
      expect(states[0].lapses).toBe(truth.lapses)
    })
  }
})

describe('skips and restores', () => {
  const skipOn = (device: string, sequence: number, minutes: number) => on(device, sequence, minutes, { kind: 'skip', word: '他', pinyin: 'ta1' })
  const restoreOn = (device: string, sequence: number, minutes: number, skips: string[], word = '他') =>
    on(device, sequence, minutes, { kind: 'restore', word, pinyin: pinyinOf(word), skips })
  const skipped = (events: ProgressEvent[]) => replayEvents(events, DATA).skipped

  it('a restore made after seeing the skip wins, even if its clock says it came first', () => {
    const skip = skipOn('A', 1, 15) // A's clock is fast
    const restore = restoreOn('B', 1, 5, ['A-1'])
    for (const events of [[skip, restore], [restore, skip]]) expect(skipped(events).size).toBe(0)
  })

  it('a skip made on another device at the same time stays until it is restored too', () => {
    const events = [skipOn('A', 1, 0), skipOn('B', 1, 1), restoreOn('A', 2, 2, ['A-1'])]
    expect(skipped(events)).toEqual(new Map([[wordKey('他', 'ta1'), ['B-1']]]))
    expect(skipped([...events, restoreOn('B', 2, 3, ['B-1'])]).size).toBe(0)
  })

  it('a restore names skips of its own word only', () => {
    expect(skipped([skipOn('A', 1, 0), restoreOn('A', 2, 1, ['A-1'], '不是')]).has(wordKey('他', 'ta1'))).toBe(true)
  })

  it('repeated delivery and any arrival order give the same skipped words', () => {
    const events = [skipOn('A', 1, 0), skipOn('B', 1, 1), restoreOn('A', 2, 2, ['A-1']), skipOn('A', 3, 4)]
    const expected = skipped(events)
    for (let seed = 0; seed < 10; seed++) expect(skipped(arrival(events, seed))).toEqual(expected)
    expect(activeSkips(replayOrder(events)).get(wordKey('他', 'ta1'))).toEqual(['B-1', 'A-3'])
  })

  it('skips and restores do not change learner state: they are history, and 3D decides what they hide', () => {
    const learning = [on('A', 1, 0, lesson(13))]
    expect(stateOf([...learning, skipOn('A', 2, 1)])).toEqual(stateOf(learning))
  })
})

describe('rules versions', () => {
  it('replays an event without a version by the first rules', () => {
    const plain = [on('A', 1, 0, read('不是', 'got', true)), on('A', 2, 4 * 24 * 60, read('不是', 'got'))]
    expect(stateOf(plain.map((event) => ({ ...event, rulesVersion: 1 })))).toEqual(stateOf(plain))
  })

  it('refuses to replay an event recorded under newer rules rather than give it wrong dates', () => {
    const newer = { ...on('A', 1, 0, read('不是', 'got', true)), rulesVersion: RULES_VERSION + 1 }
    expect(() => stateOf([newer])).toThrow('newer version of HUIYI')
  })
})

describe('randomized: devices studying offline, then syncing in any order', () => {
  /**
   * A simulated learner's sittings shared out between devices. Some sittings
   * are also done on another device a few hours later, before syncing
   * (offline overlap), and one device's clock is set back for a while.
   */
  function scenario(seed: number): ProgressEvent[] {
    const chance = random(seed)
    const devices = ['phone', 'laptop', 'tablet'].slice(0, 2 + (seed % 2))
    const entries: { device: string; event: LearnerEvent; time: number }[] = []
    for (const sitting of sittings(learnerLog(seed, seed, 30, seed % 3 === 0))) {
      const device = devices[Math.floor(chance() * devices.length)]
      for (const event of sitting) entries.push({ device, event, time: Date.parse(event.at) })
      if (chance() < 0.35) {
        const other = devices.find((each) => each !== device)!
        const shift = (1 + Math.floor(chance() * 6)) * HOUR
        for (const event of sitting) entries.push({ device: other, event: { ...event, at: new Date(Date.parse(event.at) + shift).toISOString() }, time: Date.parse(event.at) + shift })
      }
    }
    // Each device records in the order of its own clock; then one device's clock runs 20 minutes slow for a stretch.
    entries.sort((a, b) => a.time - b.time)
    const events = numbered(entries)
    const slow = devices[seed % devices.length]
    return events.map((event) =>
      event.device === slow && event.sequence > 40 && event.sequence < 120 ? { ...event, at: new Date(Date.parse(event.at) - 20 * MINUTE).toISOString() } : event,
    )
  }

  it('one state for any arrival order and repeated delivery; each device keeps its order; nothing counts twice', () => {
    for (let seed = 1; seed <= 24; seed++) {
      const events = scenario(seed)
      const expected = replayEvents(events, DATA)
      for (const order of [1, 2]) {
        const again = replayEvents(arrival(events, seed * 10 + order), DATA)
        expect(again.state).toEqual(expected.state)
        expect(again.log.map((event) => event.id)).toEqual(expected.log.map((event) => event.id))
      }
      for (const device of new Set(events.map((event) => event.device))) {
        const sequences = expected.log.filter((event) => event.device === device).map((event) => event.sequence)
        expect(sequences).toEqual([...sequences].sort((a, b) => a - b))
      }
      const attempts = expected.state.firstAttempts.map((attempt) => wordKey(attempt.word, attempt.pinyin))
      expect(new Set(attempts).size).toBe(attempts.length)
      const anchors = new Set(events.flatMap((event) => (event.kind === 'lesson' ? [wordKey(event.word, event.pinyin)] : [])))
      const taught = [...expected.state.lessonsByDay.values()].reduce((sum, count) => sum + count, 0)
      expect(taught).toBeLessThanOrEqual(anchors.size)
      expect(expected.state.lessons.size).toBeLessThanOrEqual(anchors.size)
    }
  })
})
