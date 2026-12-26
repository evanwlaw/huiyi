// Runs simulated learners with uneven knowledge through placement on real
// lesson data (roadmap Phase 5) and prints what was placed.
//
//   node scripts/placement.ts [data folder]
//
// Each learner knows a set of lesson words. Tapping and checking are honest
// except where a profile says otherwise: a known word is tapped (3% missed)
// and its pinyin chosen right (95%); an unknown word's pinyin is guessed
// (1 in 4). The figures test the placement rules; they do not predict real
// learners.

import { loadData } from './data.ts'
import { applyEvent, emptyState, lessonRecord, replay, type LearnerEvent, type UnstampedEvent } from '../src/model/learner.ts'
import { choiceQuestion, random } from '../src/model/choices.ts'
import { isExposed, recentExposure } from '../src/model/exposure.ts'
import { bandOf, nextScreen, pickChecks, placedLessons, placementEvents, recordScreen, startSweep } from '../src/model/placement.ts'
import { DAY_MS } from '../src/model/scheduler.ts'
import { afterAnswer, DEFAULT_SETTINGS, startSession } from '../src/model/session.ts'
import type { Lesson } from '../src/model/types.ts'

const data = loadData(process.argv[2])

const FOOD = /\b(eat|food|rice|tea|noodles?|dumplings?|meat|fish|eggs?|vegetables?|fruit|drink|cook|soup|sugar|salt|apple|chicken|pork|beef|milk|wine|beer|bread|cake|meal|breakfast|lunch|dinner|restaurant|delicious|hungry|kitchen|bowl|chopsticks|spicy|sweet|tasty)\b/

interface Profile {
  name: string
  knows: (lesson: Lesson, chance: () => number) => boolean
  claims?: (known: boolean, chance: () => number) => boolean // taps; default honest
}

const byBand = (shares: number[]) => (lesson: Lesson, chance: () => number) => chance() < shares[bandOf(lesson.number)]
const PROFILES: Profile[] = [
  { name: 'beginner', knows: () => false },
  {
    name: 'food words only',
    knows: (lesson) => FOOD.test(data.words.get(lesson.word)!.meaning) && lesson.number > 100,
  },
  { name: 'uneven, fading', knows: byBand([0.9, 0.7, 0.4, 0.15, 0.05]) },
  { name: 'strong', knows: byBand([0.98, 0.95, 0.9, 0.8, 0.5]) },
  { name: 'gaps in common words', knows: byBand([0.5, 0.8, 0.8, 0.6, 0.3]) },
  { name: 'over-claimer', knows: byBand([0.5, 0.1, 0.05, 0.05, 0.05]), claims: (known, chance) => known || chance() < 0.6 },
]
const SECONDS_PER_SCREEN = 20
const SECONDS_PER_CHECK = 8

function run(profile: Profile, seed: number) {
  const chance = random(seed * 7919 + 13)
  const known = new Set(data.lessons.filter((lesson) => profile.knows(lesson, chance)).map((lesson) => lesson.number))
  const claims = profile.claims ?? ((isKnown: boolean, next: () => number) => isKnown && next() > 0.03)
  let sweep = startSweep(data, emptyState(), seed)
  for (let screen = nextScreen(sweep); screen; screen = nextScreen(sweep)) {
    sweep = recordScreen(sweep, screen, screen.lessons.filter((lesson) => claims(known.has(lesson), chance)))
  }
  const checks = pickChecks(sweep, seed)
  const results = new Map(checks.map((lesson) => [lesson, known.has(lesson) ? chance() < 0.95 : chance() < 0.25]))
  const placed = placedLessons(sweep, results)
  const after = recovery(placed, known, Date.parse('2027-01-04T09:00:00'))
  const knownShown = sweep.shown.filter((lesson) => known.has(lesson))
  return {
    known: known.size,
    shown: sweep.shown.length,
    knownShown: knownShown.length,
    placed: placed.length,
    placedUnknown: placed.filter((lesson) => !known.has(lesson)).length,
    minutes: (sweep.screens * SECONDS_PER_SCREEN + checks.length * SECONDS_PER_CHECK) / 60,
    after,
  }
}

/**
 * After placement, seven days of real sessions, studied daily, recorded as
 * the app records them. The learner misses the first reading card of each
 * word placed that they cannot read, and answers everything else right.
 * Returns, for those words: how many came back; how many came back within
 * the sitting window after any card (lesson, reading, meaning or choice
 * card) had shown their pronunciation, which the
 * session rules should make 0; how many had it shown at any earlier time in
 * the seven days (spaced exposure, which the design accepts); and how many
 * were asked again after the miss.
 */
function recovery(placed: number[], known: Set<number>, start: number) {
  const wrong = new Map(placed.filter((lesson) => !known.has(lesson)).map((lesson) => [data.lessonsByNumber.get(lesson)!.word, lesson]))
  const events: LearnerEvent[] = placementEvents(placed, data).map((event) => ({ ...event, at: new Date(start).toISOString() }) as LearnerEvent)
  const state = replay(events)
  const returned = new Set<string>()
  const primed = new Set<string>()
  const shownEarlier = new Set<string>()
  const missed = new Set<string>()
  const retried = new Set<string>()
  for (let day = 1; day <= 7; day++) {
    const now = start + day * DAY_MS
    let session = startSession(state, data, now, DEFAULT_SETTINGS, recentExposure(events, data, now))
    for (let guard = 0; session.queue.length > 0 && guard < 3000; guard++) {
      const item = session.queue[0]
      const time = now + guard * 8000
      const at = new Date(time).toISOString()
      let answer: 'got' | 'missed' | 'lesson' = 'got'
      let newEvents: UnstampedEvent[] = []
      if (item.type === 'lesson') {
        const lesson = data.lessonsByNumber.get(item.lesson)!
        const word = data.words.get(lesson.word)!
        answer = 'lesson'
        newEvents = [
          lessonRecord(lesson, 'not_yet'),
          { kind: 'vocab', word: word.simplified, pinyin: word.pinyin, answer: 'known' },
        ]
      } else if (item.type === 'read') {
        const word = data.words.get(item.word)!
        if (wrong.has(item.word) && !item.first) {
          if (missed.has(item.word)) retried.add(item.word)
          else {
            returned.add(item.word)
            if (isExposed(word, recentExposure(events, data, time))) primed.add(item.word)
            if (isExposed(word, recentExposure(events, data, time, Infinity))) shownEarlier.add(item.word)
            answer = 'missed'
            missed.add(item.word)
          }
        }
        newEvents = [{ kind: 'review', card: 'read', word: word.simplified, pinyin: word.pinyin, answer, first: item.first }]
        if (!state.vocabulary.has(`${word.simplified}|${word.pinyin}`)) newEvents.push({ kind: 'vocab', word: word.simplified, pinyin: word.pinyin, answer: 'known' })
      } else if (item.type === 'meaning') {
        newEvents = [{ kind: 'review', card: 'meaning', word: item.word, pinyin: data.words.get(item.word)!.pinyin, answer: 'got', first: false }]
      } else if (item.type === 'introduction') {
        throw new Error('nothing is skipped here')
      } else {
        const context = choiceQuestion(state, data, item.character, item.pinyin).context.simplified
        newEvents = [{ kind: 'review', card: 'choose', word: item.character, pinyin: item.pinyin, answer: 'got', first: false, chose: item.character, context }]
      }
      for (const event of newEvents) {
        const stamped = { ...event, at } as LearnerEvent
        events.push(stamped)
        applyEvent(state, stamped)
      }
      session = afterAnswer(session, state, data, item, answer, recentExposure(events, data, time + 8000))
    }
  }
  return { wrong: wrong.size, returned: returned.size, primed: primed.size, shownEarlier: shownEarlier.size, retried: retried.size }
}

const SEEDS = [1, 2, 3, 4, 5]
console.log(`${data.lessons.length} lessons; mean of ${SEEDS.length} seeds`)
console.log('learner                 known  shown  known shown  placed  placed unknown  minutes')
for (const profile of PROFILES) {
  const runs = SEEDS.map((seed) => run(profile, seed))
  const mean = (pick: (result: ReturnType<typeof run>) => number) => runs.reduce((sum, each) => sum + pick(each), 0) / runs.length
  console.log(
    [
      profile.name.padEnd(22),
      mean((each) => each.known).toFixed(0).padStart(6),
      mean((each) => each.shown).toFixed(0).padStart(6),
      mean((each) => each.knownShown).toFixed(0).padStart(12),
      mean((each) => each.placed).toFixed(0).padStart(7),
      mean((each) => each.placedUnknown).toFixed(1).padStart(15),
      mean((each) => each.minutes).toFixed(1).padStart(8),
    ].join(' '),
  )
}

console.log('')
console.log('Words placed but not known, over the 7 days after placement (sums over the seeds)')
console.log('learner                 placed wrongly  came back  pronunciation shown in the sitting  shown at any earlier time  asked again after the miss')
for (const profile of PROFILES) {
  const runs = SEEDS.map((seed) => run(profile, seed).after)
  const sum = (pick: (each: (typeof runs)[number]) => number) => runs.reduce((total, each) => total + pick(each), 0)
  console.log(
    [
      profile.name.padEnd(22),
      String(sum((each) => each.wrong)).padStart(15),
      String(sum((each) => each.returned)).padStart(10),
      String(sum((each) => each.primed)).padStart(35),
      String(sum((each) => each.shownEarlier)).padStart(26),
      String(sum((each) => each.retried)).padStart(27),
    ].join(' '),
  )
}
