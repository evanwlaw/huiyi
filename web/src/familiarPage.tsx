// #/familiar, "Words you know by ear": the learner marks everyday words one
// group at a time. Nothing is required and no answer changes a grade or a date.
import { useContext, useLayoutEffect, useRef, useState } from 'react'
import { ignorePointerBriefly, useSettled } from './careful.ts'
import { useShownRecord } from './components.tsx'
import { FamiliarWordRow, useReports, type ChangeReport } from './familiarity.tsx'
import type { FamiliarityPack, ReportSense } from './familiarityPack.ts'
import { useText } from './i18n.tsx'
import { Icon } from './icons.tsx'
import { Keycap, keysByLayout } from './keycaps.tsx'
import { CharacterShortcuts, KeyboardContext, key, useShortcut, type Shortcut } from './keys.ts'
import { EXPOSURE_WINDOW_MS } from './model/exposure.ts'
import type { Journal } from './model/journal.ts'
import type { AppData } from './model/types.ts'
import { Page } from './pages.tsx'
import { rememberPreviews } from './previewExposure.ts'
import { href, navigate } from './route.ts'

const ANSWER_KEYS = ['1', '2', '3', '4'].map(key)

export function FamiliarPage({ data, pack, isLoading, group, journal, pendingIsNoted, busy, onChange }: {
  data: AppData
  pack?: FamiliarityPack
  isLoading: boolean
  group: number
  journal: Journal
  pendingIsNoted: boolean
  busy: boolean
  onChange: ChangeReport
}) {
  const { t } = useText()
  const back = { href: href({ page: 'home' }), label: 'Home' }
  if (!pack?.groups.length) {
    return (
      <Page title={t('familiar.title')} back={back}>
        <p className="note" role="status">{t(isLoading ? 'app.loading' : 'familiar.unlisted')}</p>
      </Page>
    )
  }
  const number = Math.min(group, pack.groups.length)
  const { character, senses } = pack.groups[number - 1]
  return (
    <Page title={t('familiar.title')} back={back}>
      <p>{t('familiar.intro')}</p>
      <p className="note">{t('familiar.wait', { minutes: EXPOSURE_WINDOW_MS / 60_000 })}</p>
      <Group key={character} data={data} pack={pack} character={character} senses={senses} number={number}
        journal={journal} pendingIsNoted={pendingIsNoted} busy={busy} onChange={onChange} />
    </Page>
  )
}

function Group({ data, pack, character, senses, number, journal, pendingIsNoted, busy, onChange }: {
  data: AppData
  pack: FamiliarityPack
  character: string
  senses: readonly ReportSense[]
  number: number
  journal: Journal
  pendingIsNoted: boolean
  busy: boolean
  onChange: ChangeReport
}) {
  const { t } = useText()
  const { scheme } = useContext(KeyboardContext)
  const hasNumberKeys = useContext(CharacterShortcuts)
  const reports = useReports({ journal, resolve: pack.resolve, pendingIsNoted, busy })
  const rows = senses.map(sense => ({ sense, ...reports.of(sense) }))
  const list = useRef<HTMLUListElement>(null)
  const [chosen, choose] = useState<number>()
  const unanswered = rows.findIndex(row => !row.answer)
  const current = chosen ?? Math.max(0, unanswered)
  const total = pack.groups.length

  // This group's pinyin and meanings are on screen, and no other group's.
  // Recorded again on leaving: the wait runs from the last look.
  const names = senses.map(sense => sense.target.word).join(' ')
  useShownRecord(names, () => rememberPreviews(data, names.split(' ').flatMap(name => data.words.get(name) ?? [])))
  const isSettled = useSettled()
  useLayoutEffect(() => {
    window.scrollTo(0, 0) // Chromium returns a promise here, which is not a cleanup.
  }, [])

  const answer = (index: number) => {
    const row = list.current?.children[current] as HTMLElement | undefined
    const button = row?.querySelectorAll<HTMLButtonElement>('button[data-answer]')[index]
    if (!button || button.getAttribute('aria-disabled') === 'true') return
    button.click()
    const after = rows.findIndex((each, at) => at > current && !each.answer)
    const next = after >= 0 ? after : rows.findIndex((each, at) => at !== current && !each.answer)
    const target = next >= 0 ? next : current
    choose(target)
    const element = list.current!.children[target] as HTMLElement
    element.focus({ preventScroll: true })
    element.scrollIntoView({ block: 'nearest' })
  }
  useShortcut(ANSWER_KEYS[0], () => answer(0))
  useShortcut(ANSWER_KEYS[1], () => answer(1))
  useShortcut(ANSWER_KEYS[2], () => answer(2))
  useShortcut(ANSWER_KEYS[3], () => answer(3))

  const go = (to: number) => navigate({ page: 'familiar', group: to })
  const side = (index: 1 | 3): Shortcut => ({
    keys: [
      ...(scheme !== 'wasd' ? [keysByLayout.arrows[index]] : []),
      ...(scheme !== 'arrows' ? [keysByLayout.wasd[index].toLowerCase()] : []),
    ],
    label: '',
  })
  // Movement, like a card's: it stays when single-key shortcuts are off.
  useShortcut(side(1), () => go(number - 1), number > 1, false, true)
  useShortcut(side(3), () => go(number + 1), number < total, false, true)
  const layout = scheme === 'wasd' ? 'wasd' : 'arrows'

  return (
    <section className="familiar-group" aria-labelledby="familiar-group-title">
      <p className="note" role="status">{t('familiar.progress', { number, total })}</p>
      <h2 className="support-label" id="familiar-group-title">
        {t('familiar.group', { character: <span lang="zh-CN">{character}</span> })}
      </h2>
      {reports.reader ? <p className="note">{t('app.otherTab')}</p> : !reports.available && <p className="note">{t('familiarity.unavailable')}</p>}
      {/* A second tap from the page before must not answer. Keyboard clicks have no count. */}
      <ul ref={list} className="familiar-list" onClickCapture={event => {
        if (isSettled || event.detail === 0) return
        event.preventDefault()
        event.stopPropagation()
      }}>
        {rows.map(({ sense, key: id, answer: said, canUndo, conflict, pending }, index) => (
          <FamiliarWordRow key={id} sense={sense} answer={said} canUndo={canUndo} conflict={conflict} pending={pending}
            disabled={reports.disabled} onChange={onChange} current={index === current} hasNumberKeys={hasNumberKeys} onFocus={() => choose(index)} />
        ))}
      </ul>
      <nav className="familiar-pages tool-row">
        {number > 1 && (
          <a className="button" href={href({ page: 'familiar', group: number - 1 })}>
            <Icon name="back" size={16} />{t('familiar.previous')}
          </a>
        )}
        {number < total ? (
          <a className="button" href={href({ page: 'familiar', group: number + 1 })}>
            {t('familiar.next')}<Icon name="forward" size={16} />
          </a>
        ) : (
          <a className="button" href={href({ page: 'known' })} onClick={event => { if (event.detail > 0) ignorePointerBriefly() }}>
            {t('familiar.done')}<Icon name="check" size={16} />
          </a>
        )}
      </nav>
      <p className="control-hint">
        {hasNumberKeys && <span><Keycap name="1" />–<Keycap name="4" />{t('familiar.keys')}</span>}
        <span><Keycap name={keysByLayout[layout][1]} /><Keycap name={keysByLayout[layout][3]} />{t('familiar.move')}</span>
      </p>
    </section>
  )
}
