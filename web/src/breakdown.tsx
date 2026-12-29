import { useLayoutEffect, useRef } from 'react'
import { useText } from './i18n.tsx'
import { Icon } from './icons.tsx'
import type { LearnerState } from './model/learner.ts'
import { wordsByReading } from './model/lookup.ts'
import { progressLists } from './model/session.ts'
import type { AppData } from './model/types.ts'
import { Page } from './pages.tsx'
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
              const label = (
                <>
                  <span className="hanzi result-word" lang="zh-CN">{name}</span>
                  <span className="result-text">
                    {lesson && t('character.lesson', { number: lesson.number })}
                    {word && !associated && <span className="pinyin" lang="zh-Latn-pinyin" data-preview-word={name}>{word.display || word.pinyin}</span>}
                    <span className="result-meaning" lang="en" data-meaning={word?.meaning ? name : undefined}>{word?.meaning}</span>
                  </span>
                </>
              )
              return (
                <li key={lesson?.number ?? name}>
                  {word
                    ? <a href={href({ page: 'word', word: name, from: route })}>{label}{arrow}</a>
                    : <p>{label} {t('skipped.notTaught')}</p>}
                </li>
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
