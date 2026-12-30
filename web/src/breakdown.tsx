import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { ignorePointerBriefly } from './careful.ts'
import { useText } from './i18n.tsx'
import { Icon } from './icons.tsx'
import type { FamiliarityPack } from './familiarityPack.ts'
import type { Familiarity } from './model/familiarity.ts'
import { EXPOSURE_WINDOW_MS } from './model/exposure.ts'
import { markedWords } from './model/familiarWords.ts'
import type { SenseTarget } from './model/dictionaryIdentity.ts'
import type { LearnerState } from './model/learner.ts'
import { wordsByReading } from './model/lookup.ts'
import { progressLists } from './model/session.ts'
import { readingKey, type AppData } from './model/types.ts'
import { Page } from './pages.tsx'
import { PlayButton } from './play.tsx'
import type { ReadStatus } from './model/canRead.ts'
import { wordKey } from './model/learner.ts'
import type { MessageKey } from './messages.ts'
import { observeAnswers } from './previewExposure.ts'
import { href, type ProgressRoute } from './route.ts'

const PAGE_SIZE = 40

function readingLabel(key: string, data: AppData) {
  const [character, pinyin] = key.split('|')
  const reading = data.characters.get(character)?.readings.find(item => item.pinyin === pinyin)
  return (
    <>
      <span className="hanzi result-word" lang="zh-CN">{character}</span>{' '}
      <span className="pinyin" data-reading={key} lang="zh-Latn-pinyin">{reading?.display || pinyin}</span>
    </>
  )
}

const STATUS: Record<ReadStatus, MessageKey> = {
  readable: 'canRead.readable',
  practice: 'canRead.practice',
  unlisted: 'canRead.unlisted',
  skipped: 'skipped.title',
}

/** A word in a list: its characters, what is said about it, and its entry if it has one. `after`: a control beside the link. */
function WordRow({ name, to, note, after, children }: { name: string; to?: string; note?: ReactNode; after?: ReactNode; children: ReactNode }) {
  const label = (
    <>
      <span className="hanzi result-word" lang="zh-CN">{name}</span>
      <span className="result-text">{children}</span>
    </>
  )
  return (
    <li className={after ? 'with-control' : undefined}>
      {to
        ? <a href={to}>{label}<span className="result-arrow"><Icon name="forward" size={16} /></span></a>
        : <p>{label} {note}</p>}
      {after}
    </li>
  )
}

/**
 * #/known: the words marked by ear as used, then as understood. Like the
 * progress lists, it records the rows on screen.
 */
export function KnownWords({ data, pack, isLoading, answer, summary }: {
  data: AppData
  summary: { status: ReadonlyMap<string, ReadStatus>; readable: number; total: number }
  pack?: FamiliarityPack
  isLoading: boolean
  answer: (target: SenseTarget) => Familiarity | undefined
}) {
  const { t } = useText()
  const marked = markedWords(pack?.senses ?? [], answer)
  const sections = (['use', 'understand'] as const).filter(value => marked[value].length)
  const shown = sections.flatMap(value => marked[value].map(row => `${value}|${row.word}|${row.pinyin}`)).join(' ')
  const list = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => observeAnswers(list.current, data), [shown, data])

  return (
    // A second tap must not use what the next page puts under it.
    <div onClick={event => { if (event.detail > 0 && (event.target as Element).closest('a')) ignorePointerBriefly() }}>
      <Page title={t('familiar.title')} back={{ href: '#/', label: 'Home' }}>
        {!pack?.senses.length ? (
          <p className="note" role="status">{t(isLoading ? 'app.loading' : 'familiar.unlisted')}</p>
        ) : (
          <>
            <p><a className="button known-change" href={href({ page: 'familiar' })}>{t('known.change')}</a></p>
            {summary.total > 0 && <p data-testid="can-read">{t('canRead.sentence', { got: summary.readable, total: summary.total })}</p>}
            {!!sections.length && <p className="note">{t('familiar.wait', { minutes: EXPOSURE_WINDOW_MS / 60_000 })}</p>}
            <div ref={list} data-testid="known-words">
              {!sections.length && <p className="note" role="status">{t('known.empty')}</p>}
              {sections.map(value => (
                <section key={value} data-testid={'known-' + value}>
                  <h2 className="support-label">{t(`familiarity.${value}`)}</h2>
                  <ul className="results breakdown">
                    {marked[value].map(({ word: name, pinyin, display, meaning }) => {
                      // The course word's own reading, or another one of the spelling (行 háng, "business").
                      const word = data.words.get(name)!
                      const isCourse = word.pinyin === pinyin
                      const reading = Array.from(name).length === 1 ? pinyin : undefined
                      const status = summary.status.get(wordKey(name, pinyin))
                      return (
                        <WordRow key={pinyin + name} name={name} to={href({ page: 'word', word: name, reading, from: { page: 'known' } })}
                          after={<PlayButton data={data} word={word} pinyin={pinyin} compact />}>
                          {isCourse ? (
                            <>
                              <span className="pinyin" lang="zh-Latn-pinyin" data-preview-word={name}>{display}</span>
                              <span className="result-meaning" lang="en" data-meaning={name}>{meaning}</span>
                            </>
                          ) : (
                            <>
                              <span className="pinyin" lang="zh-Latn-pinyin" data-reading={Array.from(name).length === 1 ? readingKey(name, pinyin) : undefined}>{display}</span>
                              <span className="result-meaning" lang="en">{meaning}</span>
                            </>
                          )}
                          {status && <span className="tag read-status" data-status={status}>{t(STATUS[status])}</span>}
                        </WordRow>
                      )
                    })}
                  </ul>
                </section>
              ))}
            </div>
          </>
        )}
      </Page>
    </div>
  )
}

export function Breakdown({ data, state, route }: { data: AppData; state: LearnerState; route: ProgressRoute }) {
  const { t } = useText()
  const { topic, reading } = route
  const members = progressLists(state, data)[topic]
  const [character, pinyin] = reading?.split('|') ?? []
  const associated = reading && members.some(key => key === reading)
    ? wordsByReading(character, data).get(pinyin) ?? []
    : undefined
  const parent = { ...route, reading: undefined }
  const title = t(`progress.${topic}`)
  const part = Math.min(route.part ?? 1, Math.max(1, Math.ceil(members.length / PAGE_SIZE)))
  const start = (part - 1) * PAGE_SIZE
  const rows = associated?.map(word => word.simplified) ?? members.slice(start, start + PAGE_SIZE)
  const list = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => observeAnswers(list.current?.closest('.page') ?? null, data), [route, state, data])

  return (
    <Page
      title={associated && reading ? readingLabel(reading, data) : <>{title} · {members.length}</>}
      back={associated ? { href: href(parent), label: title } : { href: '#/', label: 'Home' }}
    >
      {!associated && <p className="note">{t(`explain.${topic}`)}</p>}
      <div ref={list}>
        {!rows.length && <p className="note" role="status">{t(associated ? 'progress.noWords' : 'progress.empty')}</p>}
        {rows.length > 0 && (
          <ul className="results breakdown">
            {rows.map(item => {
              const arrow = <span className="result-arrow"><Icon name="forward" size={16} /></span>
              if (!associated && topic.startsWith('readings') && typeof item === 'string') {
                return (
                  <li key={item}>
                    <a href={href({ ...parent, reading: item })}>{readingLabel(item, data)}{arrow}</a>
                  </li>
                )
              }
              const lesson = typeof item === 'string' ? undefined : item
              const name = typeof item === 'string' ? item : item.word
              const current = data.words.get(name)
              const word = !lesson || lesson.pinyin === current?.pinyin ? current : undefined
              return (
                <WordRow key={lesson?.number ?? name} name={name} to={word && href({ page: 'word', word: name, from: route })} note={t('skipped.notTaught')}>
                  {lesson && t('character.lesson', { number: lesson.number })}
                  {word && !associated && <span className="pinyin" lang="zh-Latn-pinyin" data-preview-word={name}>{word.display || word.pinyin}</span>}
                  <span className="result-meaning" lang="en" data-meaning={word?.meaning ? name : undefined}>{word?.meaning}</span>
                </WordRow>
              )
            })}
          </ul>
        )}
        {!associated && members.length > PAGE_SIZE && (
          <div className="progress-pages">
            {part > 1 && <a href={href({ ...parent, part: part - 1 })}>{t('progress.previous')}</a>}
            <span>{start + 1}–{start + rows.length} / {members.length}</span>
            {start + rows.length < members.length && <a href={href({ ...parent, part: part + 1 })}>{t('progress.next')}</a>}
          </div>
        )}
      </div>
    </Page>
  )
}
