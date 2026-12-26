import { useEffect, useMemo, useRef, useState, createContext, useContext, type ReactNode } from 'react'
import { useReady } from './careful.ts'
import { rememberCharacter, rememberPreviews } from './previewExposure.ts'
import { ShortcutList } from './keyboard.tsx'
import { Answer, answerSyllables, Entries, Hanzi, RubyWord, SOUND_MATCH, WordHanzi } from './components.tsx'
import { useText } from './i18n.tsx'
import { Icon } from './icons.tsx'
import { ESCAPE, useShortcut } from './keys.ts'
import type { MessageKey } from './messages.ts'
import { wordKey, type LearnerState } from './model/learner.ts'
import { wordLessons, wordsByReading, wordStatus } from './model/lookup.ts'
import { search, type Reason } from './model/search.ts'
import { isSkipped } from './model/skips.ts'
import type { AppData, LessonWord } from './model/types.ts'
import { href, navigate } from './route.ts'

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
export const SearchQuery = createContext({ query: '', remember: (_query: string) => {} })

function useBackToSearch() {
  const { query } = useContext(SearchQuery)
  const { t } = useText()
  return { href: href({ page: 'search', query }), label: t('nav.search') }
}

function WordLink({ word, children }: { word: string; children?: ReactNode }) {
  return (
    <a href={href({ page: 'word', word })} lang="zh-CN">
      {children ?? word}
    </a>
  )
}

function CharacterLink({ character }: { character: string }) {
  return (
    <a href={href({ page: 'character', character })} lang="zh-CN" className="hanzi-link">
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
    const observer = new IntersectionObserver((rows) => {
      const visible = rows.filter((row) => row.isIntersecting).map((row) => data.words.get((row.target as HTMLElement).dataset.word!)!)
      if (visible.length) rememberPreviews(visible)
    }, { threshold: 0.5 })
    const settled = setTimeout(() => {
      for (const row of list.current?.children ?? []) observer.observe(row)
    }, SEARCH_SETTLE_MS)
    return () => {
      clearTimeout(settled)
      observer.disconnect()
    }
  }, [results, data])
  const character = Array.from(text.trim()).length === 1 && data.characters.has(text.trim()) ? text.trim() : null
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
                    <span className="pinyin" lang="zh-Latn-pinyin">{word.display}</span>
                    {why && <span className="tag">{t(why)}</span>}
                    <span className="result-meaning" lang="en">{word.meaning}</span>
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
    const known = [...data.words.values()].filter((word) => isSkipped(state, word))
    const names = new Set(known.map((word) => wordKey(word.simplified, word.pinyin)))
    const others = [...state.skipped.keys()].filter((key) => !names.has(key)).map((key): SkipTarget => {
      const [simplified, pinyin] = key.split('|')
      return { simplified, pinyin }
    })
    const all: (LessonWord | SkipTarget)[] = [...known, ...others]
    const counts = new Map<string, number>()
    for (const word of all) counts.set(word.simplified, (counts.get(word.simplified) ?? 0) + 1)
    return all.map(word => {
      const { simplified, pinyin } = word
      const display = data.words.get(simplified)?.entries.find(entry => entry.pinyin === pinyin)?.display ?? pinyin
      return { word, name: counts.get(simplified)! > 1 ? simplified + ' ' + display : simplified }
    })
  }, [data, state])
  const list = useRef<HTMLUListElement>(null)
  // The rows seen count as shown, as in Search, not a long list's rows below.
  useEffect(() => {
    const observer = new IntersectionObserver((rows) => {
      const visible = rows.filter((row) => row.isIntersecting).flatMap((row) => data.words.get((row.target as HTMLElement).dataset.word!) ?? [])
      if (visible.length) rememberPreviews(visible)
    }, { threshold: 0.5 })
    for (const row of list.current?.children ?? []) observer.observe(row)
    return () => observer.disconnect()
  }, [words, data])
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
    <Page title={t('skipped.title')}>
      <p className="note">{t(words.length > 0 ? 'skipped.explain' : 'skipped.none')}</p>
      <p role="status" data-testid="restored">{restored && t('skipped.restored', { word: <span lang="zh-CN">{restored.name}</span> })}</p>
      <ul className="skipped-words" data-testid="skipped-words" ref={list}>
        {words.map(({ word, name }, index) => (
          <li key={wordKey(word.simplified, word.pinyin)} data-word={'meaning' in word ? word.simplified : undefined}>
            {'meaning' in word ? (
              <>
                <a href={href({ page: 'word', word: word.simplified })}><RubyWord word={word.simplified} display={word.display} /></a>
                <span lang="en">{word.meaning}</span>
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

export function WordPage({ data, state, word: name, onSkip }: { data: AppData; state: LearnerState; word: string; onSkip: OnSkip | null }) {
  const { t, s } = useText()
  const back = useBackToSearch()
  const word = data.words.get(name)
  const lessons = useMemo(() => wordLessons(data), [data])
  const ready = useReady(word !== undefined && isSkipped(state, word))
  useEffect(() => {
    if (word) rememberPreviews([word], true)
  }, [word])
  if (!word) {
    return (
      <Page title={<span lang="zh-CN">{name}</span>} back={back}>
        <p className="note">
          {t('word.missing', { name: <span lang="zh-CN">{name}</span> })}{' '}
          <a href={href({ page: 'search', query: name })}>{t('word.searchFor')}</a>
        </p>
      </Page>
    )
  }
  const place = lessons.get(word.simplified)
  return (
    <Page back={back}>
      <article className="card word-page" data-testid="word-page">
        <h1 className="headword" lang="zh-CN" aria-label={word.simplified}>
          <WordHanzi word={word.simplified} syllables={answerSyllables(word)} />
        </h1>
        <Answer word={word} />
        <dl className="facts">
          <dt>{t('word.inCourse')}</dt>
          <dd>{place ? t(ROLE[place.role], { number: place.lesson }) : t('word.example')}</dd>
          <dt>{t('word.readingIt')}</dt>
          <dd>{t(isSkipped(state, word) ? 'status.skipped' : STATUS[wordStatus(state, word)])}</dd>
        </dl>
        {onSkip && (
          <div className="skip-action">
            <SkipButton key={word.simplified} word={word} skipped={isSkipped(state, word)} ready={ready} onSkip={onSkip} />
            {isSkipped(state, word) ? <a href={href({ page: 'skipped' })}>{t('skipped.title')}</a> : <span className="note" id="skip-means">{t('skip.means')}</span>}
          </div>
        )}
        <ul className="word-characters" aria-label={s('word.characters')}>
          {Array.from(word.simplified).map((character, index) => {
            const reading = data.characters
              .get(character)
              ?.readings.find((each) => each.pinyin === word.character_readings[index])
            return (
              <li key={index}>
                <RubyWord
                  word={character}
                  display={reading?.display ?? word.character_readings[index]}
                  cells={[data.characters.has(character) ? <CharacterLink character={character} /> : undefined]}
                />{' '}
                {reading?.meaning}
              </li>
            )
          })}
        </ul>
        <Entries word={word} open />
      </article>
    </Page>
  )
}

const WORDS_PER_READING = 8

export function CharacterPage({ data, character }: { data: AppData; character: string }) {
  const { t } = useText()
  const back = useBackToSearch()
  const record = data.characters.get(character)
  const words = useMemo(() => wordsByReading(character, data), [character, data])
  useEffect(() => {
    if (record) rememberCharacter(record)
  }, [record])
  if (!record) {
    return (
      <Page title={<span lang="zh-CN">{character}</span>} back={back}>
        <p className="note">{t('character.missing', { character: <span lang="zh-CN">{character}</span> })}</p>
      </Page>
    )
  }
  const traditional = record.traditional.filter((form) => form !== character)
  return (
    <Page back={back}>
      <article className="card character-page" data-testid="character-page">
        <h1 className="headword"><Hanzi word={character} /></h1>
        {traditional.length > 0 && (
          <p className="traditional-line">{t('answer.traditional', { forms: <span lang="zh-TW">{traditional.join(' ')}</span> })}</p>
        )}
        {record.readings.map((reading) => (
          <section key={reading.pinyin} className="reading">
            <h2>
              <span className="pinyin" lang="zh-Latn-pinyin">{reading.display}</span>{' '}
              <span className="reading-lesson">
                {reading.lesson ? t('character.lesson', { number: reading.lesson }) : t('character.notTaught')}
              </span>
            </h2>
            <p>{reading.meaning}</p>
            {reading.sound && (
              <p className="note">
                {t('clue.component', {
                  component: <span lang="zh-CN">{reading.sound.component}</span>,
                  pinyin: reading.sound.component_display,
                  match: t(SOUND_MATCH[reading.sound.match]),
                })}
              </p>
            )}
            <p className="reading-words">
              {(words.get(reading.pinyin) ?? []).slice(0, WORDS_PER_READING).map((word, index) => (
                <span key={word.simplified}>
                  {index > 0 && ' · '}
                  <WordLink word={word.simplified} />
                </span>
              ))}
            </p>
          </section>
        ))}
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
      </article>
    </Page>
  )
}

export function AboutPage() {
  const { t } = useText()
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
        <details className="entries">
          <summary><Icon name="keyboard" />{t('about.keyboardTitle')}</summary>
          <ShortcutList elsewhere />
        </details>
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
        <p>{t('source.limits')}</p>
        <p>{t('about.notice', { link: <a href={localNotice('LICENSE')} target="_blank" rel="noreferrer">{t('about.licenseFile')}</a> })}</p>

      </div>
    </Page>
  )
}
