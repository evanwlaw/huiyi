// Only mounted after a lesson is revealed. An example always keeps the
// pronunciation used in this lesson, even if CC-CEDICT lists others first.
import { useId, useLayoutEffect, useRef, useState } from 'react'
import { rememberDefinitions, RubyWord } from './components.tsx'
import { useText } from './i18n.tsx'
import { Icon } from './icons.tsx'
import { composing } from './keys.ts'
import { linkedReading } from './model/lookup.ts'
import type { AppData, Lesson, LessonWord } from './model/types.ts'
import { rememberExamples } from './previewExposure.ts'
import { href } from './route.ts'

export function exampleDefinitions(word: LessonWord): string[] {
  const matches = word.entries.filter((entry) => entry.pinyin === word.pinyin)
  const definitions = [...new Set(matches.flatMap((entry) => entry.definitions))]
  return definitions.length ? definitions : [word.meaning]
}

type Preview = { id: string; left: number; below: boolean }

export function Examples({ lesson, data }: { lesson: Lesson; data: AppData }) {
  const { t } = useText()
  const [selected, select] = useState<LessonWord | null>(null)
  const groups = lesson.say_it_in.filter((group) => group.words.length)
  useLayoutEffect(() => {
    const words = lesson.say_it_in.flatMap((group) => group.words.map((name) => data.words.get(name)))
    rememberExamples(data, words.filter((word) => word !== undefined))
  }, [lesson, data])
  const [preview, setPreview] = useState<Preview | null>(null)
  useLayoutEffect(() => {
    if (!preview) return
    const dismiss = () => setPreview(null)
    const onKey = (event: KeyboardEvent) => {
      if (composing(event)) return
      if (event.key === 'Escape') event.preventDefault()
      dismiss()
    }
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('resize', dismiss)
    window.addEventListener('pointerdown', dismiss)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('resize', dismiss)
      window.removeEventListener('pointerdown', dismiss)
    }
  }, [preview])
  if (!groups.length) return null
  return (
    <section className="say-it-in">
      <h2 className="support-label">{t('lesson.sayItIn')}</h2>
      {groups.map((group) => (
        <div className="example-row" key={group.character}>
          {group.words.map((name) => {
            const word = data.words.get(name)
            if (!word) return <RubyWord key={name} word={name} highlight={[group.character]} />
            return (
              <Example key={name} word={word} character={group.character}
                preview={preview} setPreview={setPreview} onOpen={() => select(word)} />
            )
          })}
        </div>
      ))}
      {selected && (
        <MiniEntry word={selected} data={data} onDismiss={() => select(null)} />
      )}
    </section>
  )
}

function Example({ word, character, preview, setPreview, onOpen }: {
  word: LessonWord
  character: string
  preview: Preview | null
  setPreview: (next: Preview | null) => void
  onOpen: () => void
}) {
  const { t } = useText()
  const id = useId()
  const button = useRef<HTMLButtonElement>(null)
  const active = preview?.id === id
  const hide = () => { if (active) setPreview(null) }
  const show = () => {
    const element = button.current
    if (!element || document.querySelector('dialog[open], [data-blocks-shortcuts]')) return
    const rect = element.getBoundingClientRect()
    const width = Math.min(280, window.innerWidth - 32)
    const left = Math.max(16, Math.min(rect.left, window.innerWidth - width - 16))
    setPreview({ id, left: left - rect.left, below: rect.top < 190 })
  }
  return (
    <span className="example-anchor"
      onPointerEnter={(event) => { if (event.pointerType === 'mouse') show() }}
      onPointerLeave={hide}
    >
      <button type="button" ref={button} className="example" aria-haspopup="dialog"
        aria-label={word.simplified} lang="zh-CN" aria-describedby={active ? id : undefined}
        onFocus={(event) => { if (!event.relatedTarget?.closest('dialog')) show() }}
        onBlur={hide}
        onClick={(event) => {
          event.currentTarget.focus({ preventScroll: true })
          setPreview(null)
          onOpen()
        }}
      >
        <RubyWord word={word.simplified} display={word.display} highlight={[character]} />
      </button>
      {active && (
        <span className="definition-tip" id={id} role="tooltip" style={{ left: preview.left }} data-below={preview.below}>
          <RubyWord word={word.simplified} display={word.display} />
          <span lang="en">{word.meaning}</span>
          <small>{t('example.open')}</small>
        </span>
      )}
    </span>
  )
}

function MiniEntry({ word, data, onDismiss }: { word: LessonWord; data: AppData; onDismiss: () => void }) {
  const { t, s } = useText()
  const dialog = useRef<HTMLDialogElement>(null)
  const characters = Array.from(word.simplified)
  useLayoutEffect(() => {
    const element = dialog.current!
    rememberExamples(data, [word])
    // The definitions can give other words' pinyin (机会: 个[ge4]).
    const record = () => rememberDefinitions(data, { simplified: word.simplified, entries: [{ definitions: exampleDefinitions(word) }] })
    record()
    element.showModal()
    return () => {
      record()
      element.close()
    }
  }, [data, word])
  return (
    <dialog className="mini-entry" aria-labelledby="mini-title" ref={dialog}
      onCancel={(event) => { event.preventDefault(); onDismiss() }}
      onClick={(event) => { if (event.target === event.currentTarget) onDismiss() }}
    >
      <div className="mini-body">
        <header>
          <h2 id="mini-title">{t('entries.title')}</h2>
          <button type="button" className="icon-button" aria-label={s('keys.dismiss')} onClick={onDismiss}>
            <Icon name="cross" size={18} />
          </button>
        </header>
        <div className="mini-word"><RubyWord word={word.simplified} display={word.display} /></div>
        <h3 className="support-label">{t('example.definitions')}</h3>
        <ol className="definitions" lang="en">
          {exampleDefinitions(word).map((definition) => <li key={definition}>{definition}</li>)}
        </ol>
        {characters.some((character) => data.characters.has(character)) && (
          <>
            <h3 className="support-label">{t('word.characters')}</h3>
            <div className="mini-characters">
              {characters.map((character, index) => {
                const linked = linkedReading(word, index, data)
                const reading = data.characters.get(character)?.readings.find(item => item.pinyin === linked)
                return <RubyWord key={index} word={character} display={reading?.display ?? word.display.split(' ')[index]} />
              })}
            </div>
          </>
        )}
        <a className="full-entry" href={href({ page: 'word', word: word.simplified })} onClick={onDismiss}>
          {t('example.full')}<Icon name="forward" size={18} />
        </a>
      </div>
    </dialog>
  )
}
