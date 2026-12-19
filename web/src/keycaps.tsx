import { useContext } from 'react'
import { useText } from './i18n.tsx'
import { Icon } from './icons.tsx'
import { KeyboardContext, type Layout } from './keys.ts'
import type { Controls } from './prefs.ts'

const directions = ['ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight'] as const
export const keysByLayout = { arrows: directions, wasd: ['W', 'A', 'S', 'D'] } as const
export const vocabularyKey = { arrows: 'N', wasd: 'Q' } as const

/** All key labels share the same footprint for single keys, including SVG arrows. */
export function Keycap({ name, decorative = false }: { name: string; decorative?: boolean }) {
  const arrow = directions.find(direction => direction === name)
  return (
    <kbd className="kbd" data-key={name} lang="en" aria-hidden={decorative || undefined}>
      {arrow ? (
        <>
          <Icon name="forward" size={17} />
          <span className="visually-hidden">{arrow.slice(5)} arrow</span>
        </>
      ) : name}
    </kbd>
  )
}

export function NavigationKeys({ layout, diagram = false, horizontal = false }: {
  layout: Layout
  diagram?: boolean
  horizontal?: boolean
}) {
  const keys = keysByLayout[layout]
  const indices = diagram ? [0, 1, 2, 3] : horizontal ? [1, 3] : [1, 3, 0, 2]
  return (
    <span className={diagram ? 'key-cluster' : 'key-row'}>
      {indices.map(i => <Keycap key={i} name={keys[i]} />)}
    </span>
  )
}

export function SchemePicker({ value, onChange }: { value: Controls; onChange: (scheme: Controls) => void }) {
  const { t, s } = useText()
  return (
    <div className="segmented scheme-picker" role="group" aria-label={s('settings.controls')}>
      {(['arrows', 'wasd', 'both'] as const).map(scheme => (
        <button key={scheme} type="button" aria-pressed={value === scheme} onClick={() => onChange(scheme)}>
          {t(`settings.${scheme}`)}
        </button>
      ))}
    </div>
  )
}

export function ControlHint({ selection, action }: {
  selection: 'horizontal' | 'grid' | 'none'
  action: 'keys.confirm' | 'keys.reveal' | 'keys.advance'
}) {
  const { t } = useText()
  const { layout } = useContext(KeyboardContext)
  return (
    <p className="control-hint">
      {selection !== 'none' && (
        <span><NavigationKeys layout={layout} horizontal={selection === 'horizontal'} />{t('keys.move')}</span>
      )}
      <span><Keycap name="Space" />{t(action)}</span>
    </p>
  )
}
