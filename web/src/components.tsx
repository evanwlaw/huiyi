// Pieces shared by the cards and pages.

import { useContext, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { useFocusReturn } from './careful.ts'
import { FeedbackButton } from './feedback/feedback.tsx'
import { KeyboardHelp } from './keyboard.tsx'
import type { ActivityKind } from './model/session.ts'
import { Controls } from './controls.tsx'
import { useText } from './i18n.tsx'
import { Keycap, vocabularyKey } from './keycaps.tsx'
import { href } from './route.ts'
import { CharacterShortcuts, KeyboardContext, key, useShortcut } from './keys.ts'
import { Icon } from './icons.tsx'
import type { MessageKey } from './messages.ts'
import type { Role } from './model/journal.ts'
import { wordKey } from './model/learner.ts'
import { readingKey, type AppData, type Entry, type LessonWord, type SoundMatch } from './model/types.ts'
import { rememberReadings, rememberReveal } from './previewExposure.ts'
import { furtherEntries, pinyinIn, readableDefinition } from './references.ts'

/**
 * The one way to record pinyin or a meaning that stays on screen: when it
 * appears, when it goes away and on `pagehide` (a reload runs no cleanup), so
 * the 30 minutes run from the last look. `shown` names all that `record`
 * reads; empty while there is nothing. Each name keeps its own `record`, so
 * what leaves is recorded even when something else takes its place.
 */
export function useShownRecord(shown: string, record: () => void) {
  useLayoutEffect(() => {
    if (!shown) return
    record()
    window.addEventListener('pagehide', record)
    return () => {
      window.removeEventListener('pagehide', record)
      record()
    }
  }, [shown])
}

/** A word in large characters; characters listed in `highlight` are marked as new. */
export function Hanzi({ word, highlight = [], size = 'large' }: { word: string; highlight?: string[]; size?: 'large' | 'small' }) {
  return (
    <span className={`hanzi hanzi-${size}`} lang="zh-CN">
      {Array.from(word).map((character, index) => (
        <span key={index} className={highlight.includes(character) ? 'new-character' : undefined}>
          {character}
        </span>
      ))}
    </span>
  )
}

/**
 * A supporting word with its pinyin directly over each character (or under,
 * by preference), smaller than the card's main word: the examples, new
 * readings and sound clues on an answer side. The word and its pinyin stay
 * together when the line wraps. A reading that does not split one syllable
 * per character is shown beside the word instead. `cells` replaces
 * characters with other content, such as links.
 */
export function RubyWord({
  word,
  display,
  highlight = [],
  cells,
}: {
  word: string
  display?: string
  highlight?: string[]
  cells?: ReactNode[]
}) {
  const characters = Array.from(word)
  const syllables = display ? display.split(' ') : []
  if (syllables.length !== characters.length) {
    return (
      <span className="ruby-word-line">
        <span className="hanzi hanzi-small" lang="zh-CN">
          {characters.map((character, index) => (
            <span key={index} className={highlight.includes(character) ? 'new-character' : undefined}>
              {cells?.[index] ?? character}
            </span>
          ))}
        </span>
        {display && (
          <>
            {' '}
            <span className="pinyin" lang="zh-Latn-pinyin">{display}</span>
          </>
        )}
      </span>
    )
  }
  return (
    <span className="hanzi ruby-word" lang="zh-CN">
      {characters.map((character, index) => (
        <ruby key={index} className={highlight.includes(character) ? 'new-character' : undefined}>
          {cells?.[index] ?? character}
          <rt lang="zh-Latn-pinyin">{syllables[index]}</rt>
        </ruby>
      ))}
    </span>
  )
}

/**
 * The word a card is about, in large characters, with room for its pinyin
 * reserved directly above (or below, by preference) each character.
 * - `syllables` null: the question side. The pinyin slots are empty, so
 *   nothing can be read from them, but they hold their height: the
 *   characters stay where they are when the answer fills them in.
 * - `syllables` given: one per character, as ruby. A word whose reading
 *   does not split one per character shows it as a line instead (caller:
 *   `answerSyllables`).
 * `cells` replaces characters with other content (a choice card's blank).
 */
export function WordHanzi({
  word,
  syllables = null,
  highlight = [],
  cells,
}: {
  word: string
  syllables?: string[] | null
  highlight?: string[]
  cells?: ReactNode[]
}) {
  const characters = Array.from(word)
  return (
    <span className="hanzi hanzi-large word-ruby" lang="zh-CN" data-word={cells ? undefined : word} data-length={characters.length}>
      {characters.map((character, index) => (
        <ruby key={index} className={highlight.includes(character) ? 'new-character' : undefined}>
          {cells?.[index] ?? character}
          <rt lang="zh-Latn-pinyin" aria-hidden={syllables ? undefined : true}>
            {syllables?.[index] ?? ''}
          </rt>
        </ruby>
      ))}
    </span>
  )
}

/** A reading that does not align one syllable per character goes beside the word. */
export function answerSyllables(word: Pick<LessonWord, 'simplified' | 'display'>): string[] | null {
  const syllables = word.display.split(' ')
  return syllables.length === Array.from(word.simplified).length ? syllables : null
}

export const SOUND_MATCH: Record<SoundMatch, MessageKey> = { same: 'match.same', tone: 'match.tone', rhyme: 'match.rhyme' }

export type CardKind = 'new-character' | 'first-read' | 'word-review' | 'character-review' | 'meaning-review' | 'quick-check'

const CARD_KINDS: Record<CardKind, { family: 'character' | 'word'; label: MessageKey }> = {
  'new-character': { family: 'character', label: 'kind.newCharacter' },
  'character-review': { family: 'character', label: 'kind.characterReview' },
  'first-read': { family: 'word', label: 'kind.firstRead' },
  'word-review': { family: 'word', label: 'kind.wordReview' },
  'meaning-review': { family: 'word', label: 'kind.meaningReview' },
  'quick-check': { family: 'word', label: 'kind.quickCheck' },
}

/** Character activities are warm (sand, persimmon); word activities cool (glacier, steel). */
export function cardFamily(kind: CardKind): 'character' | 'word' {
  return CARD_KINDS[kind].family
}

interface ActivityProgress {
  activity: ActivityKind | 'check'
  done: number
  total: number
}

export function SessionHeader({ children, ...progress }: ActivityProgress & { children: ReactNode }) {
  return (
    <div className="session-header">
      {children}
      <div className="session-tools">
        <FeedbackButton compact />
        <KeyboardHelp />
      </div>
      {progress.total > 0 && <SessionProgress {...progress} />}
    </div>
  )
}

function SessionProgress({ activity, done, total }: ActivityProgress) {
  const { t, s } = useText()
  const label = activity === 'check' ? 'kind.quickCheck' : `session.${activity}` as const
  return (
    <div className="session-progress" data-activity={activity}>
      <div
        className="progress-track"
        role="progressbar"
        aria-label={s('session.progressLabel')}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={done}
        aria-valuetext={s('session.progressText', { done, total }) + ' · ' + s(label)}
        data-testid="session-progress"
      >
        <span className="progress-fill" style={{ transform: `scaleX(${total ? done / total : 0})` }} />
      </div>
      <span className="progress-count" aria-hidden="true">
        {t('session.progressShort', { done, total })} · {t(label)}
      </span>
    </div>
  )
}

/** One task heading per card. */
export function CardHeader({ kind, label }: { kind: CardKind; label?: ReactNode }) {
  const { t } = useText()
  const { label: key } = CARD_KINDS[kind]
  return (
    <h1 className="card-kind">
      <span className="card-label">
        <span>{label ?? t(key)}</span>
      </span>
    </h1>
  )
}

/** A word's dictionary entries grouped by reading, the word's own reading first. */
export function entryGroups(word: LessonWord): { display: string; entries: Entry[] }[] {
  const groups = new Map<string, Entry[]>()
  for (const entry of word.entries) groups.set(entry.display, [...(groups.get(entry.display) ?? []), entry])
  const own = (display: string) => (display.toLowerCase() === word.display.toLowerCase() ? 0 : 1)
  return [...groups].map(([display, entries]) => ({ display, entries })).sort((a, b) => own(a.display) - own(b.display))
}

const DICTIONARY_KEY = key('E')

/** One reading's records: a different traditional form or a name is tagged, each definition is on its own line. */
function EntryRecords({ word, entries }: { word: LessonWord; entries: Entry[] }) {
  const { t } = useText()
  return entries.map((entry, index) => (
    <div key={index} className="entry">
      {((entry.traditional && entry.traditional !== word.simplified) || entry.proper_name || entry.is_surname) && (
        <p className="entry-tags">
          {entry.traditional && entry.traditional !== word.simplified && (
            <span className="tag" lang="zh-TW">{entry.traditional}</span>
          )}
          {entry.proper_name && <span className="tag">{t('tag.name')}</span>}
          {entry.is_surname && <span className="tag">{t('tag.surname')}</span>}
        </p>
      )}
      <ol className="definitions" lang="en">
        {entry.definitions.map((definition, number) => (
          <li key={number}>{definition}</li>
        ))}
      </ol>
    </div>
  ))
}

/** The definitions are on screen, and with them the pinyin of the words they name, but not what those mean. */
export function rememberDefinitions(data: AppData, { simplified, entries }: { simplified: string; entries: Pick<Entry, 'definitions'>[] }) {
  for (const definition of entries.flatMap((entry) => entry.definitions)) {
    for (const { word, pinyin } of pinyinIn(definition, simplified)) {
      const target = data.words.get(word)
      if (target && target.pinyin.toLowerCase() === pinyin.toLowerCase()) rememberReveal(data, { word: target, shows: 'reading' })
      const syllables = pinyin.toLowerCase().split(' ')
      const characters = Array.from(word)
      if (syllables.length === characters.length) rememberReadings(characters.map((character, index) => readingKey(character, syllables[index])))
    }
  }
}

/** A word's readings other than its own, as the closed Dictionary line names them. */
const otherReadings = (word: LessonWord) =>
  entryGroups(word).filter((group) => group.display.toLowerCase() !== word.display.toLowerCase())

/**
 * The character readings that line adds to the word's own: 多少 "duō shǎo"
 * adds 少 shǎo. Its 多 duō is what the answer already prints.
 */
export function otherCharacterReadings(word: LessonWord): string[] {
  const characters = Array.from(word.simplified)
  const own = word.pinyin.toLowerCase().split(' ')
  const aligned = own.length === characters.length
  return otherReadings(word).flatMap(({ entries }) => {
    const syllables = entries[0].pinyin.toLowerCase().split(' ')
    if (syllables.length !== characters.length) return []
    return characters.flatMap((character, index) =>
      aligned && syllables[index] === own[index] ? [] : [readingKey(character, syllables[index])])
  })
}

/**
 * The dictionary record on a card's answer side, collapsed under a quiet
 * "Dictionary" line that names any other readings (also háng · héng), so the
 * main meaning stays the focus. Expanded, entries are grouped by reading.
 * The E key belongs to this disclosure only; the full entry is always open.
 * Closed, it already shows those other readings; open, also the pinyin its
 * definitions give other words (银行: 个[ge4]). Both count as seen.
 */
export function Entries({ word, data }: { word: LessonWord; data: AppData }) {
  const { t } = useText()
  const shortcuts = useContext(CharacterShortcuts)
  const details = useRef<HTMLDetailsElement>(null)
  const [open, setOpen] = useState(false)
  const shown = wordKey(word.simplified, word.pinyin)
  useShownRecord(shown, () => rememberReadings(otherCharacterReadings(word)))
  useShownRecord(open ? shown : '', () => rememberDefinitions(data, word))
  useShortcut(DICTIONARY_KEY, () => {
    const element = details.current
    if (!element) return
    element.open = !element.open
    if (element.open) element.querySelector('.entry-group')?.scrollIntoView({ block: 'nearest' })
    else element.closest('.card')?.scrollIntoView({ block: 'nearest' })
  }, word.entries.length > 0, true)
  if (word.entries.length === 0) return null
  const groups = entryGroups(word)
  const others = otherReadings(word).map((group) => group.display)
  return (
    <details ref={details} className="entries" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary aria-keyshortcuts={shortcuts ? DICTIONARY_KEY.label : undefined}>
        <span className="entries-action">
          <Icon name="book" size={16} />
          <span>{t('entries.title')}</span>
          {shortcuts && <Keycap name={DICTIONARY_KEY.label} decorative />}
        </span>
        {others.length > 0 && (
          <span className="entries-also">{t('entries.also', { readings: <span lang="zh-Latn-pinyin">{others.join(' · ')}</span> })}</span>
        )}
      </summary>
      <div className="entry-groups">
        {groups.map((group) => (
          <section key={group.display} className="entry-group">
            <p className="entry-reading pinyin" lang="zh-Latn-pinyin">{group.display}</p>
            <EntryRecords word={word} entries={group.entries} />
          </section>
        ))}
        <a className="full-entry" href={href({ page: 'word', word: word.simplified })}>
          {t('example.full')}<Icon name="forward" size={18} />
        </a>
      </div>
    </details>
  )
}

/**
 * What the dictionary says about one reading beyond the meaning above it, on
 * the full entry, always open. `forms`: the traditional forms already shown
 * with that meaning; a record with another form, or a name, is tagged.
 */
export function Definitions({ entries, meaning, forms }: { entries: Entry[]; meaning: string; forms: string[] }) {
  const { t } = useText()
  // With several forms each record says which is its own: 了 and 瞭.
  const isOther = ({ traditional }: Entry) => traditional !== '' && (forms.length > 1 || !forms.includes(traditional))
  const further = furtherEntries(entries, meaning, (entry) => isOther(entry) || entry.proper_name || entry.is_surname)
  if (further.length === 0) return null
  // 当 as 當 before its variant 噹, and the ordinary senses of 大学 before the title of the same name.
  const rank = (entry: Entry) => entry.proper_name || entry.is_surname ? 2 : entry.traditional === forms[0] ? 0 : 1
  further.sort((a, b) => rank(a) - rank(b))
  return (
    <div className="further" data-testid="definitions">
      {further.map((entry, index) => (
        <div key={index} className="entry">
          {(isOther(entry) || entry.proper_name || entry.is_surname) && (
            <p className="entry-tags">
              {isOther(entry) && <span className="tag" lang="zh-TW">{entry.traditional}</span>}
              {entry.proper_name && <span className="tag">{t('tag.name')}</span>}
              {entry.is_surname && <span className="tag">{t('tag.surname')}</span>}
            </p>
          )}
          <ol className="definitions" lang="en">
            {entry.definitions.map((definition, number) => <li key={number}>{readableDefinition(definition)}</li>)}
          </ol>
        </div>
      ))}
    </div>
  )
}

/** The cue contains no pinyin and is never used on meaning or character-choice questions. */
export function ReadingContext({ word }: { word: LessonWord }) {
  const { t } = useText()
  return word.context ? <p className="note context">{t('answer.context', { context: <span lang="zh-CN">{word.context}</span> })}</p> : null
}

/**
 * The answer side under a word: meaning, accepted alternatives and the
 * traditional form if different. The pinyin sits over the characters
 * (WordHanzi); only a word whose reading does not fit there shows it here.
 * Entries follow separately.
 */
export function Answer({ word, study = false }: { word: LessonWord; study?: boolean }) {
  const { t, s } = useText()
  return (
    <div className="answer">
      {answerSyllables(word) === null && (
        <div className="pronunciation">
          <span className="pinyin" lang="zh-Latn-pinyin">{word.display}</span>
        </div>
      )}
      {study && <h2 className="support-label">{t('answer.meaning')}</h2>}
      {word.alternatives && <p className="note">{t('answer.alternatives', { alternatives: word.alternatives.join(s('answer.or')) })}</p>}
      <p className="meaning" lang="en">{word.meaning}</p>
      {word.traditional && (
        <p className="traditional-line">{t('answer.traditional', { forms: <span lang="zh-TW">{word.traditional}</span> })}</p>
      )}
    </div>
  )
}

export interface Choice {
  label: ReactNode
  hint?: ReactNode
  onClick: () => void
  tone?: 'good' | 'bad' | 'primary'
  pressed?: boolean
  primary?: boolean
  lang?: string
  /** A stable identity when labels are elements. */
  id?: string
}

function ChoiceButton({ choice }: { choice: Choice }) {
  return (
    <button type="button" className={`choice ${choice.tone ?? ''}`} aria-pressed={choice.pressed} onClick={choice.onClick}>
      <span className="choice-label" lang={choice.lang}>
        {choice.label}
      </span>
      {choice.hint && <small>{choice.hint}</small>}
    </button>
  )
}

export function Choices({ choices }: { choices: Choice[] }) {
  return (
    <Controls key={choices.map(choice => choice.id).join('|')}
      primary={choices.findIndex(choice => choice.primary)} reveal={choices.some(choice => choice.id === 'show')}>
      <div className="choices">
        {choices.map((choice, index) => (
          <ChoiceButton key={choice.id ?? index} choice={choice} />
        ))}
      </div>
    </Controls>
  )
}

/**
 * "New word to me": the vocabulary answer, given on the answer side instead
 * of as a separate question. Left unticked, the word is recorded as not
 * marked new (the "known" vocabulary answer).
 */
export function NewWordToggle({ checked, onChange }: { checked: boolean; onChange: (checked: boolean) => void }) {
  const { t } = useText()
  const { scheme, layout } = useContext(KeyboardContext)
  const shortcuts = useContext(CharacterShortcuts)
  const shortcut = scheme === 'both' ? { keys: ['n', 'q'], label: 'N / Q' } : key(vocabularyKey[scheme])
  useShortcut(shortcut, () => onChange(!checked), true, true)
  return (
    <label className={`toggle ${checked ? 'on' : ''}`}>
      <input type="checkbox" aria-keyshortcuts={shortcuts ? vocabularyKey[layout] : undefined}
        checked={checked} onChange={(event) => onChange(event.target.checked)} />
      <span>
        {t('newWord.label')} {shortcuts && <Keycap name={vocabularyKey[layout]} decorative />} <small>{t('newWord.hint')}</small>
      </span>
    </label>
  )
}

/** A failed save: answers so far stay on this page, but not in the browser's storage. */
export function SaveError({ message, onRetry }: { message: string; onRetry: () => void }) {
  const { t } = useText()
  const part = useFocusReturn<HTMLDivElement>()
  return (
    <div ref={part} className="error save-error" role="alert">
      <p>{t('app.saveError', { message })}</p>
      <button type="button" className="button" onClick={onRetry}>{t('app.retry')}</button>
    </div>
  )
}

/** Another tab is the writer: this one only shows progress. */
export function OtherTab({ role }: { role: Role }) {
  const { t } = useText()
  if (role === 'waiting') return null
  return (
    <p className="note" role="status" data-testid="other-tab">
      {t('app.otherTab')}
    </p>
  )
}
