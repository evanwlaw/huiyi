import { useEffect, useMemo, useRef, useState, createContext, Fragment, useContext, type ReactNode } from 'react'
import { useReady } from './careful.ts'
import { observeAnswers, rememberCharacter, rememberPreviews, rememberReadings } from './previewExposure.ts'
import { ShortcutList } from './keyboard.tsx'
import { Answer, answerSyllables, Definitions, entryGroups, ReadingContext, rememberDefinitions, RubyWord, SOUND_MATCH, useShownRecord, WordHanzi } from './components.tsx'
import { useOffline } from './offline/offline.ts'
import { FeedbackButton, useFeedbackSubject } from './feedback/feedback.tsx'
import { useText } from './i18n.tsx'
import { PlayButton } from './play.tsx'
import { Icon } from './icons.tsx'
import { ESCAPE, useShortcut } from './keys.ts'
import type { MessageKey } from './messages.ts'
import { wordKey, type LearnerState } from './model/learner.ts'
import { linkedReading, wordLessons, wordsByReading, wordStatus } from './model/lookup.ts'
import { search, type Reason } from './model/search.ts'
import { isSkipped, skippedWords } from './model/skips.ts'
import { readingKey, type AppData, type CharacterReading, type LessonCharacter, type LessonWord } from './model/types.ts'
import { editorialGloss, glossReferences, plainDefinition, readableDefinition, type Reference } from './references.ts'
import { href, navigate, type DictionaryOrigin } from './route.ts'

/** A page in the workspace, with a title and Esc for home; `back` adds a link up (word and character pages to Search). */
export function Page({ title, back, children }: { title?: ReactNode; back?: { href: string; label: ReactNode }; children: ReactNode }) {
  useShortcut(ESCAPE, () => navigate({ page: 'home' }))
  return (
    <div className="page">
      {back && (
        <a className="back-link" href={back.href}>
          <Icon name="back" size={16} />
          <span>{back.label}</span>
        </a>
      )}
      {title && <h1 className="page-title">{title}</h1>}
      {children}
    </div>
  )
}

// Keep the current query for the explicit Search link on word and character
// pages. The hash already handles browser Back and deep links.
export const SearchQuery = createContext<{ query: string; remember: (query: string) => void; from?: DictionaryOrigin }>({ query: '', remember: () => {} })

function useDictionaryBack() {
  const { query, from } = useContext(SearchQuery)
  const { t } = useText()
  if (from) return { href: href(from), label: from.page === 'skipped' ? t('skipped.title') : from.page === 'known' ? t('familiar.title') : t(`progress.${from.topic}`) }
  return { href: href({ page: 'search', query }), label: t('nav.search') }
}

function WordLink({ word, children }: { word: string; children?: ReactNode }) {
  const { from } = useContext(SearchQuery)
  return (
    <a href={href({ page: 'word', word, from })} lang="zh-CN">
      {children ?? word}
    </a>
  )
}

/** `reading`: the reading the character has where it is shown, which its entry then puts first. */
function CharacterLink({ character, reading }: { character: string; reading?: string }) {
  const { from } = useContext(SearchQuery)
  return (
    <a href={href({ page: 'character', character, reading, from })} lang="zh-CN" className="hanzi-link">
      {character}
    </a>
  )
}

const REASONS: Partial<Record<Reason, MessageKey>> = { redirect: 'reason.redirect', traditional: 'reason.traditional' }

/** A pause in typing this long means the results shown are being read. */
const SEARCH_SETTLE_MS = 500

export function SearchPage({ data, redirects, query }: { data: AppData; redirects: ReadonlyMap<string, string>; query: string }) {
  const { t, s, protectedCharacter } = useText()
  const [text, setText] = useState(query)
  const { remember } = useContext(SearchQuery)
  useEffect(() => setText(query), [query])
  useEffect(() => remember(text), [text, remember])
  const composing = useRef(false)
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => input.current?.focus(), [])
  const results = useMemo(() => search(text, data, redirects), [text, data, redirects])
  // Record only what the learner could read: rows on screen once typing
  // pauses, then rows scrolled to. Typing yinhang passes through 50 results
  // for "yi" that nobody reads.
  const list = useRef<HTMLUListElement>(null)
  useEffect(() => {
    if (!results.length) return
    let disconnect: (() => void) | undefined
    const settled = setTimeout(() => {
      disconnect = observeAnswers(list.current, data)
    }, SEARCH_SETTLE_MS)
    return () => {
      clearTimeout(settled)
      disconnect?.()
    }
  }, [results, data])
  // A character that is also a word is the first result, and has one entry.
  const character = Array.from(text.trim()).length === 1 && data.characters.has(text.trim()) && !data.words.has(text.trim()) ? text.trim() : null
  return (
    <Page title={t('search.title')}>
      <form
        className="search"
        role="search"
        onSubmit={(event) => {
          event.preventDefault()
          if (!composing.current && results[0]) navigate({ page: 'word', word: results[0].word.simplified })
        }}
      >
        <Icon name="search" />
        <input
          ref={input}
          onCompositionStart={() => { composing.current = true }}
          onCompositionEnd={() => { composing.current = false }}
          type="search"
          value={text}
          onChange={(event) => {
            setText(event.target.value)
            window.history.replaceState(null, '', href({ page: 'search', query: event.target.value }))
          }}
          placeholder={s(protectedCharacter('银行') ? 'search.guarded' : 'search.placeholder')}
          aria-label={s('search.label')}
          enterKeyHint="search"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
        />
      </form>
      {character && (
        <p className="note">{t('search.characterPage', { character: <CharacterLink character={character} /> })}</p>
      )}
      {text.trim() && results.length === 0 && <p className="note" role="status">{t('search.none')}</p>}
      {results.length > 0 && (
        <ul ref={list} className="results" aria-label={s('search.results')}>
          {results.map(({ word, reason }) => {
            const why = REASONS[reason]
            return (
              <li key={word.simplified} data-word={word.simplified}>
                <a href={href({ page: 'word', word: word.simplified })}>
                  <span className="hanzi result-word" lang="zh-CN">
                    {word.simplified}
                  </span>
                  <span className="result-text">
                    <span className="pinyin" lang="zh-Latn-pinyin" data-preview-word={word.simplified}>{word.display}</span>
                    {why && <span className="tag">{t(why)}</span>}
                    <span className="result-meaning" lang="en" data-meaning={word.simplified}>{word.meaning}</span>
                  </span>
                  <span className="result-arrow" aria-hidden="true">
                    <Icon name="forward" size={16} />
                  </span>
                </a>
              </li>
            )
          })}
        </ul>
      )}
    </Page>
  )
}

const ROLE: Record<'anchor' | 'unlocked', MessageKey> = { anchor: 'word.taught', unlocked: 'word.unlocked' }
const STATUS: Record<'not yet' | 'learning' | 'mastered', MessageKey> = {
  'not yet': 'status.notYet',
  learning: 'status.learning',
  mastered: 'status.mastered',
}

/** A word as a skip names it. One that is no longer in the lessons has only this. */
export type SkipTarget = Pick<LessonWord, 'simplified' | 'pinyin'>
/** Words and whether to skip or restore them in; whether it was saved. */
export type OnSkip = (words: SkipTarget[], skip: boolean) => Promise<boolean>

/** Skips or restores a word, or says that it could not be saved. `name` identifies the reading in a list. `ready`: useReady. */
function SkipButton({ word, skipped, name, ready, onSkip }: { word: SkipTarget; skipped: boolean; name?: string; ready: boolean; onSkip: OnSkip }) {
  const { t, s } = useText()
  const [state, setState] = useState<'ready' | 'saving' | 'failed'>('ready')
  const change = async () => {
    if (state === 'saving' || !ready) return
    setState('saving')
    setState((await onSkip([word], !skipped)) ? 'ready' : 'failed')
  }
  const label = skipped ? 'skip.restore' : 'skip.skip'
  return (
    <>
      <button type="button" className="button" onClick={() => void change()} onKeyDown={(event) => event.repeat && event.key === 'Enter' && event.preventDefault() /* held down: once, not one word after another */} data-testid="skip-word" aria-disabled={!ready} aria-busy={state === 'saving'} aria-label={name ? `${s(label)} ${name}` : undefined} aria-describedby={skipped ? undefined : 'skip-means'}>
        <Icon name={skipped ? 'reset' : 'skip'} size={16} />
        {t(label)}
      </button>
      {state === 'failed' && <p className="error" role="alert">{t('skip.failed')}</p>}
    </>
  )
}

/** Every skipped word, to restore from (#/skipped). `onSkip` is null where this tab cannot change progress. */
export function SkippedPage({ data, state, onSkip }: { data: AppData; state: LearnerState; onSkip: OnSkip | null }) {
  const { t } = useText()
  const words = useMemo(() => {
    const all = skippedWords(state, data)
    const counts = new Map<string, number>()
    for (const word of all) counts.set(word.simplified, (counts.get(word.simplified) ?? 0) + 1)
    return all.map(word => {
      const { simplified, pinyin } = word
      const display = data.words.get(simplified)?.entries.find(entry => entry.pinyin === pinyin)?.display ?? pinyin
      return { word, name: counts.get(simplified)! > 1 ? simplified + ' ' + display : simplified }
    })
  }, [data, state])
  const list = useRef<HTMLUListElement>(null)
  useEffect(() => observeAnswers(list.current, data), [words, data])
  // After a restore the next row is under the pointer: it waits a moment, and takes the focus.
  const ready = useReady(words.length)
  const [restored, setRestored] = useState<{ name: string; index: number } | null>(null)
  const focused = useRef(restored)
  useEffect(() => {
    if (!restored || focused.current === restored || words.some(row => row.name === restored.name)) return
    focused.current = restored
    const buttons = list.current?.querySelectorAll<HTMLElement>('[data-testid=skip-word]') ?? []
    ;(buttons[Math.min(restored.index, buttons.length - 1)] ?? document.getElementById('main'))?.focus({ preventScroll: true })
  }, [restored, words])
  return (
    <Page title={t('skipped.title')} back={{ href: '#/', label: 'Home' }}>
      <p className="note">{t(words.length > 0 ? 'skipped.explain' : 'skipped.none')}</p>
      <p role="status" data-testid="restored">{restored && t('skipped.restored', { word: <span lang="zh-CN">{restored.name}</span> })}</p>
      <ul className="skipped-words" data-testid="skipped-words" ref={list}>
        {words.map(({ word, name }, index) => (
          <li key={wordKey(word.simplified, word.pinyin)}>
            {'meaning' in word ? (
              <>
                <a data-preview-word={word.simplified} href={href({ page: 'word', word: word.simplified, from: { page: 'skipped' } })}><RubyWord word={word.simplified} display={word.display} /></a>
                <span lang="en" data-meaning={word.simplified}>{word.meaning}</span>
              </>
            ) : (
              <>
                <span lang="zh-CN">{name}</span>
                <span>{t('skipped.notTaught')}</span>
              </>
            )}
            {onSkip && <SkipButton word={word} skipped name={name} ready={ready} onSkip={async (given, skip) => {
              const saved = await onSkip(given, skip)
              if (saved) setRestored({ name, index })
              return saved
            }} />}
          </li>
        ))}
      </ul>
    </Page>
  )
}

function ReadingName({ word, display }: { word: string; display: string }) {
  return <><span lang="zh-CN">{word}</span> <span className="pinyin" lang="zh-Latn-pinyin">{display}</span></>
}

const lessonOf = (reading: CharacterReading): [MessageKey, number?] => reading.lesson ? ['word.taught', reading.lesson] : ['character.notTaught']

/** Each reading by name with where it comes in the course, in the order of the page. */
function CoursePlaces({ word, places }: { word: string; places: { display: string; place: [MessageKey, number?] }[] }) {
  const { t } = useText()
  return (
    <>
      <h2 className="support-label">{t('word.inCourse')}</h2>
      <dl className="facts">
        {places.map(({ display, place: [key, number] }) => (
          <Fragment key={display}>
            <dt><ReadingName word={word} display={display} /></dt>
            <dd>{t(key, number ? { number } : undefined)}</dd>
          </Fragment>
        ))}
      </dl>
    </>
  )
}

/**
 * Below everything the dictionary says: the course. It teaches one reading as
 * a word, so reading status and Skip are about that one, and name
 * it again if a character's other readings (`before`, `after`) are listed too.
 */
function CourseWord({ data, state, word, before = [], after = [], onSkip, familiarity }: EntryProps & { word: LessonWord; before?: CharacterReading[]; after?: CharacterReading[] }) {
  const { t } = useText()
  const place = useMemo(() => wordLessons(data).get(word.simplified), [data, word])
  const skipped = isSkipped(state, word)
  const ready = useReady(skipped)
  const listed = (reading: CharacterReading) => ({ display: reading.display, place: lessonOf(reading) })
  return (
    <section className="course" data-testid="course-word">
      <CoursePlaces word={word.simplified} places={[
        ...before.map(listed),
        { display: word.display, place: place ? [ROLE[place.role], place.lesson] : ['word.example'] },
        ...after.map(listed),
      ]} />
      {before.length + after.length > 0 && <h3><ReadingName word={word.simplified} display={word.display} /></h3>}
      {familiarity?.(word.simplified, word.pinyin.toLowerCase())}
      <dl className="facts">
        <dt>{t('word.readingIt')}</dt>
        <dd>{t(skipped ? 'status.skipped' : STATUS[wordStatus(state, word)])}</dd>
      </dl>
      {onSkip && (
        <div className="skip-action">
          <SkipButton word={word} skipped={skipped} name={`${word.simplified} ${word.display}`} ready={ready} onSkip={onSkip} />
          {skipped ? <a href={href({ page: 'skipped' })}>{t('skipped.title')}</a> : <span className="note" id="skip-means">{t('skip.means')}</span>}
        </div>
      )}
    </section>
  )
}

/** Where the definitions come from, with the way to its credit and license. */
function DefinitionSource() {
  const { t } = useText()
  return <p className="note definition-source">{t('entries.source', { source: <a href={href({ page: 'sources' })}>CC-CEDICT</a> })}</p>
}

/** `familiarity`: the reports for one lexical reading, independent of its position. */
type EntryProps = { data: AppData; state: LearnerState; reading?: string; onSkip: OnSkip | null; familiarity?: (word: string, reading: string) => ReactNode }

/** One character is one entry, whether it was opened as a word or as a character. */
export function WordPage({ word, ...entry }: EntryProps & { word: string }) {
  const record = Array.from(word).length === 1 ? entry.data.characters.get(word) : undefined
  return record ? <CharacterEntry {...entry} record={record} /> : <WordEntry {...entry} word={word} />
}

function WordEntry({ data, state, word: name, onSkip, familiarity }: EntryProps & { word: string }) {
  const { t, s } = useText()
  const back = useDictionaryBack()
  const word = data.words.get(name)
  useShownRecord(word ? wordKey(word.simplified, word.pinyin) : '', () => {
    rememberPreviews(data, [word!], true)
    rememberDefinitions(data, word!)
  })
  useFeedbackSubject(word ? { word: word.simplified, pinyin: word.display, meaning: word.meaning } : { word: name })
  if (!word) {
    const known = [...new Set(name)].filter((character) => data.characters.has(character))
    return (
      <Page title={<span lang="zh-CN">{name}</span>} back={back}>
        <p className="note">
          {t('word.missing', { name: <span lang="zh-CN">{name}</span> })}{' '}
          <a href={href({ page: 'search', query: name })}>{t('word.searchFor')}</a>
        </p>
        {known.length > 0 && (
          <p className="lookalikes">
            {t('word.characters')}{' '}
            {known.map((character) => <CharacterLink key={character} character={character} />)}
          </p>
        )}
      </Page>
    )
  }
  const isOwn = (display: string) => display.toLowerCase() === word.display.toLowerCase()
  const groups = entryGroups(word)
  const own = groups.filter(({ display }) => isOwn(display)).flatMap(({ entries }) => entries)
  const others = groups.filter(({ display }) => !isOwn(display))
  return (
    <Page back={back}>
      <article className="card word-page" data-testid="word-page">
        <h1 className="headword" lang="zh-CN" aria-label={word.simplified}>
          <WordHanzi word={word.simplified} syllables={answerSyllables(word)} />
        </h1>
        {/* The heading's label is hanzi only and its ruby splits the reading: say the visible pinyin once, whole. */}
        {answerSyllables(word) && <p className="visually-hidden" lang="zh-Latn-pinyin">{word.display}</p>}
        <PlayButton data={data} word={word} pinyin={word.pinyin} shortcut />
        <Answer word={word} />
        <ReadingContext word={word} />
        <Definitions entries={own} meaning={word.meaning} forms={[word.traditional || word.simplified]} />
        {others.length > 0 && (
          <section className="other-readings" data-testid="other-readings">
            <h2 className="support-label">{t('entries.others')}</h2>
            {others.map(({ display, entries }) => (
              <section key={display} className="reading">
                <h3 className="pinyin" lang="zh-Latn-pinyin">{display}</h3>
                <PlayButton data={data} word={word} pinyin={entries[0].pinyin} />
                <Definitions entries={entries} meaning="" forms={[word.traditional || word.simplified]} />
              </section>
            ))}
          </section>
        )}
        <h2 className="support-label">{t('word.characters')}</h2>
        <ul className="word-characters" aria-label={s('word.characters')}>
          {Array.from(word.simplified).map((character, index) => {
            const linked = linkedReading(word, index, data)
            const reading = data.characters
              .get(character)
              ?.readings.find((each) => each.pinyin === linked)
            return (
              <li key={index}>
                <RubyWord
                  word={character}
                  display={reading?.display ?? linked}
                  cells={[data.characters.has(character) ? <CharacterLink character={character} reading={linked} /> : undefined]}
                />
                {reading && <span lang="en">{reading.meaning}</span>}
              </li>
            )
          })}
        </ul>
        {word.entries.length > 0 && <DefinitionSource />}
        <FeedbackButton about="word" />
        <CourseWord data={data} state={state} word={word} onSkip={onSkip} familiarity={familiarity} />
      </article>
    </Page>
  )
}

const WORDS_PER_READING = 8

export function CharacterPage({ character, ...entry }: EntryProps & { character: string }) {
  const { t } = useText()
  const back = useDictionaryBack()
  const record = entry.data.characters.get(character)
  if (record) return <CharacterEntry {...entry} record={record} />
  return (
    <Page title={<span lang="zh-CN">{character}</span>} back={back}>
      <p className="note">{t('character.missing', { character: <span lang="zh-CN">{character}</span> })}</p>
    </Page>
  )
}

/** A word whose pinyin an entry shows without its being the subject: 道行 dào héng, 便宜 pián yi "cheap". */
function rememberReference(data: AppData, { word, pinyin, target }: Reference) {
  if (target) return rememberPreviews(data, [target])
  const syllables = pinyin?.toLowerCase().split(' ')
  if (syllables) rememberReadings(Array.from(word).map((character, index) => readingKey(character, syllables[index])))
}

/** A reading's short meaning. One that is only "used in" a word names that word's reading and meaning too. */
function Gloss({ meaning, references }: { meaning: string; references: Reference[] | null }) {
  const { t } = useText()
  if (!references) return <span lang="en">{readableDefinition(meaning)}</span>
  return t('character.usedIn', { words: references.map((reference, index) => {
    const { word, traditional, display, target, note } = reference
    const editorial = editorialGloss(reference)
    const gloss = target ? target.meaning : note
    return (
      <span key={word}>
        {index > 0 && ', '}
        {target ? <WordLink word={word} /> : <span lang="zh-CN">{word}</span>}
        {traditional && <span lang="zh-TW">/{traditional}</span>}
        {display && <> <span className="pinyin" lang="zh-Latn-pinyin">{display}</span></>}
        {editorial ? <> · {t(editorial)}</> : gloss && <> · <span lang="en">{gloss}</span></>}
      </span>
    )
  }) })
}

/**
 * The entry of one character, for both #/word/行 and #/character/行. The
 * reading the learner came from is first, then the one the course teaches as a
 * word (行 xíng), then the rest, each with all its definitions. The order is
 * display only: status and Skip belong to the course word.
 */
function CharacterEntry({ data, state, record, reading: hint, onSkip, familiarity }: EntryProps & { record: LessonCharacter }) {
  const { t } = useText()
  const back = useDictionaryBack()
  const character = record.simplified
  const word = data.words.get(character)
  const words = useMemo(() => wordsByReading(character, data), [character, data])
  const references = useMemo(() => new Map(record.readings.map((each) => [each.pinyin, glossReferences(character, each, data)])), [character, record, data])
  useShownRecord(character, () => {
    if (word) {
      rememberPreviews(data, [word], true)
      rememberDefinitions(data, word)
    }
    rememberCharacter(record)
    for (const each of references.values()) each?.forEach((reference) => rememberReference(data, reference))
  })

  const own = word && record.readings.find((each) => each.pinyin === word.pinyin.toLowerCase())
  const lead = record.readings.find((each) => each.pinyin === hint) ?? own ?? record.readings[0]
  const rank = (reading: CharacterReading) => reading === lead ? 0 : reading === own ? 1 : 2
  const [, ...others] = [...record.readings].sort((a, b) => rank(a) - rank(b))
  const display = (reading: CharacterReading) => reading === own ? word!.display : reading.display

  const inOrder = [lead, ...others]
  useFeedbackSubject({
    word: character,
    pinyin: inOrder.map(display).join(' · '),
    meaning: inOrder.map((each) => each === own ? word!.meaning : readableDefinition(each.meaning)).join(' · '),
  })

  /** A reading's meaning, context and definitions, then what helps to remember it. */
  const body = (reading: CharacterReading) => {
    const entries = word?.entries.filter((entry) => entry.pinyin.toLowerCase() === reading.pinyin) ?? []
    // Without records the traditional forms are known for the character only.
    const forms = reading === own ? [word!.traditional || character]
      : word ? [...new Set(entries.map((entry) => entry.traditional || character))]
      : reading === lead ? record.traditional.filter((form) => form !== character) : []
    // The short meaning drops a definition's pinyin (variant of 瞭); the definition itself says it once, in full.
    const full = references.get(reading.pinyin) ? undefined : entries.flatMap((entry) => entry.definitions).find((each) => plainDefinition(each) === reading.meaning)
    const meaning = reading === own ? word!.meaning : full ?? reading.meaning
    // Without this entry itself or a word the meaning already names.
    const examples = (words.get(reading.pinyin) ?? [])
      .filter((each) => each !== word && !references.get(reading.pinyin)?.some(({ target }) => target === each)).slice(0, WORDS_PER_READING)
    return (
      <>
        {reading === own ? <><Answer word={word!} /><ReadingContext word={word!} /></> : (
          <div className="answer">
            <p className="meaning"><Gloss meaning={meaning} references={references.get(reading.pinyin) ?? null} /></p>
            {forms.some((form) => form !== character) && (
              <p className="traditional-line">{t('answer.traditional', { forms: <span lang="zh-TW">{forms.join(' ')}</span> })}</p>
            )}
          </div>
        )}
        <Definitions entries={entries} meaning={meaning} forms={forms} />
        {word && familiarity?.(character, reading.pinyin)}
        {(reading.sound || examples.length > 0) && (
          <div className="reading-support">
            {examples.length > 0 && (
              <p className="reading-words">
                <span className="reading-words-label">{t('character.words')}</span>{' '}
                {examples.map((each, index) => (
                  <span key={each.simplified}>
                    {index > 0 && ' · '}
                    <WordLink word={each.simplified} />
                  </span>
                ))}
              </p>
            )}
            {reading.sound && (
              <p className="note">
                {t('clue.component', {
                  component: <span lang="zh-CN">{reading.sound.component}</span>,
                  pinyin: reading.sound.component_display,
                  match: t(SOUND_MATCH[reading.sound.match]),
                })}
              </p>
            )}
          </div>
        )}
      </>
    )
  }
  return (
    <Page back={back}>
      <article className="card word-page character-page" data-testid={word ? 'word-page' : 'character-page'}>
        <h1 className="headword" lang="zh-CN" aria-label={character}>
          <WordHanzi word={character} syllables={[display(lead)]} />
        </h1>
        <p className="visually-hidden" lang="zh-Latn-pinyin">{display(lead)}</p>
        {word && <PlayButton data={data} word={word} pinyin={lead === own ? word.pinyin : lead.pinyin} shortcut />}
        <div className="reading" data-reading-row={lead.pinyin}>{body(lead)}</div>
        {others.length > 0 && (
          <section className="other-readings" data-testid="other-readings">
            <h2 className="support-label">{t('entries.others')}</h2>
            {others.map((reading) => (
              <section key={reading.pinyin} className="reading" data-reading-row={reading.pinyin}>
                <h3 className="pinyin" lang="zh-Latn-pinyin">{display(reading)}</h3>
                {word && <PlayButton data={data} word={word} pinyin={reading === own ? word.pinyin : reading.pinyin} />}
                {body(reading)}
              </section>
            ))}
          </section>
        )}
        {record.similar.length > 0 && (
          <p className="lookalikes">
            {t('character.looksLike')}{' '}
            {record.similar.map((other, index) => (
              <span key={other}>
                {index > 0 && ' '}
                <CharacterLink character={other} />
              </span>
            ))}
          </p>
        )}
        {word && word.entries.length > 0 && <DefinitionSource />}
        <FeedbackButton about="word" />
        {word && own ? (
          <CourseWord data={data} state={state} word={word} before={lead === own ? [] : [lead]} after={others.filter((each) => each !== own)} onSkip={onSkip} />
        ) : (
          <section className="course">
            <CoursePlaces word={character} places={[lead, ...others].map((each) => ({ display: each.display, place: lessonOf(each) }))} />
          </section>
        )}
      </article>
    </Page>
  )
}

export function AboutPage() {
  const { t } = useText()
  const offline = useOffline()
  return (
    <Page title={t('about.title')}>
      <section className="prose">
        <p>{t('about.intro')}</p>
        <h2>{t('about.method')}</h2>
        <p>{t('about.practice')}</p>
        <p>{t('about.review')}</p>
        <p><a href={href({ page: 'sources' })}>{t('footer.licenses')}</a></p>
        <h2>{t('about.progressTitle')}</h2>
        <p>{t('about.progress')}</p>
        <p><a href={href({ page: 'privacy' })}>{t('nav.privacy')}</a></p>
        <details className="entries">
          <summary><Icon name="keyboard" />{t('about.keyboardTitle')}</summary>
          <ShortcutList elsewhere />
        </details>
        <p className="note" data-testid="version">{t('about.version', { version: __APP_VERSION__ })} {t(offline === 'none' ? 'offline.none' : 'offline.ready')}</p>
      </section>
    </Page>
  )
}

const CONTACT = 'info@projecthui.com'

/** What HUIYI and its host keep about a visitor. A change to what is stored or sent changes this page and its date. */
export function PrivacyPage() {
  const { t } = useText()
  return (
    <Page title={t('nav.privacy')}>
      <section className="prose">
        <p>{t('privacy.who', { name: 'Evan Law', email: <a href={'mailto:' + CONTACT}>{CONTACT}</a> })}</p>
        <h2>{t('about.progressTitle')}</h2>
        <p>{t('privacy.device')}</p>
        <h2>{t('privacy.hostTitle')}</h2>
        <p>{t('privacy.host', { host: <a href="https://www.cloudflare.com/privacypolicy/" target="_blank" rel="noreferrer">Cloudflare</a> })}</p>
        <h2>{t('feedback.open')}</h2>
        <p>{t('privacy.feedback')}</p>
        <h2>{t('privacy.rightsTitle')}</h2>
        <p>{t('privacy.rights')}</p>
        <p className="note">{t('privacy.updated', { date: '2026-12-31' })}</p>
      </section>
    </Page>
  )
}

// Names, notices and upstream links follow data/build/LICENSE. Keep source
// titles and license identifiers intact in each interface language.
const CC = ['CC BY-SA 4.0', 'https://creativecommons.org/licenses/by-sa/4.0/'] as const
const APACHE = ['Apache-2.0', 'https://www.apache.org/licenses/LICENSE-2.0'] as const
const localNotice = (file: string) => import.meta.env.BASE_URL + file

type Source = [name: ReactNode, url: string, creator: ReactNode, license: readonly [ReactNode, string], usage?: MessageKey, original?: string]

export function SourcesPage() {
  const { t } = useText()
  const groups: [title: MessageKey, explanation: MessageKey, sources: Source[]][] = [
    ['source.frequency', 'source.order', [
      [t('source.mainland'), 'https://shiberu.app/chinese-frequency-list', 'Shiberu', CC, undefined, 'Shiberu Chinese (Mandarin) Word Frequency List 2026'],
      [t('source.taiwan'), 'https://shiberu.app/traditional-chinese-frequency-list', 'Shiberu', CC, undefined, 'Shiberu Traditional Chinese (Taiwan) Word Frequency List 2026'],
      ['HSK 3.0 · GF0025-2021', 'https://github.com/elkmovie/hsk30', '© 2021 Pleco Inc.', ['MIT', localNotice('MIT-hsk30.txt')], 'source.hsk'],
    ]],
    ['source.words', 'source.cedict', [
      ['CC-CEDICT', 'https://www.mdbg.net/chinese/dictionary?page=cedict', 'MDBG · CEDICT © 1997, 1998 Paul Andrew Denisowski', CC],
    ]],
    ['source.characters', 'source.connections', [
      ['Make Me a Hanzi', 'https://github.com/skishore/makemeahanzi', 'skishore & contributors', ['LGPL-3.0-or-later', localNotice('LGPL-3.0.txt')], 'source.hanzi'],
      ['Unihan 18.0.0', 'https://www.unicode.org/reports/tr38/', '© 1991–2026 Unicode, Inc.', ['Unicode License v3', localNotice('Unicode-License-v3.txt')], 'source.unihan'],
    ]],
    ['source.tools', 'source.preparation', [
      [t('source.table'), 'https://zh.wikisource.org/w/index.php?oldid=2550568', t('source.agency'), [t('source.pd'), 'https://zh.wikisource.org/wiki/Template:PD-PRC-exempt'], 'source.rulings'],
      ['g2pW', 'https://huggingface.co/YC-Chen/g2pW', <a href="https://github.com/GitYCC/g2pW" target="_blank" rel="noreferrer">Chen et al. (2022)</a>, APACHE, 'source.model'],
      ['bert-base-chinese · Tokenizer', 'https://huggingface.co/google-bert/bert-base-chinese', 'Google', APACHE, 'source.tokenizer'],
    ]],
  ]
  if (__HAS_CLIPS__) groups.push(['source.audio', 'source.recordings', [
    ['Audio-CMN (2015)', 'https://github.com/hugolpz/audio-cmn', 'Chen Wang, Yue Tan, Nicolas Vion, Hugo Pierre Lopez', CC],
  ]])
  return (
    <Page title={t('nav.sources')}>
      <div className="sources">
        <p className="lead">{t('source.intro')}</p>
        {groups.map(([title, explanation, sources]) => (
          <section key={title}>
            <h2>{t(title)}</h2>
            <p>{t(explanation)}</p>
            {sources.map(([name, url, creator, [license, link], usage, original]) => (
              <article key={url}>
                <h3><a href={url} target="_blank" rel="noreferrer">{name} <Icon name="external" size={14} /></a></h3>
                {original && <p className="source-title" lang="en">{original}</p>}
                {usage && <p>{t(usage)}</p>}
                <p className="source-credit">{creator} · <a href={link} target="_blank" rel="noreferrer">{license}</a>
                  {usage === 'source.hanzi' && <> · <a href={localNotice('GPL-3.0.txt')} target="_blank" rel="noreferrer">{t('source.companion')}</a></>}
                </p>
              </article>
            ))}
          </section>
        ))}
        <h2>{t('source.notice')}</h2>
        <p>{t('source.limits', { link: <a href={localNotice('GPL-3.0.txt')} target="_blank" rel="noreferrer">GNU GPL v3</a> })}</p>
        <p>{t('about.notice', { link: <a href={localNotice('LICENSE')} target="_blank" rel="noreferrer">{t('about.licenseFile')}</a> })}</p>
        <p>{t('source.code', {
          notices: <a href={localNotice('NOTICES.txt')} target="_blank" rel="noreferrer">NOTICES.txt</a>,
          github: <a href="https://github.com/evanwlaw/huiyi" target="_blank" rel="noreferrer">GitHub</a>,
        })}</p>
      </div>
    </Page>
  )
}
