import { createElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { hanCount, hanSet, mergeGuards, NO_GUARD, plain, render, TextContext, useTextAvoiding, type TextSettings } from './i18n.tsx'
import { ALTERNATIVES, MESSAGES, type MessageKey } from './messages.ts'
import { DEFAULT_PREFERENCES, type Language } from './prefs.ts'
import { SettingsPage } from './settings.tsx'

const keys = Object.keys(MESSAGES) as MessageKey[]
const placeholders = (text: string) => [...new Set([...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]))].sort()
const markup = (node: ReactNode) => renderToStaticMarkup(createElement('div', null, node))
const SYLLABLE = /^[a-zü]*[āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ]?[a-zü]*$/

describe('interface messages', () => {
  it('fill the same values in English (singular and plural) and Chinese', () => {
    for (const key of keys) {
      const message = MESSAGES[key]
      const english = typeof message.en === 'function' ? [message.en({ count: 1 }), message.en({ count: 2 })] : [message.en]
      for (const text of english) expect(placeholders(text), key).toEqual(placeholders(message.zh))
    }
  })

  it('give one tone-marked syllable per Chinese character, and none for values', () => {
    for (const key of keys) {
      const syllables = MESSAGES[key].py.split(' ').filter(Boolean)
      expect(syllables.length, key).toBe(hanCount(MESSAGES[key].zh))
      for (const syllable of syllables) expect(syllable, key).toMatch(SYLLABLE)
    }
    // A value is not counted: '{character} 也出现在：' covers 也出现在 only.
    expect(hanCount('{character} 也出现在：')).toBe(4)
  })

  it('choose English plural forms from the numbers', () => {
    expect(plain('home.lessons', 'en', { lessons: 2 })).toBe('2 lessons available')
    expect(plain('home.lessons', 'en', { lessons: 1 })).toBe('1 lesson available')
    expect(plain('home.reviews', 'en', { reviews: 1 })).toBe('1 review due')
    expect(plain('home.reviews', 'en', { reviews: 0 })).toBe('0 reviews due')
    expect(plain('home.lessons', 'zh', { lessons: 1 })).toBe('1 节课可学')
    expect(plain('home.reviews', 'zh', { reviews: 0 })).toBe('0 张卡片待复习')
    expect(plain('home.newWords', 'en', { words: 6 })).toBe('6 new words to try')
    expect(plain('home.newWords', 'en', { words: 1 })).toBe('1 new word to try')
    expect(plain('home.newWords', 'zh', { words: 6 })).toBe('6 个新词可尝试')
  })
})

describe('pinyin annotation', () => {
  const settings = (language: Language, guard: Partial<TextSettings> = {}): TextSettings => ({ language, ...NO_GUARD, ...guard })

  it('puts each syllable over its own character, with the plain text for screen readers', () => {
    const html = markup(render('nav.settings', settings('zh-pinyin')))
    expect(html).toContain(
      '<span class="ruby-run" aria-hidden="true"><ruby>设<rt lang="zh-Latn-pinyin">shè</rt></ruby><ruby>置<rt lang="zh-Latn-pinyin">zhì</rt></ruby></span><span class="visually-hidden">设置</span>',
    )
  })

  it('never annotates a value filled in, such as the character a clue is about', () => {
    const html = markup(
      render('clue.sound', settings('zh-pinyin'), {
        character: createElement('span', { className: 'hanzi' }, '请'),
        component: createElement('span', { className: 'hanzi' }, '青'),
        match: '同音节，不同声调',
      }),
    )
    expect(html).toContain('<ruby>声<rt lang="zh-Latn-pinyin">shēng</rt></ruby>')
    expect(html).toContain('<span class="hanzi">请</span>')
    expect(html).not.toMatch(/<ruby>请/)
    expect(html).not.toMatch(/<ruby>青/)
    expect(html).not.toMatch(/<ruby>同/) // the match text came in as a value
  })

  it('reads polyphones in context: 行 in 导航 is háng, 重 in 重置 is chóng', () => {
    expect(markup(render('nav.label', settings('zh-pinyin')))).toContain('<ruby>航<rt lang="zh-Latn-pinyin">háng</rt></ruby>')
    expect(markup(render('tools.reset', settings('zh-pinyin')))).toContain('<ruby>重<rt lang="zh-Latn-pinyin">chóng</rt></ruby>')
  })

  it('is absent in plain Chinese and in English', () => {
    expect(markup(render('nav.settings', settings('zh')))).toBe('<div>设置</div>')
    expect(markup(render('nav.settings', settings('en')))).toBe('<div>Settings</div>')
  })
})

describe('the assessment guard', () => {
  const settings = (guard: Partial<TextSettings>): TextSettings => ({ language: 'zh-pinyin', ...NO_GUARD, ...guard })
  const rt = (html: string) => [...html.matchAll(/<ruby>(.)<rt[^>]*>([^<]*)<\/rt><\/ruby>/g)].map((match) => `${match[1]}${match[2]}`)

  it('withholds the pinyin of the characters under test and keeps the rest', () => {
    // Reading 银行: 导航 keeps 导 dǎo and 航 háng (another character), 行 is not in it.
    expect(rt(markup(render('nav.label', settings({ withhold: hanSet('银行') }))))).toEqual(['主zhǔ', '导dǎo', '航háng'])
    // Reading 的: 跳过已会的词 keeps its other five readings; 的 stays, bare.
    const html = markup(render('nav.placement', settings({ withhold: hanSet('的') })))
    expect(rt(html)).toEqual(['跳tiào', '过guò', '已yǐ', '会huì', '词cí'])
    expect(html).toContain('会<rt lang="zh-Latn-pinyin">huì</rt></ruby>的<ruby>')
    expect(html).toContain('<span class="visually-hidden">跳过已会的词</span>')
  })

  it('keeps the syllables aligned after a withheld character', () => {
    // 读得怎么样: withholding 得 must not shift 怎 onto de.
    expect(rt(markup(render('read.how', settings({ withhold: hanSet('得') }))))).toEqual(['读dú', '怎zěn', '么me', '样yàng'])
  })

  it('prefers guarded Chinese wording, with English as a last resort', () => {
    expect(rt(markup(render('nav.home', settings({ avoid: hanSet('首') }))))).toEqual(['主zhǔ', '页yè'])
    expect(markup(render('nav.home', settings({ avoid: hanSet('首页起') })))).toBe('<div>Home</div>')
    expect(rt(markup(render('nav.search', settings({ avoid: hanSet('首') }))))).toEqual(['搜sōu', '索suǒ'])
  })

  it('keeps the Settings sample and language buttons safe while a card is paused', () => {
    const page = createElement(SettingsPage, { preferences: DEFAULT_PREFERENCES, onPreferences: () => {}, onVoice: () => {} })
    const reading = settings({ withhold: hanSet('字学') })
    const html = markup(createElement(TextContext.Provider, { value: reading }, page))
    expect(html).toContain('书<rt>shū</rt>')
    expect(html).not.toMatch(/[字学]<rt/)
    for (const character of '字中文拼音的') {
      const choice = settings({ avoid: hanSet(character), withhold: hanSet(character) })
      const guarded = markup(createElement(TextContext.Provider, { value: choice }, page))
      expect(guarded).not.toContain(character)
      expect(guarded).not.toContain('Pinyin placement')
    }
  })

  it('has no effect in English', () => {
    expect(markup(render('nav.home', { language: 'en', withhold: hanSet('首'), avoid: hanSet('首') }))).toBe('<div>Home</div>')
  })
})

describe('a choice card’s own wording', () => {
  function Label({ answer }: { answer: string }) {
    const { t, s } = useTextAvoiding(answer)
    return createElement('p', { 'aria-label': s('choice.options') }, t('choice.ask'))
  }
  const shown = (language: Language, answer: string) =>
    renderToStaticMarkup(createElement(TextContext.Provider, { value: { language, ...NO_GUARD } }, createElement(Label, { answer })))

  it('keeps instructions and accessible names in Chinese without leaking a choice', () => {
    for (const answer of hanSet('个的我候选字根据拼音和词义空格里填什么')) {
      for (const language of ['zh', 'zh-pinyin'] as const) {
        const prompt = shown(language, answer)
        expect(prompt).not.toContain(answer)
        expect(prompt).toMatch(/aria-label="(候选字|备选项|答案)"/)
        expect(prompt).toMatch(/(根据拼音|选出正确答案)/)
      }
    }
  })

  it('each alternative preserves values and covers every single-character collision', () => {
    for (const key of Object.keys(ALTERNATIVES) as MessageKey[]) {
      const original = MESSAGES[key].zh
      for (const candidate of ALTERNATIVES[key]!) {
        expect(placeholders(candidate.zh), key).toEqual(placeholders(original))
        expect(hanCount(candidate.zh), key).toBe(candidate.py.split(' ').filter(Boolean).length)
      }
      for (const answer of hanSet(original)) {
        expect(ALTERNATIVES[key]!.some(({ zh }) => !zh.includes(answer)), key + answer).toBe(true)
      }
    }
  })
})

describe('mergeGuards', () => {
  it('keeps a session card\'s guard while another page sets its own', () => {
    const card = { withhold: new Set(['的']), avoid: new Set(['的']) }
    const placement = { withhold: new Set(['银', '行']), avoid: new Set<string>() }
    const merged = mergeGuards(placement, card)
    expect([...merged.withhold].sort()).toEqual(['的', '行', '银'].sort())
    expect([...merged.avoid]).toEqual(['的'])
    const html = markup(render('nav.placement', { language: 'zh-pinyin', ...merged }))
    expect(html).toContain('跳过熟词')
    expect(html).not.toContain('的')
    expect(html).toContain('shú')
  })

  it('is the other guard when either is empty', () => {
    const card = { withhold: new Set(['他']), avoid: new Set<string>() }
    expect(mergeGuards(NO_GUARD, card)).toBe(card)
    expect(mergeGuards(card, NO_GUARD)).toBe(card)
  })
})
