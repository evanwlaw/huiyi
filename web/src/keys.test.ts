import { describe, expect, it } from 'vitest'
import { composing, ENTER, HELP, key, matches, PRIMARY } from './keys.ts'

const press = (key: string, extra: Partial<KeyboardEvent> = {}) =>
  ({ key, altKey: false, ctrlKey: false, metaKey: false, isComposing: false, keyCode: 0, target: null, ...extra }) as KeyboardEvent

describe('shortcuts', () => {
  it('match their keys, letters in either case, and not with a modifier', () => {
    expect(matches(press(' '), PRIMARY)).toBe(true)
    expect(matches(press('Enter'), PRIMARY)).toBe(false)
    expect(matches(press('Enter'), ENTER)).toBe(true)
    expect(matches(press('N'), key('n'))).toBe(true)
    expect(matches(press('n', { metaKey: true }), key('n'))).toBe(false)
    expect(matches(press('1', { ctrlKey: true }), key('1'))).toBe(false)
  })

  it('accept H with either case and leave the old shortcut and modified keys alone', () => {
    expect(matches(press('h'), HELP)).toBe(true)
    expect(matches(press('H', { shiftKey: true }), HELP)).toBe(true)
    expect(matches(press('H', { altKey: true }), HELP)).toBe(false)
    expect(matches(press('?', { shiftKey: true }), HELP)).toBe(false)
    expect(matches(press('/'), HELP)).toBe(false)
  })

  it('leave keys to a Chinese input method while it composes', () => {
    expect(composing(press('1', { isComposing: true }))).toBe(true)
    expect(composing(press('Process', { keyCode: 229 }))).toBe(true)
    expect(composing(press('1'))).toBe(false)
  })

})
