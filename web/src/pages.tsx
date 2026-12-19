import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { rememberCharacter, rememberPreviews } from './previewExposure.ts'
import { Answer, Hanzi, Kbd } from './components.tsx'
import { Icon } from './icons.tsx'
import { ESCAPE, useShortcut } from './keys.ts'
import type { LearnerState } from './model/learner.ts'
import { wordLessons, wordsByReading, wordStatus } from './model/lookup.ts'
import { search, type Reason } from './model/search.ts'
import type { AppData } from './model/types.ts'
import { href, navigate } from './route.ts'

/** A page with a way home (Esc) and a title. */
export function Page({ title, children }: { title?: string; children: ReactNode }) {
  useShortcut(ESCAPE, () => navigate({ page: 'home' }))
  return (
    <main className="page">
      <div className="session-bar">
        <a className="icon-button" href={href({ page: 'home' })}>
          <Icon name="back" />
          <span>Home</span>
          <Kbd shortcut={ESCAPE} />
        </a>
      </div>
      {title && <h1 className="page-title">{title}</h1>}
      {children}
    </main>
  )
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

const REASONS: Record<Reason, string> = {
  exact: '',
  redirect: 'usual spelling',
  traditional: 'traditional form',
  contains: '',
  pinyin: '',
  meaning: '',
}

export function SearchPage({ data, redirects, query }: { data: AppData; redirects: ReadonlyMap<string, string>; query: string }) {
  const [text, setText] = useState(query)
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => input.current?.focus(), [])
  const results = useMemo(() => search(text, data, redirects), [text, data, redirects])
  useEffect(() => {
    if (results.length) rememberPreviews(results.map(({ word }) => word))
  }, [results])
  const character = Array.from(text.trim()).length === 1 && data.characters.has(text.trim()) ? text.trim() : null
  return (
    <Page title="Search">
      <form
        className="search"
        role="search"
        onSubmit={(event) => {
          event.preventDefault()
          if (results[0]) navigate({ page: 'word', word: results[0].word.simplified })
        }}
      >
        <Icon name="search" />
        <input
          ref={input}
          type="search"
          value={text}
          onChange={(event) => {
            setText(event.target.value)
            window.history.replaceState(null, '', href({ page: 'search', query: event.target.value }))
          }}
          placeholder="银行, yinhang or bank"
          aria-label="Search words by characters, pinyin or meaning"
        />
      </form>
      {character && (
        <p className="note">
          Character page: <CharacterLink character={character} />
        </p>
      )}
      {text.trim() && results.length === 0 && <p className="note">No lesson word matches. HUIYI covers the 5,000 most frequent words.</p>}
      <ul className="results">
        {results.map(({ word, reason }) => (
          <li key={word.simplified}>
            <WordLink word={word.simplified}>
              <span className="hanzi hanzi-small">{word.simplified}</span>
            </WordLink>{' '}
            <span className="pinyin">{word.display}</span> <span className="result-meaning">{word.meaning}</span>
            {REASONS[reason] && <span className="tag">{REASONS[reason]}</span>}
          </li>
        ))}
      </ul>
    </Page>
  )
}

const ROLE = { anchor: 'Taught in lesson', unlocked: 'Unlocked by lesson' } as const
const STATUS = { 'not yet': 'Not met yet', learning: 'Learning', mastered: 'Mastered' } as const

export function WordPage({ data, state, word: name }: { data: AppData; state: LearnerState; word: string }) {
  const word = data.words.get(name)
  const lessons = useMemo(() => wordLessons(data), [data])
  useEffect(() => {
    if (word) rememberPreviews([word], true)
  }, [word])
  if (!word) {
    return (
      <Page title={name}>
        <p className="note">
          {name} is not one of HUIYI's lesson words. <a href={href({ page: 'search', query: name })}>Search for it</a>
        </p>
      </Page>
    )
  }
  const place = lessons.get(word.simplified)
  return (
    <Page>
      <article className="card word-page" data-testid="word-page">
        <Hanzi word={word.simplified} />
        <Answer word={word} />
        <dl className="facts">
          <dt>In the course</dt>
          <dd>{place ? `${ROLE[place.role]} ${place.lesson}` : 'Shown as an example word'}</dd>
          <dt>Reading it</dt>
          <dd>{STATUS[wordStatus(state, word)]}</dd>
        </dl>
        <ul className="word-characters">
          {Array.from(word.simplified).map((character, index) => {
            const reading = data.characters
              .get(character)
              ?.readings.find((each) => each.pinyin === word.character_readings[index])
            return (
              <li key={index}>
                {data.characters.has(character) ? <CharacterLink character={character} /> : <span lang="zh-CN">{character}</span>}{' '}
                <span className="pinyin">{reading?.display ?? word.character_readings[index]}</span> {reading?.meaning}
              </li>
            )
          })}
        </ul>
      </article>
    </Page>
  )
}

const SOUND_MATCH = { same: 'same sound', tone: 'same syllable, other tone', rhyme: 'rhymes' } as const
const WORDS_PER_READING = 8

export function CharacterPage({ data, character }: { data: AppData; character: string }) {
  const record = data.characters.get(character)
  const words = useMemo(() => wordsByReading(character, data), [character, data])
  useEffect(() => {
    if (record) rememberCharacter(record)
  }, [record])
  if (!record) {
    return (
      <Page title={character}>
        <p className="note">HUIYI does not teach {character}.</p>
      </Page>
    )
  }
  const traditional = record.traditional.filter((form) => form !== character)
  return (
    <Page>
      <article className="card character-page" data-testid="character-page">
        <Hanzi word={character} />
        {traditional.length > 0 && (
          <p className="traditional-line">
            Traditional <span lang="zh-TW">{traditional.join(' ')}</span>
          </p>
        )}
        {record.readings.map((reading) => (
          <section key={reading.pinyin} className="reading">
            <h2>
              <span className="pinyin">{reading.display}</span>{' '}
              <span className="reading-lesson">{reading.lesson ? `lesson ${reading.lesson}` : 'not taught'}</span>
            </h2>
            <p>{reading.meaning}</p>
            {reading.sound && (
              <p className="note">
                Sound clue: <span lang="zh-CN">{reading.sound.component}</span> {reading.sound.component_display} (
                {SOUND_MATCH[reading.sound.match]})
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
            Looks like:{' '}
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

const SHORTCUTS: [string, string][] = [
  ['Space or Enter', 'Start, show the answer, continue'],
  ['1 2 3 4', 'Answer buttons, left to right'],
  ['N', 'Mark a word new to you'],
  ['/', 'Search (from the home page)'],
  ['Q–R, A–F, Z–V', 'Placement: tap the words on the screen, row by row'],
  ['Esc', 'Back to the home page'],
]

export function AboutPage() {
  return (
    <Page title="About HUIYI">
      <section className="prose">
        <p>
          HUIYI helps people who understand spoken Mandarin learn to read it. Each lesson introduces a character through a
          word you already say, then checks that you can read new words made from characters you know.
        </p>
        <h2>Your progress</h2>
        <p>
          Progress stays in this browser. Nothing is sent anywhere. Clearing the browser's site data deletes it, so use
          Download progress on the home page to keep a copy.
        </p>
        <h2>Keyboard</h2>
        <dl className="shortcuts">
          {SHORTCUTS.map(([keys, action]) => (
            <div key={keys}>
              <dt>
                <kbd className="kbd">{keys}</kbd>
              </dt>
              <dd>{action}</dd>
            </div>
          ))}
        </dl>
        <h2>Sources and licenses</h2>
        <ul>
          <li>Words, pinyin and meanings: CC-CEDICT, by MDBG, CC BY-SA 4.0.</li>
          <li>Word frequency: Shiberu Chinese word frequency lists 2026, CC BY-SA 4.0.</li>
          <li>Character readings: Unihan database, Unicode License v3.</li>
          <li>Character components, sound components and lookalikes: Make Me a Hanzi, LGPL-3.0-or-later.</li>
          <li>Word and character levels: HSK 3.0 lists by Pleco Inc., MIT.</li>
          <li>Disputed readings: 普通话异读词审音表 (1985), public domain.</li>
        </ul>
        <p>
          The full notices, including how HUIYI changed the data, are in the{' '}
          <a href={`${import.meta.env.BASE_URL}LICENSE`}>data license file</a>. HUIYI's code is free software under the GNU
          AGPL v3.
        </p>
      </section>
    </Page>
  )
}
