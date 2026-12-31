// The cards (docs/learning-design.md, "Cards").
//
// Every card commits the learner before it reveals anything: they read the
// word aloud (or say they can't), then see the answer and grade themselves.
// The vocabulary answer is a toggle on the answer side, so it costs no extra
// press unless the word is new to them.
//
// While a question is open, the card guards the page's interface text so its
// pinyin cannot give the answer away (i18n.tsx, useAssessmentGuard).

import { KeyboardContext } from './keys.ts'
import { useContext, useEffect, useState, type ReactNode } from 'react'
import { Answer, answerSyllables, CardHeader, cardFamily, Choices, Entries, Hanzi, NewWordToggle, ReadingContext, RubyWord, SOUND_MATCH, useShownRecord, WordHanzi, type CardKind, type Choice } from './components.tsx'
import { useFeedbackOpen, useFeedbackSubject } from './feedback/feedback.tsx'
import type { Subject } from './feedback/report.ts'
import { Examples } from './examples.tsx'
import { FamiliarWords, useFamiliarWords, type FamiliarGroup } from './familiarWords.tsx'
import { Icon } from './icons.tsx'
import { PlayButton } from './play.tsx'
import { hanSet, useAssessmentGuard, useText, useTextAvoiding } from './i18n.tsx'
import type { MessageKey } from './messages.ts'
import { Controls } from './controls.tsx'
import { maskedMeaning, type ChoiceQuestion } from './model/choices.ts'
import type { Familiarity } from './model/familiarity.ts'
import { lessonRecord, wordKey, type UnstampedEvent } from './model/learner.ts'
import type { Grade } from './model/scheduler.ts'
import { readingKey, type AppData, type Lesson, type LessonWord } from './model/types.ts'
import { practiceHelp } from './practiceHelp.ts'
import { rememberClues, rememberReveal } from './previewExposure.ts'

type Emit = (events: UnstampedEvent[], result: Grade | 'lesson') => void

interface GradeOption {
  label: MessageKey
  hint?: MessageKey
  tone?: 'good' | 'bad'
}

/** The self-grades, in display order. */
const GRADES: Record<Grade, GradeOption> = {
  missed: { label: 'grade.missed', tone: 'bad' },
  close: { label: 'grade.close', hint: 'grade.closeHint' },
  got: { label: 'grade.got', tone: 'good' },
}

/** Grade buttons for the grades a card offers, in the fixed order; labels can be replaced (a meaning card's 知道). */
function useGradeChoices(
  grades: Grade[],
  onGrade: (grade: Grade) => void,
  labels: Partial<Record<Grade, MessageKey>> = {},
): Choice[] {
  const { t } = useText()
  return (['missed', 'close', 'got'] as const)
    .filter((grade) => grades.includes(grade))
    .map((grade) => ({
      id: grade,
      label: t(labels[grade] ?? GRADES[grade].label),
      hint: GRADES[grade].hint && t(GRADES[grade].hint),
      tone: GRADES[grade].tone,
      onClick: () => onGrade(grade),
    }))
}

function vocabEvent(word: LessonWord, isNew: boolean): UnstampedEvent {
  return { kind: 'vocab', word: word.simplified, pinyin: word.pinyin, answer: isNew ? 'new' : 'known' }
}

/**
 * Pinyin on a card: a meaning or choice question prints it, and so does a
 * shown answer, whether or not a grade follows. An attempt's own help is
 * already fixed when this records.
 */
function useShownReading(data: AppData, word: LessonWord, isShown = true) {
  useShownRecord(isShown ? wordKey(word.simplified, word.pinyin) : '', () => rememberReveal(data, { word, shows: 'reading' }))
}

/** A reading question's word for a feedback report: its answer only once it shows. */
const shownOf = (word: LessonWord, isShown: boolean): Subject =>
  isShown ? { word: word.simplified, pinyin: word.display, meaning: word.meaning } : { word: word.simplified }

/** What to do with the answer after a missed reading, under its meaning. Nothing without a report. */
function PracticeHelp({ report, hasExamples = false }: { report?: Familiarity; hasExamples?: boolean }) {
  const { t } = useText()
  const help = practiceHelp(report, hasExamples)
  return help ? <p className="note" style={{ textAlign: 'start' }} data-testid="practice-help">{t(help)}</p> : null
}

/**
 * Lesson card. Recognition is assessed before the answer is shown: the
 * learner reads the word aloud and shows the answer, then says whether they
 * were right; or they say "Not yet" and just see it, with a study prompt that
 * follows `report`, their spoken familiarity with this lesson's sense.
 */
export function LessonCard({ lesson, data, onDone, checkPrimed, onReveal, familiarity, report }: {
  lesson: Lesson
  data: AppData
  onDone: Emit
  checkPrimed: (word: LessonWord) => boolean
  onReveal: (notYet: boolean) => void
  familiarity?: (lesson: Lesson) => ReactNode
  report?: Familiarity
}) {
  const { t } = useText()
  const [step, setStep] = useState<'ask' | 'attempted' | 'assisted' | 'not_yet'>('ask')
  // Fixed at reveal: a report made on this card must not move the buttons under a second tap.
  const [helpFor, setHelpFor] = useState<Familiarity>()
  const [isNew, setIsNew] = useState(false)
  const word = data.words.get(lesson.word)!
  const known = useFamiliarWords(lesson.new, [lesson.word])
  // Fixed at reveal, as the help is: a list arriving later must not move the buttons.
  const [familiar, setFamiliar] = useState<FamiliarGroup[]>([])
  const newCharacters = lesson.new.map((reading) => reading.character)
  useShownReading(data, word, step !== 'ask')
  useFeedbackSubject(shownOf(word, step !== 'ask'))
  useAssessmentGuard(step === 'ask' ? { withhold: hanSet(word.simplified) } : null)
  const grades = useGradeChoices(['missed', 'got'], (grade) => finish(grade === 'got' ? 'read_correct' : 'read_wrong'))

  /** Fixes how this attempt counts, then records that the answer is shown, then shows it. */
  const reveal = (next: 'attempted' | 'assisted' | 'not_yet') => {
    onReveal(next === 'not_yet')
    if (next === 'not_yet') setHelpFor(report)
    setFamiliar(known)
    setStep(next)
  }

  const finish = (recognition: 'read_correct' | 'read_wrong' | 'not_yet') =>
    onDone(
      [
        { ...lessonRecord(lesson, recognition), ...(step === 'assisted' && { primed: true }) },
        vocabEvent(word, isNew),
      ],
      'lesson',
    )

  return (
    <article className="card lesson-card" data-testid="lesson-card" data-family={cardFamily('new-character')}>
      <CardHeader
        kind="new-character"
        label={lesson.new.length > 1 ? t('kind.newCharacters') : undefined}
      />
      <WordHanzi
        word={word.simplified}
        syllables={step === 'ask' ? null : answerSyllables(word)}
        highlight={word.simplified.length > 1 ? newCharacters : []}
      />
      {step !== 'ask' && <PlayButton data={data} word={word} pinyin={word.pinyin} shortcut />}
      {step === 'ask' ? (
        <div className="question">
          <ReadingContext word={word} />
          <p className="prompt">{t('lesson.ask')}</p>
          <Choices
            choices={[
              { id: 'not-yet', label: t('lesson.notYet'), onClick: () => reveal('not_yet') },
              { id: 'show', label: t('lesson.showAnswer'), onClick: () => reveal(checkPrimed(word) ? 'assisted' : 'attempted'), tone: 'primary', primary: true },
            ]}
          />
        </div>
      ) : (
        <>
          {step === 'assisted' && <p className="note">{t('placement.assisted')}</p>}
          <Answer word={word} study />
          <PracticeHelp report={helpFor} hasExamples={lesson.say_it_in.some((group) => group.words.length > 0)} />
          {word.simplified.length > 1 && <NewReadings lesson={lesson} data={data} />}
          {word.simplified === '一个' && (
            <p className="note">
              {t('lesson.yige', { yi: <span lang="zh-CN">一</span>, ge: <span lang="zh-CN">个</span> })}
            </p>
          )}
          <SoundClues lesson={lesson} data={data} />
          <FamiliarWords data={data} groups={familiar} />
          <Examples lesson={lesson} data={data} without={familiar.flatMap((group) => group.words.map((each) => each.simplified))} />
          <NewWordToggle checked={isNew} onChange={setIsNew} />
          {step === 'attempted' ? (
            <div className="question">
              <p className="prompt">{t('read.how')}</p>
              <Choices choices={grades} />
            </div>
          ) : (
            <Choices choices={[{ id: 'continue', label: t('lesson.continue'), onClick: () => finish('not_yet'), tone: 'primary', primary: true }]} />
          )}
          {familiarity?.(lesson)}
          <Entries word={word} data={data} />
        </>
      )}
    </article>
  )
}

/**
 * A lesson whose word is skipped: teaches only the readings other words need.
 * Nothing is asked, so nothing is graded; the readings come back as choice
 * cards from the next day.
 */
export function IntroductionCard({ lesson, readings, data, onDone }: { lesson: Lesson; readings: string[]; data: AppData; onDone: Emit }) {
  const { t } = useText()
  const taught = { ...lesson, new: lesson.new.filter((each) => readings.includes(readingKey(each.character, each.pinyin))), say_it_in: lesson.say_it_in.filter((group) => readings.includes(readingKey(group.character, group.pinyin))) }
  // Fixed at first display: nothing is asked, so the card opens with its list.
  const known = useFamiliarWords(taught.new, [lesson.word])
  const [familiar] = useState(known)
  // Printed whether or not Continue saves the introduction.
  const introduced = taught.new.map((each) => readingKey(each.character, each.pinyin)).join(' ')
  useShownRecord(introduced, () => rememberClues(introduced.split(' ')))
  const records = taught.new.map((each) => data.characters.get(each.character)?.readings.find((reading) => reading.pinyin === each.pinyin))
  useFeedbackSubject({
    word: taught.new.map((each) => each.character).join(' '),
    pinyin: records.map((record) => record?.display ?? '').join(' '),
    meaning: records.map((record) => record?.meaning ?? '').join('; '),
  })
  const finish = () => onDone([{ kind: 'introduction', word: lesson.word, pinyin: lesson.pinyin, readings }], 'lesson')
  return (
    <article className="card lesson-card" data-testid="introduction-card" data-family={cardFamily('new-character')}>
      <CardHeader kind="new-character" label={taught.new.length > 1 ? t('kind.newCharacters') : undefined} />
      {taught.new.map((each) => {
        const record = data.characters.get(each.character)?.readings.find((reading) => reading.pinyin === each.pinyin)
        return (
          <div key={each.character}>
            <WordHanzi word={each.character} syllables={record ? [record.display] : null} />
            <p className="meaning" lang="en">{record?.meaning}</p>
          </div>
        )
      })}
      <p className="note">{t('lesson.introduction', { word: <span lang="zh-CN">{lesson.word}</span> })}</p>
      <SoundClues lesson={taught} data={data} />
      <FamiliarWords data={data} groups={familiar} />
      <Examples lesson={taught} data={data} without={familiar.flatMap((group) => group.words.map((each) => each.simplified))} />
      <Choices choices={[{ id: 'continue', label: t('lesson.continue'), onClick: finish, tone: 'primary', primary: true }]} />
    </article>
  )
}

function NewReadings({ lesson, data }: { lesson: Lesson; data: AppData }) {
  const { t } = useText()
  return (
    <ul className="new-readings">
      {lesson.new.map((reading) => {
        const record = data.characters.get(reading.character)?.readings.find((each) => each.pinyin === reading.pinyin)
        return (
          <li key={reading.character}>
            <span className="aside-label">{t('lesson.new')}</span> <RubyWord word={reading.character} display={record?.display} />{' '}
            {record?.meaning}
          </li>
        )
      })}
    </ul>
  )
}

/**
 * The sound-component clue for each new reading that has one: 请 has 青
 * qīng (same syllable, other tone), and so do 情 and 清 if they were taught
 * in earlier lessons. Their pinyin is recorded as seen, again on leaving.
 */
function SoundClues({ lesson, data }: { lesson: Lesson; data: AppData }) {
  const { t } = useText()
  const clues = lesson.new.flatMap((reading) => {
    const sound = data.characters.get(reading.character)?.readings.find((each) => each.pinyin === reading.pinyin)?.sound
    return sound ? [{ character: reading.character, sound, earlier: sound.siblings.filter((sibling) => sibling.lesson < lesson.number).slice(0, 3) }] : []
  })
  const printed = clues.flatMap(({ sound, earlier }) => [
    readingKey(sound.component, sound.component_pinyin),
    ...earlier.map((sibling) => readingKey(sibling.character, sibling.pinyin)),
  ]).join(' ')
  useShownRecord(printed, () => rememberClues(printed.split(' ')))
  if (clues.length === 0) return null
  return (
    <div className="sound-clues">
      {clues.map(({ character, sound, earlier }) => (
        <p key={character} data-testid="sound-clue">
          {t('clue.sound', {
            character: <Hanzi word={character} size="small" />,
            component: <RubyWord word={sound.component} display={sound.component_display} />,
            match: t(SOUND_MATCH[sound.match]),
          })}
          {earlier.length > 0 && (
            <>
              {t('clue.like')}{' '}
              {earlier.map((sibling, index) => (
                <span key={sibling.character}>
                  {index > 0 && ' · '}
                  <RubyWord word={sibling.character} display={sibling.display} />
                </span>
              ))}
            </>
          )}
        </p>
      ))}
    </div>
  )
}

/**
 * Reading card: pronunciation recall for one word and its specific reading.
 * The learner reads aloud, then shows the answer and grades. The first time
 * they meet an unlocked word not asked about before, the answer side also
 * offers "New word to me". `report` is given only on a retry of a known miss.
 */
export function ReadCard({
  word,
  data,
  report,
  first,
  byEar = false,
  checkPrimed,
  onReveal,
  askVocabulary,
  onDone,
}: {
  word: LessonWord
  data: AppData
  report?: Familiarity
  first: boolean
  /** In a session of words known by ear: the characters may never have been taught. */
  byEar?: boolean
  checkPrimed: () => boolean
  onReveal: () => void
  askVocabulary: boolean
  onDone: Emit
}) {
  const { t } = useText()
  // A lookup can help until reveal. Visiting the dictionary to study the answer comes later.
  const [attempt, setAttempt] = useState<{ primed: boolean; report?: Familiarity } | null>(null)
  const shown = attempt !== null
  // This attempt's help is fixed first; only then do later attempts and tabs learn the answer was shown.
  const reveal = () => {
    const primed = checkPrimed()
    onReveal()
    // Reading by ear lists no other known words: their pinyin would hold them back from this session.
    setFamiliar(byEar ? [] : known)
    setAttempt({ primed, report })
  }
  useShownReading(data, word, shown)
  useFeedbackSubject(shownOf(word, shown))
  const [isNew, setIsNew] = useState(false)
  // The lesson this word is built on, if any: its new readings get the familiar words.
  const anchored = data.lessonsByNumber.get(data.lessonByAnchor.get(wordKey(word.simplified, word.pinyin)) ?? 0)
  const known = useFamiliarWords(anchored?.new ?? [], [word.simplified])
  const [familiar, setFamiliar] = useState<FamiliarGroup[]>([])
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
  useAssessmentGuard(shown ? null : { withhold: hanSet(word.simplified) })
  const grades = useGradeChoices(['missed', 'close', 'got'], graded)
  // A first read is the learner's first attempt at a word built from known characters, not a word new to them.
  const kind: CardKind = first ? 'first-read' : 'word-review'
  return (
    <article className="card read-card" data-testid="read-card" data-family={cardFamily(kind)} data-kind={kind}>
      <CardHeader kind={kind} label={byEar && first ? t('heard.kind') : undefined} />
      <WordHanzi word={word.simplified} syllables={shown ? answerSyllables(word) : null} />
      {shown && <PlayButton data={data} word={word} pinyin={word.pinyin} shortcut />}
      {!shown ? (
        <div className="question">
          <ReadingContext word={word} />
          <p className="prompt">{t(!first ? 'read.ask' : byEar ? 'heard.ask' : 'read.askFirst')}</p>
          <Choices choices={[{ id: 'show', label: t('lesson.showAnswer'), onClick: () => reveal(), tone: 'primary', primary: true }]} />
        </div>
      ) : (
        <>
          <Answer word={word} study />
          <PracticeHelp report={attempt.report} />
          <FamiliarWords data={data} groups={familiar} />
          {askVocabulary && <NewWordToggle checked={isNew} onChange={setIsNew} />}
          <div className="question">
            <p className="prompt">{t('read.how')}</p>
            <Choices choices={grades} />
          </div>
          <Entries word={word} data={data} />
        </>
      )}
    </article>
  )
}

/** Meaning card, for words the learner said were new to them: vocabulary only. */
export function MeaningCard({ word, data, onDone, checkPreview, onReveal }: { word: LessonWord; data: AppData; onDone: Emit; checkPreview: () => boolean; onReveal: () => void }) {
  const { t } = useText()
  const [assisted, setAssisted] = useState<boolean | null>(null)
  useShownReading(data, word)
  useFeedbackSubject({ word: word.simplified, pinyin: word.display, meaning: assisted === null ? undefined : word.meaning })
  useShownRecord(assisted === null ? '' : wordKey(word.simplified, word.pinyin), () => rememberReveal(data, { word, shows: 'meaning' }))
  const review = (answer: Grade) => {
    if (assisted && answer === 'got') return onDone([], answer)
    onDone([{ kind: 'review', card: 'meaning', word: word.simplified, pinyin: word.pinyin, answer, first: false }], answer)
  }
  const grades = useGradeChoices(['missed', 'got'], review, { missed: 'meaning.missed', got: 'meaning.got' })
  return (
    <article className="card meaning-card" data-testid="meaning-card" data-family={cardFamily('meaning-review')}>
      <CardHeader kind="meaning-review" />
      {/* The pinyin is part of the question here: the card asks for the meaning. */}
      <WordHanzi word={word.simplified} syllables={answerSyllables(word)} />
      {assisted === null ? (
        <div className="question">
          <p className="prompt">{t('meaning.ask')}</p>
          <Choices choices={[{ id: 'show', label: t('meaning.show'), onClick: () => { const help = checkPreview(); onReveal(); setAssisted(help) }, tone: 'primary', primary: true }]} />
        </div>
      ) : (
        <>
          <Answer word={word} study />
          <div className="question">
            {assisted && <p className="note">{t('review.assisted')}</p>}
            <p className="prompt">{t('meaning.how')}</p>
            <Choices choices={grades} />
          </div>
          <Entries word={word} data={data} />
        </>
      )}
    </article>
  )
}

/** How long a right answer on a choice card stays on screen before the next card. */
const CHOICE_ADVANCE_MS = 700

/**
 * Choice card: character recognition for one reading, graded by the app. A
 * word with one character blank, its pinyin and meaning; the learner picks
 * the character. Right: it fills the blank and the next card follows on its
 * own. Wrong: the right one is shown with the word, then Continue.
 */
export function ChoiceCard({ data, makeQuestion, onDone, checkPreview, onReveal }: { data: AppData; makeQuestion: () => ChoiceQuestion; onDone: Emit; checkPreview: () => boolean; onReveal: (question: ChoiceQuestion) => void }) {
  // The parent keys this component by card and attempt, including across pauses.
  const [question] = useState(makeQuestion)
  useShownReading(data, question.context)
  const { t, s } = useTextAvoiding(question.character)
  const [attempt, setAttempt] = useState<{ choice: string; assisted: boolean } | null>(null)
  const picked = attempt?.choice ?? null
  useShownRecord(picked === null ? '' : question.character, () => rememberReveal(data, { character: question.character, pinyin: question.pinyin }))
  const { helpOpen } = useContext(KeyboardContext)
  const right = picked === question.character
  const feedbackOpen = useFeedbackOpen()
  useFeedbackSubject({
    word: picked === null ? question.context.simplified.replaceAll(question.character, '＿') : question.context.simplified,
    pinyin: question.context.display,
    meaning: picked === null ? maskedMeaning(question.context.meaning, question.character) : question.context.meaning,
  })
  // The pinyin is given; the answer is the character, so it stays out of the interface text too.
  useAssessmentGuard(picked === null ? { withhold: [question.character], avoid: [question.character] } : null)
  const finish = (choice: string) => {
    const answer: Grade = choice === question.character ? 'got' : 'missed'
    if (attempt?.assisted && answer === 'got') return onDone([], answer)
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
    if (helpOpen || feedbackOpen || !right || picked === null) return
    const timer = window.setTimeout(() => finish(picked), CHOICE_ADVANCE_MS)
    return () => window.clearTimeout(timer)
  }, [picked, helpOpen, feedbackOpen]) // finish depends only on the question, which is fixed for the card
  const characters = Array.from(question.context.simplified)
  const syllables = answerSyllables(question.context)
  return (
    <article className="card choice-card" data-testid="choice-card" data-picked={picked ?? undefined} data-family={cardFamily('character-review')}>
      <CardHeader kind="character-review" label={t('kind.characterReview')} />
      {/* The pinyin is given: the question is which character it belongs to. Every occurrence is blank: 好好 must not show 好. */}
      <WordHanzi
        word={question.context.simplified}
        syllables={syllables}
        cells={characters.map((character, index) =>
          character !== question.character ? undefined : picked === null ? (
            <span key={index} className="blank" role="img" aria-label={s('choice.blank')} />
          ) : (
            <span key={index} className={right ? 'filled-right' : 'new-character'}>
              {question.character}
            </span>
          ),
        )}
      />
      {syllables === null && (
        <div className="pronunciation">
          <span className="pinyin" lang="zh-Latn-pinyin">{question.context.display}</span>
        </div>
      )}
      <p className="meaning" lang="en">
        {picked === null ? maskedMeaning(question.context.meaning, question.character) : question.context.meaning}
      </p>
      <p className="prompt" role="status">
        {picked === null ? t('choice.ask') : right && attempt?.assisted ? t('review.assisted') : t(right ? 'choice.correct' : 'choice.correction', { option: question.character })}
      </p>
      <Controls enabled={picked === null}>
        <div className="choices characters" role="group" aria-label={s('choice.options')}>
          {question.options.map((option) => (
            <OptionButton
              key={option}
              option={option}
              answer={question.character}
              state={picked === null ? 'open' : option === question.character ? 'correct' : option === picked ? 'wrong' : 'other'}
              onPick={() => {
                if (picked !== null) return
                const assisted = checkPreview()
                onReveal(question)
                setAttempt({ choice: option, assisted })
              }}
            />
          ))}
        </div>
      </Controls>
      {picked !== null && !right && (
        <Choices choices={[{ id: 'continue', label: t('lesson.continue'), onClick: () => finish(picked), tone: 'primary', primary: true }]} />
      )}
    </article>
  )
}

function OptionButton({
  option,
  answer,
  state,
  onPick,
}: {
  option: string
  answer: string
  state: 'open' | 'correct' | 'wrong' | 'other'
  onPick: () => void
}) {
  const { s } = useTextAvoiding(answer)
  return (
    <button
      type="button"
      className={`choice ${state === 'correct' ? 'correct' : state === 'wrong' ? 'wrong' : ''}`}
      onClick={onPick}
      aria-disabled={state !== 'open'}
      aria-label={state === 'correct' ? s('choice.right', { option }) : state === 'wrong' ? s('choice.yours', { option }) : option}
    >
      <span className="choice-label" lang="zh-CN">
        {option}
      </span>
      {state === 'correct' && <Icon name="check" size={18} />}
      {state === 'wrong' && <Icon name="cross" size={18} />}
    </button>
  )
}
