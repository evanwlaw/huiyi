// Pieces shared by the cards and pages.

import { useContext, useRef, type ReactNode } from 'react'
import { useText } from './i18n.tsx'
import { Keycap } from './keycaps.tsx'
import { href } from './route.ts'
import { CharacterShortcuts, key, useShortcut, type Shortcut } from './keys.ts'
import { Icon } from './icons.tsx'
import type { MessageKey } from './messages.ts'
import type { Role } from './model/journal.ts'
import type { Entry, LessonWord, SoundMatch } from './model/types.ts'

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

/** One task heading per card. Placement also shows its check count. */
export function CardHeader({ kind, label, detail }: { kind: CardKind; label?: ReactNode; detail?: ReactNode }) {
  const { t } = useText()
  const { label: key } = CARD_KINDS[kind]
  const Heading = kind === 'quick-check' ? 'h2' : 'h1'
  return (
    <Heading className="card-kind">
      <span className="card-label">
        <span>{label ?? t(key)}</span>
      </span>
      {detail && <span className="card-kind-detail">{detail}</span>}
    </Heading>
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

/**
 * The full dictionary record, collapsed under a quiet "Dictionary" line that
 * names any other readings (also háng · héng), so the main meaning stays the
 * focus. Expanded, entries are grouped by reading, each definition on its
 * own line. Only ever on an answer side or a word page.
 */
export function Entries({ word, open = false }: { word: LessonWord; open?: boolean }) {
  const { t } = useText()
  const shortcuts = useContext(CharacterShortcuts)
  const details = useRef<HTMLDetailsElement>(null)
  useShortcut(DICTIONARY_KEY, () => {
    const element = details.current
    if (!element) return
    element.open = !element.open
    if (element.open) element.querySelector('.entry-group')?.scrollIntoView({ block: 'nearest' })
    else element.closest('.card')?.scrollIntoView({ block: 'nearest' })
  }, word.entries.length > 0, true)
  if (word.entries.length === 0) return null
  const groups = entryGroups(word)
  const others = groups.filter((group) => group.display.toLowerCase() !== word.display.toLowerCase()).map((group) => group.display)
  return (
    <details ref={details} className="entries" open={open}>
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
            {group.entries.map((entry, index) => (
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
            ))}
          </section>
        ))}
        {/* The word page starts open, and needs no link to itself. */}
        {!open && (
          <a className="full-entry" href={href({ page: 'word', word: word.simplified })}>
            {t('example.full')}<Icon name="forward" size={18} />
          </a>
        )}
      </div>
    </details>
  )
}

/** The cue contains no pinyin and is never used on meaning or character-choice questions. */
export function ReadingContext({ word }: { word: LessonWord }) {
  const { t } = useText()
  return word.context ? <p className="note context">{t('answer.context', { context: <span lang="zh-CN">{word.context}</span> })}</p> : null
}

/** A keyboard hint on a control; hidden on touch screens. */
export function Kbd({ shortcut }: { shortcut?: Shortcut }) {
  if (!shortcut) return null
  return (
    <kbd className="kbd" aria-hidden="true">
      {shortcut.label}
    </kbd>
  )
}

/** The answer side for a word: pinyin, meaning, traditional form if different, dictionary entries. */
export function Answer({ word }: { word: LessonWord }) {
  return (
    <div className="answer">
      <div className="pronunciation">
        <span className="pinyin">{word.display}</span>
      </div>
      {word.alternatives && <p className="note">Also correct here: {word.alternatives.join(' or ')}</p>}
      <p className="meaning">{word.meaning}</p>
      {word.traditional && (
        <p className="traditional-line">
          Traditional <span lang="zh-TW">{word.traditional}</span>
        </p>
      )}
      <Entries word={word} />
    </div>
  )
}

export interface Choice {
  label: string
  hint?: string
  onClick: () => void
  tone?: 'good' | 'bad' | 'primary'
  shortcut?: Shortcut
  lang?: string
}

function ChoiceButton({ choice }: { choice: Choice }) {
  useShortcut(choice.shortcut, choice.onClick)
  return (
    <button type="button" className={`choice ${choice.tone ?? ''}`} onClick={choice.onClick}>
      <span className="choice-label" lang={choice.lang}>
        {choice.label}
      </span>
      {choice.hint && <small>{choice.hint}</small>}
      <Kbd shortcut={choice.shortcut} />
    </button>
  )
}

/** Answer buttons in a row, each with its keyboard shortcut. */
export function Choices({ choices }: { choices: Choice[] }) {
  return (
    <div className="choices">
      {choices.map((choice) => (
        <ChoiceButton key={choice.label} choice={choice} />
      ))}
    </div>
  )
}

const NEW_WORD_KEY = key('N')

/**
 * "New word to me": the vocabulary answer, given on the answer side instead
 * of as a separate question. Left unticked, the word is recorded as not
 * marked new (the "known" vocabulary answer).
 */
export function NewWordToggle({ checked, onChange }: { checked: boolean; onChange: (checked: boolean) => void }) {
  useShortcut(NEW_WORD_KEY, () => onChange(!checked))
  return (
    <label className={`toggle ${checked ? 'on' : ''}`}>
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      <span>
        New word to me <small>I don't know it by ear</small>
      </span>
      <Kbd shortcut={NEW_WORD_KEY} />
    </label>
  )
}

/** A failed save: answers so far stay on this page, but not in the browser's storage. */
export function SaveError({ message }: { message: string }) {
  const { t } = useText()
  return (
    <p className="error" role="alert">
      {t('app.saveError', { message })}
    </p>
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
