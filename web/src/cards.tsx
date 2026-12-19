// The cards (docs/learning-design.md, "Cards").
//
// Every card commits the learner before it reveals anything: they read the
// word aloud (or say they can't), then see the answer and grade themselves.
// The vocabulary answer is a toggle on the answer side, so it costs no extra
// press unless the word is new to them.

import { useEffect, useState } from 'react'
import { Answer, Choices, Hanzi, Kbd, NewWordToggle, ReadingContext } from './components.tsx'
import { PRIMARY, position, useShortcut } from './keys.ts'
import { maskedMeaning, type ChoiceQuestion } from './model/choices.ts'
import type { UnstampedEvent } from './model/learner.ts'
import type { Grade } from './model/scheduler.ts'
import { readingKey, type AppData, type Lesson, type LessonWord } from './model/types.ts'

export type Emit = (events: UnstampedEvent[], result: Grade | 'lesson') => void

function vocabEvent(word: LessonWord, isNew: boolean): UnstampedEvent {
  return { kind: 'vocab', word: word.simplified, pinyin: word.pinyin, answer: isNew ? 'new' : 'known' }
}

/**
 * Lesson card. Recognition is assessed before the answer is shown: the
 * learner reads the word aloud and shows the answer, then says whether they
 * were right; or they say "Not yet" and just see it.
 */
export function LessonCard({ lesson, data, onDone }: { lesson: Lesson; data: AppData; onDone: Emit }) {
  const [step, setStep] = useState<'ask' | 'attempted' | 'not_yet'>('ask')
  const [isNew, setIsNew] = useState(false)
  const word = data.words.get(lesson.word)!
  const newCharacters = lesson.new.map((reading) => reading.character)

  const finish = (recognition: 'read_correct' | 'read_wrong' | 'not_yet') =>
    onDone(
      [
        {
          kind: 'lesson',
          lesson: lesson.number,
          word: word.simplified,
          pinyin: word.pinyin,
          readings: lesson.new.map((reading) => readingKey(reading.character, reading.pinyin)),
          recognition,
        },
        vocabEvent(word, isNew),
      ],
      'lesson',
    )

  return (
    <article className="card lesson-card" data-testid="lesson-card">
      <header className="card-label">New character · lesson {lesson.number}</header>
      <Hanzi word={word.simplified} highlight={word.simplified.length > 1 ? newCharacters : []} />
      {step === 'ask' ? (
        <div className="question">
          <ReadingContext word={word} />
          <p>Can you read it? Say it aloud, then check.</p>
          <Choices
            choices={[
              { label: 'Not yet', onClick: () => setStep('not_yet'), shortcut: position(0) },
              { label: 'Show answer', onClick: () => setStep('attempted'), tone: 'primary', shortcut: PRIMARY },
            ]}
          />
        </div>
      ) : (
        <>
          <Answer word={word} />
          {word.simplified.length > 1 && <NewReadings lesson={lesson} data={data} />}
          {word.simplified === '一个' && (
            <p className="note">Here 一 changes tone before 个, which is pronounced lightly.</p>
          )}
          <SoundClues lesson={lesson} data={data} />
          <SayItIn lesson={lesson} data={data} />
          <NewWordToggle checked={isNew} onChange={setIsNew} />
          {step === 'attempted' ? (
            <div className="question">
              <p>Did you read it right?</p>
              <Choices
                choices={[
                  { label: 'No', onClick: () => finish('read_wrong'), tone: 'bad', shortcut: position(0) },
                  { label: 'Yes', onClick: () => finish('read_correct'), tone: 'good', shortcut: position(1) },
                ]}
              />
            </div>
          ) : (
            <Choices choices={[{ label: 'Continue', onClick: () => finish('not_yet'), tone: 'primary', shortcut: PRIMARY }]} />
          )}
        </>
      )}
    </article>
  )
}

function NewReadings({ lesson, data }: { lesson: Lesson; data: AppData }) {
  return (
    <ul className="new-readings">
      {lesson.new.map((reading) => {
        const record = data.characters.get(reading.character)?.readings.find((each) => each.pinyin === reading.pinyin)
        return (
          <li key={reading.character}>
            New: <Hanzi word={reading.character} size="small" /> <span className="pinyin">{record?.display}</span>{' '}
            {record?.meaning}
          </li>
        )
      })}
    </ul>
  )
}

const SOUND_MATCH = { same: 'same sound', tone: 'same syllable, other tone', rhyme: 'rhymes' } as const

/**
 * The sound-component clue for each new reading that has one: 请 has 青
 * qīng (same syllable, other tone), and so do 情 and 清 if they were taught
 * in earlier lessons.
 */
function SoundClues({ lesson, data }: { lesson: Lesson; data: AppData }) {
  const clues = lesson.new.flatMap((reading) => {
    const sound = data.characters.get(reading.character)?.readings.find((each) => each.pinyin === reading.pinyin)?.sound
    return sound ? [{ character: reading.character, sound }] : []
  })
  if (clues.length === 0) return null
  return (
    <div className="sound-clues">
      {clues.map(({ character, sound }) => {
        const earlier = sound.siblings.filter((sibling) => sibling.lesson < lesson.number).slice(0, 3)
        return (
          <p key={character} data-testid="sound-clue">
            Sound clue: <Hanzi word={character} size="small" /> has <Hanzi word={sound.component} size="small" />{' '}
            <span className="pinyin">{sound.component_display}</span> ({SOUND_MATCH[sound.match]})
            {earlier.length > 0 && (
              <>
                , like{' '}
                {earlier.map((sibling, index) => (
                  <span key={sibling.character}>
                    {index > 0 && ' · '}
                    <Hanzi word={sibling.character} size="small" /> <span className="pinyin">{sibling.display}</span>
                  </span>
                ))}
              </>
            )}
          </p>
        )
      })}
    </div>
  )
}

function SayItIn({ lesson, data }: { lesson: Lesson; data: AppData }) {
  const groups = lesson.say_it_in.filter((group) => group.words.length > 0)
  if (groups.length === 0) return null
  return (
    <div className="say-it-in">
      {groups.map((group) => (
        <p key={group.character}>
          You say <Hanzi word={group.character} size="small" /> in:{' '}
          {group.words.map((name, index) => (
            <span key={name} className="example">
              {index > 0 && ' · '}
              <Hanzi word={name} size="small" highlight={[group.character]} />{' '}
              <span className="pinyin">{data.words.get(name)?.display}</span>
            </span>
          ))}
        </p>
      ))}
    </div>
  )
}

const GRADES: Array<{ grade: Grade; label: string; hint?: string; tone?: 'good' | 'bad' }> = [
  { grade: 'missed', label: 'Missed', tone: 'bad' },
  { grade: 'close', label: 'Close', hint: 'right sound, unsure tone' },
  { grade: 'got', label: 'Got it', tone: 'good' },
]

/**
 * Reading card: pronunciation recall for one word and its specific reading.
 * The learner reads aloud, then shows the answer and grades. The first time
 * they meet an unlocked word not asked about before, the answer side also
 * offers "New word to me".
 */
export function ReadCard({
  word,
  first,
  checkPrimed,
  askVocabulary,
  onDone,
}: {
  word: LessonWord
  first: boolean
  checkPrimed: () => boolean
  askVocabulary: boolean
  onDone: Emit
}) {
  // A lookup can help until reveal. Visiting the dictionary to study the answer comes later.
  const [attempt, setAttempt] = useState<{ primed: boolean } | null>(null)
  const shown = attempt !== null
  const [isNew, setIsNew] = useState(false)
  const graded = (answer: Grade) => {
    const review: UnstampedEvent = {
      kind: 'review',
      card: 'read',
      word: word.simplified,
      pinyin: word.pinyin,
      answer,
      first,
      ...(attempt?.primed ? { primed: true } : {}),
    }
    onDone(askVocabulary ? [review, vocabEvent(word, isNew)] : [review], answer)
  }
  return (
    <article className="card read-card" data-testid="read-card">
      <header className="card-label">{first ? 'New word · you have learned every character in it' : 'Read'}</header>
      <Hanzi word={word.simplified} />
      {!shown ? (
        <div className="question">
          <ReadingContext word={word} />
          <p>Read it aloud, then check.</p>
          <Choices choices={[{ label: 'Show answer', onClick: () => setAttempt({ primed: first && checkPrimed() }), tone: 'primary', shortcut: PRIMARY }]} />
        </div>
      ) : (
        <>
          <Answer word={word} />
          {askVocabulary && <NewWordToggle checked={isNew} onChange={setIsNew} />}
          <div className="question">
            <p>How did you do?</p>
            <Choices
              choices={GRADES.map((each, index) => ({
                label: each.label,
                hint: each.hint,
                tone: each.tone,
                onClick: () => graded(each.grade),
                shortcut: position(index),
              }))}
            />
          </div>
        </>
      )}
    </article>
  )
}

/** Meaning card, for words the learner said were new to them: vocabulary only. */
export function MeaningCard({ word, onDone }: { word: LessonWord; onDone: Emit }) {
  const [shown, setShown] = useState(false)
  const review = (answer: Grade) =>
    onDone([{ kind: 'review', card: 'meaning', word: word.simplified, pinyin: word.pinyin, answer, first: false }], answer)
  return (
    <article className="card meaning-card" data-testid="meaning-card">
      <header className="card-label">Meaning</header>
      <Hanzi word={word.simplified} />
      {!shown ? (
        <div className="question">
          <p className="pinyin">{word.display}</p>
          <p>What does it mean?</p>
          <Choices choices={[{ label: 'Show meaning', onClick: () => setShown(true), tone: 'primary', shortcut: PRIMARY }]} />
        </div>
      ) : (
        <>
          <Answer word={word} />
          <Choices
            choices={[
              { label: 'Missed', onClick: () => review('missed'), tone: 'bad', shortcut: position(0) },
              { label: 'Got it', onClick: () => review('got'), tone: 'good', shortcut: position(1) },
            ]}
          />
        </>
      )}
    </article>
  )
}

/** How long a right answer on a choice card stays on screen before the next card. */
export const CHOICE_ADVANCE_MS = 700

/**
 * Choice card: character recognition for one reading, graded by the app. A
 * word with one character blank, its pinyin and meaning; the learner picks
 * the character. Right: it fills the blank and the next card follows on its
 * own. Wrong: the right one is shown with the word, then Continue.
 */
export function ChoiceCard({ question, onDone }: { question: ChoiceQuestion; onDone: Emit }) {
  const [picked, setPicked] = useState<string | null>(null)
  const right = picked === question.character
  const finish = (choice: string) => {
    const answer: Grade = choice === question.character ? 'got' : 'missed'
    onDone(
      [
        {
          kind: 'review',
          card: 'choose',
          word: question.character,
          pinyin: question.pinyin,
          answer,
          first: false,
          chose: choice,
          context: question.context.simplified,
        },
      ],
      answer,
    )
  }
  useEffect(() => {
    if (!right || picked === null) return
    const timer = window.setTimeout(() => finish(picked), CHOICE_ADVANCE_MS)
    return () => window.clearTimeout(timer)
  }, [picked]) // finish depends only on the question, which is fixed for the card
  const characters = Array.from(question.context.simplified)
  return (
    <article className="card choice-card" data-testid="choice-card" data-picked={picked ?? undefined}>
      <header className="card-label">Which character?</header>
      <span className="hanzi hanzi-large" lang="zh-CN">
        {characters.map((character, index) =>
          character !== question.character ? ( // every occurrence is blank: 好好 must not show 好
            <span key={index}>{character}</span>
          ) : picked === null ? (
            <span key={index} className="blank" aria-label="blank" />
          ) : (
            <span key={index} className={right ? 'filled-right' : 'new-character'}>
              {question.character}
            </span>
          ),
        )}
      </span>
      <div className="pronunciation">
        <span className="pinyin">{question.context.display}</span>
      </div>
      <p className="meaning">
        {picked === null ? maskedMeaning(question.context.meaning, question.character) : question.context.meaning}
      </p>
      <div className="choices characters">
        {question.options.map((option, index) => (
          <OptionButton
            key={option}
            option={option}
            index={index}
            state={picked === null ? 'open' : option === question.character ? 'correct' : option === picked ? 'wrong' : 'other'}
            onPick={() => picked === null && setPicked(option)}
          />
        ))}
      </div>
      {picked !== null && !right && (
        <Choices choices={[{ label: 'Continue', onClick: () => finish(picked), tone: 'primary', shortcut: PRIMARY }]} />
      )}
    </article>
  )
}

function OptionButton({
  option,
  index,
  state,
  onPick,
}: {
  option: string
  index: number
  state: 'open' | 'correct' | 'wrong' | 'other'
  onPick: () => void
}) {
  const shortcut = position(index)
  useShortcut(shortcut, onPick, state === 'open')
  return (
    <button
      type="button"
      className={`choice ${state === 'correct' ? 'correct' : state === 'wrong' ? 'wrong' : ''}`}
      onClick={onPick}
      aria-disabled={state !== 'open'}
      aria-label={`${option}${state === 'correct' ? ', right answer' : state === 'wrong' ? ', your answer' : ''}`}
    >
      <span className="choice-label" lang="zh-CN">
        {option}
      </span>
      {state === 'open' && <Kbd shortcut={shortcut} />}
    </button>
  )
}
