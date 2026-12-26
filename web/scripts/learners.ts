// Simulated learners over 180 days, to check that no answer is lost and no
// due date is wrong (docs/roadmap.md, Step 3). They stand in for saves from
// weeks of real use and from other learners, which HUIYI does not have yet.
//
//   npm run learners [-- NAMES...] [--days 180] [--save FOLDER]
//
// Each learner practices as the app would have them: the same session plans,
// events, numbering, replay after each answer, downloads and imports. What
// they did is also kept apart, in the order it really happened and with who
// knew what, and a short calculation below works out every due date from
// that, without the code that orders and combines histories:
//
//   - every answer ever given is there at the end, once
//   - every card has the due date worked out apart
//   - devices that exchanged files agree on everything
//   - no skipped word was ever asked, and no day had too many lessons
//
// A clock that was wrong by a day or more must move some dates: of the cards
// answered on it, and of those with a right time that replay rejected, as when
// the wrong ones around it are more (model/history.ts). They are counted as
// "wrong clock", with how many come sooner or later than with a right clock.
// None may be due later than its recorded times say (rule 5 of model/merge.ts).
// `--save` writes each learner's downloads there, for try-app and migration.
// Lesson data from HUIYI_DATA or ../data/build/mvp. Exits 1 if a check fails.

import { join } from 'node:path'
import { mkdirSync, writeFileSync } from 'node:fs'
import { loadData } from './data.ts'
import { random } from '../src/model/choices.ts'
import { canonicalJson, isLearning, legacyEvents, legacyLine, numberEvents, stampEvents, type ProgressEvent, type UnrecordedEvent } from '../src/model/events.ts'
import { afterImport, newHistory, type Saved } from '../src/model/eventStore.ts'
import { recentExposure } from '../src/model/exposure.ts'
import { localDay, wordKey, type LearnerEvent, type LearnerState } from '../src/model/learner.ts'
import { cardsOf, replayEvents } from '../src/model/merge.ts'
import { checkMigration } from '../src/model/migrationCheck.ts'
import { answerIn } from '../src/model/moveProgress.ts'
import { replayer } from '../src/model/replayer.ts'
import { DAY_MS, LADDER, QUICK_CHECK_STEP, type CardState, type Grade } from '../src/model/scheduler.ts'
import { afterAnswer, DEFAULT_SETTINGS, isPrimedAttempt, startSession, withoutRevealed, withoutSkipped } from '../src/model/session.ts'
import { answerItem, PROFILES } from '../src/model/simulate.ts'
import { fileText, planImport, readFile } from '../src/model/transfer.ts'

interface Learner {
  name: string
  profile: number // in PROFILES
  devices: number
  skips: number // how many words are skipped or restored a week
  clock?: (day: number, device: number) => number // how wrong a device's clock is, in ms
  movedOn?: number // the day an earlier version's v1 log is moved
  exchange?: number // every how many days the devices exchange files
}

const HOUR = 3_600_000
const LEARNERS: Learner[] = [
  { name: 'steady', profile: 1, devices: 1, skips: 0 },
  { name: 'moved-v1', profile: 0, devices: 1, skips: 0, movedOn: 90 },
  { name: 'moved-then-skips', profile: 2, devices: 1, skips: 3, movedOn: 60 },
  { name: 'skipper', profile: 1, devices: 1, skips: 14 },
  { name: 'clock-ahead-a-week', profile: 1, devices: 1, skips: 2, clock: (day) => (day >= 50 && day < 57 ? 30 * DAY_MS : 0) },
  { name: 'clock-a-year-back', profile: 0, devices: 1, skips: 0, clock: (day) => (day === 80 ? -365 * DAY_MS : 0) },
  { name: 'traveller', profile: 2, devices: 1, skips: 2, clock: (day) => (day % 40 > 30 ? 40 * 60_000 : 0) },
  { name: 'two-devices', profile: 1, devices: 2, skips: 0, exchange: 7 },
  { name: 'two-devices-skips', profile: 2, devices: 2, skips: 5, exchange: 14 },
  { name: 'two-devices-never-met', profile: 0, devices: 2, skips: 2, exchange: 180 },
  { name: 'three-devices-bad-clock', profile: 1, devices: 3, skips: 4, exchange: 10, clock: (day, device) => (device === 2 && day > 100 && day < 110 ? 5 * DAY_MS : device * 90_000) },
]

const START = Date.parse('2027-01-04T09:00:00')
const data = loadData()

interface Device {
  saved: Saved
  replay: ReturnType<typeof replayer>
}

/** A learner, the number of days and a seed in; what the checks found. */
async function run(learner: Learner, days: number, folder: string | null): Promise<string[]> {
  const problems: string[] = []
  const chance = random(LEARNERS.indexOf(learner) + 11)
  const profile = PROFILES[learner.profile % PROFILES.length]
  const memories = new Map<string, { stability: number; difficulty: number; last: number }>()
  const newMemory = (key: string, now: number, stability: number) => {
    if (!memories.has(key)) memories.set(key, { stability, difficulty: 0.6 + chance(), last: now })
    return memories.get(key)!
  }
  const devices: Device[] = Array.from({ length: learner.devices }, () => ({ saved: { about: newHistory([]), events: [] }, replay: replayer(data) }))
  const truth: Given[] = [] // every answer, in the order it happened
  const given = new Set<string>() // every event, by ID
  const words = [...data.words.values()]
  let ids = 0
  let round = 0 // between two exchanges
  let asked = 0
  let backup: { text: string; count: number } | null = null

  const record = (device: Device, events: readonly UnrecordedEvent[], now: number, day: number) => {
    const { about } = device.saved
    const index = devices.indexOf(device)
    const stamped = stampEvents(events, now + (learner.clock?.(day, index) ?? 0), () => `e-${++ids}`)
    const numbered = numberEvents(stamped, about.device, about.lastSequence, about.next.length > 0 ? about.next : undefined)
    device.saved = { about: { ...about, lastSequence: about.lastSequence + events.length, next: [] }, events: [...device.saved.events, ...numbered] }
    events.forEach((event, place) => {
      given.add(stamped[place].id)
      if (event.kind !== 'skip' && event.kind !== 'restore') truth.push({ id: stamped[place].id, event: { ...event, at: isWrong(learner, day, index) ? new Date(now).toISOString() : stamped[place].at } as LearnerEvent, device: index, round, day })
    })
  }
  const stateOf = (device: Device) => device.replay(device.saved.events, 'new')
  const take = async (device: Device, text: string) => {
    const plan = planImport(device.saved, await readFile(text))
    if (!plan.canCombine) throw new Error('the files cannot be combined')
    const { about, added } = afterImport(device.saved, plan.file.events, plan.file.names, 'combine')
    const replaced = new Set(added.map((event) => event.id))
    device.saved = { about, events: [...device.saved.events.filter((event) => !replaced.has(event.id)), ...added] }
  }

  for (let day = 0; day < days; day++) {
    // Mornings on the first device, evenings on the next, and so on.
    for (const [index, device] of devices.entries()) {
      if (chance() > profile.studyRate / Math.sqrt(devices.length)) continue
      let now = START + day * DAY_MS + index * 4 * HOUR + Math.floor(chance() * HOUR)
      const clock = () => now + (learner.clock?.(day, index) ?? 0)
      let { state, log } = stateOf(device)
      const exposure = () => recentExposure(log.slice(-700), data, clock()) // a sitting has fewer events; the whole log each time would take hours here
      const mayskip = learner.movedOn === undefined || day >= learner.movedOn
      const changeSkips = () => {
        const [target] = [...state.skipped]
        if (target && chance() < 0.45) {
          const word = words.find((each) => wordKey(each.simplified, each.pinyin) === target[0])!
          record(device, [{ kind: 'restore', word: word.simplified, pinyin: word.pinyin, skips: target[1] }], now, day)
        } else {
          const word = words[Math.floor(chance() ** 2 * words.length)]
          if (state.skipped.has(wordKey(word.simplified, word.pinyin))) return
          record(device, [{ kind: 'skip', word: word.simplified, pinyin: word.pinyin }], now, day)
        }
        ;({ state, log } = stateOf(device))
      }
      if (mayskip && chance() < learner.skips / 7) changeSkips()
      let session = startSession(state, data, clock(), DEFAULT_SETTINGS, exposure())
      for (let guard = 0; session.queue.length > 0 && guard < 400; guard++) {
        const item = session.queue[0]
        if ('word' in item && state.skipped.has(wordKey(item.word, data.words.get(item.word)!.pinyin))) problems.push(`day ${day}: ${item.word} was asked while skipped`)
        const primed = item.type === 'read' && isPrimedAttempt(state, item, data, exposure())
        const { events, result, seconds } = answerItem(item, primed, state, data, profile, clock(), chance, newMemory, memories)
        record(device, events, now, day)
        asked++
        now += seconds * 1000
        ;({ state, log } = stateOf(device))
        const shown = exposure()
        session = afterAnswer(session, state, data, item, result, shown)
        const { reviews, held } = withoutRevealed(state, session.queue, data, shown)
        if (held) session = { ...session, queue: reviews }
        if (mayskip && learner.skips > 0 && chance() < 0.004) {
          changeSkips()
          session = withoutSkipped(session, state, data)
        }
      }
      if (devices.length === 1 && !learner.clock) {
        const today = state.lessonsByDay.get(localDay(clock())) ?? 0
        if (today > DEFAULT_SETTINGS.newLessonsPerDay) problems.push(`day ${day}: ${today} lessons in a day`)
      }
    }
    if (day === learner.movedOn) {
      // What an earlier version saved, moved as the app does (moveProgress.ts).
      const log = devices[0].saved.events.map((event) => answerIn(event) as LearnerEvent)
      const report = await checkMigration(log, data)
      if (!report.passed) problems.push(`the move failed: ${report.problems.join('; ')}`)
      if (report.changed.length > 0) problems.push(`the move changed ${report.changed.length} dates`)
      const events = await legacyEvents(log)
      const renamed = new Map(devices[0].saved.events.map((event, index) => [event.id, events[index].id]))
      for (const each of truth) each.id = renamed.get(each.id) ?? each.id
      for (const [before, after] of renamed) if (given.delete(before)) given.add(after)
      const last = events.at(-1)!.id
      devices[0].saved = { about: { ...newHistory([]), copied: { line: (await legacyLine(log))!, last, at: START }, next: [last] }, events }
      backup = { text: JSON.stringify(log), count: log.length }
      if (folder) writeFileSync(join(folder, `${learner.name}-v1.json`), JSON.stringify(log, null, 1))
    }
    if (devices.length > 1 && ((day + 1) % learner.exchange! === 0 || day === days - 1)) {
      // Everyone gets everyone's file, some of them twice, in a different order each time.
      const files = devices.map((device) => fileText(device.saved, [], START))
      if (day % 2) files.reverse()
      for (const device of devices) for (const file of [...files, files[0]]) await take(device, file)
      round++
    }
  }

  // Nothing lost, nothing twice.
  for (const [index, device] of devices.entries()) {
    const here = new Set(device.saved.events.map((event) => event.id))
    const lost = [...given].filter((id) => !here.has(id))
    if (lost.length > 0) problems.push(`device ${index + 1} lacks ${lost.length} of ${given.size} events`)
    if (here.size !== device.saved.events.length || here.size !== given.size) problems.push(`device ${index + 1} has ${device.saved.events.length} events, not ${given.size}`)
  }
  const replays = devices.map((device) => replayEvents(device.saved.events, data))
  const duesOf = (state: LearnerState) => new Map([...state.cards].map(([key, card]) => [key, card.due]))
  const [final] = replays
  const dues = duesOf(final.state)
  for (const [index, each] of replays.entries()) {
    if (each.missing.length > 0) problems.push(`device ${index + 1}: ${each.missing.length} events are missing`)
    if (canonicalJson([...duesOf(each.state)].sort()) !== canonicalJson([...dues].sort())) problems.push(`device ${index + 1} has other dates than device 1`)
    // What the app showed after its last answer is what a fresh start shows.
    const shown = stateOf(devices[index])
    if (canonicalJson([...duesOf(shown.state)].sort()) !== canonicalJson([...duesOf(each.state)].sort())) problems.push(`device ${index + 1} shows other dates than after a reload`)
  }

  const reference = datesFrom(truth)
  const byWrongClock = truth.filter(({ day, device }) => isWrong(learner, day, device)).map(({ event }) => event as ProgressEvent)
  const apart = new Set((byWrongClock.length > 0 ? [...byWrongClock, ...final.rejected.map(({ event }) => event)] : []).flatMap(cardsOf))
  const uncorrected = apart.size > 0 ? duesOf(replayEvents(devices[0].saved.events, data, undefined, true).state) : dues
  let same = 0
  let sooner = 0 // by a wrong clock
  let later = 0
  const wrong: string[] = []
  for (const key of new Set([...dues.keys(), ...reference.keys()])) {
    const [ours, right] = [dues.get(key), reference.get(key)]
    if (ours === right) same++
    else if (apart.has(key) && ours !== undefined && ours <= uncorrected.get(key)!) {
      if (right !== undefined && ours > right) later++
      else sooner++
    }
    else wrong.push(`${key}: ${ours && new Date(ours).toISOString()} instead of ${right && new Date(right).toISOString()}`)
  }
  if (wrong.length > 0) problems.push(`${wrong.length} wrong due dates, such as ${wrong.slice(0, 3).join('; ')}`)

  // A download brings everything back in an empty browser, and the old backup adds nothing.
  const text = fileText(devices[0].saved, [], START)
  const empty: Device = { saved: { about: newHistory([]), events: [] }, replay: replayer(data) }
  await take(empty, text)
  if (canonicalJson([...duesOf(stateOf(empty).state)].sort()) !== canonicalJson([...dues].sort())) problems.push('a download imported elsewhere has other dates')
  if (backup) {
    const plan = planImport(devices[0].saved, await readFile(backup.text))
    if (plan.relation !== 'same' || plan.added > 0 || plan.hasNews) problems.push('the v1 backup is not recognized')
  }
  if (folder) writeFileSync(join(folder, `${learner.name}.json`), text)

  const skipped = devices[0].saved.events.filter((event) => !isLearning(event)).length
  const introductions = devices[0].saved.events.filter((event) => event.kind === 'introduction').length
  console.log(`${learner.name.padEnd(24)} ${String(asked).padStart(6)} cards ${String(given.size).padStart(6)} events ${String(skipped).padStart(4)} skips and restores ${String(introductions).padStart(3)} readings only | due dates: ${same} right, ${sooner + later} wrong clock${sooner + later > 0 ? ` (${sooner} sooner, ${later} later)` : ''}, ${wrong.length} wrong | ${problems.length === 0 ? 'ok' : 'FAILED'}`)
  return problems.map((problem) => `${learner.name}: ${problem}`)
}

/** One thing a learner did: `round` counts the exchanges of files before it. */
interface Given {
  id: string
  event: LearnerEvent
  device: number
  round: number
  day: number
}

/** Whether a device's clock was wrong by a day or more. */
const isWrong = (learner: Learner, day: number, device: number) => Math.abs(learner.clock?.(day, device) ?? 0) >= DAY_MS

/**
 * What a learner did, in the order it happened, in; when each card is due. A
 * device knows its own answers and those given before the last exchange. A
 * right answer before a card is due counts only if the device knew of
 * everything that moved the card; a miss always counts.
 */
function datesFrom(truth: readonly Given[]): Map<string, number> {
  const cards = new Map<string, { card: CardState; movedBy: Given[] }>()
  const lessons = new Set<string>()
  for (const given of truth) {
    const { event, device, round } = given
    const time = Date.parse(event.at)
    const start = (key: string, card: CardState) => {
      if (!cards.has(key)) cards.set(key, { card, movedBy: [given] })
    }
    const move = (key: string, grade: Grade) => {
      const { card, movedBy } = cards.get(key)!
      cards.set(key, { card: LADDER.next(card, grade, time), movedBy: [...movedBy, given] })
    }
    if (event.kind === 'vocab') {
      if (event.answer === 'new') start(`meaning|${event.word}|${event.pinyin}`, LADDER.atStep(0, time))
    } else if (event.kind === 'review') {
      const key = `${event.card}|${event.word}|${event.pinyin}`
      const known = cards.get(key)
      if (!known) {
        if (event.first && event.answer === 'got' && !event.primed) start(key, LADDER.atStep(QUICK_CHECK_STEP, time))
        else start(key, LADDER.next(LADDER.learning(time), event.answer, time))
        continue
      }
      if (event.answer !== 'missed') {
        const isEarly = known.card.step >= 0 && known.card.due > time
        if (isEarly && !known.movedBy.every((each) => each.device === device || each.round < round)) continue
        if (event.card === 'read' && event.primed) continue // looked up first
      }
      move(key, event.answer)
    } else {
      for (const reading of event.readings) start(`choose|${reading}`, LADDER.atStep(0, time))
      if (event.kind === 'introduction') continue
      const key = `read|${event.word}|${event.pinyin}`
      const right = event.recognition === 'read_correct'
      if (!lessons.has(key)) start(key, right ? LADDER.atStep(QUICK_CHECK_STEP, time) : LADDER.learning(time))
      else if (!right) move(key, 'missed') // taught on two devices, and not read the second time
      lessons.add(key)
    }
  }
  return new Map([...cards].map(([key, { card }]) => [key, card.due]))
}

const options = process.argv.slice(2)
const option = (name: string) => {
  const index = options.indexOf(name)
  return index < 0 ? null : options.splice(index, 2)[1]
}
const days = Number(option('--days') ?? 180)
const folder = option('--save')
if (folder) mkdirSync(folder, { recursive: true })
const chosen = LEARNERS.filter(({ name }) => options.length === 0 || options.includes(name))
const problems: string[] = []
for (const learner of chosen) problems.push(...(await run(learner, days, folder)))
for (const problem of problems) console.log(`FAILED ${problem}`)
console.log(problems.length === 0 ? `${chosen.length} learners over ${days} days: no answer lost, no wrong due date.` : `${problems.length} problems.`)
if (problems.length > 0) process.exit(1)
