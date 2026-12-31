import { expect, test, type Browser, type Page } from '@playwright/test'
import { HAS_CLIPS, pressAndSettle, lessonWords } from './heard.ts'
import { loadData } from '../scripts/data.ts'
import { replay, type LearnerEvent } from '../src/model/learner.ts'
import { unlockedWords } from '../src/model/session.ts'
import { readingKey } from '../src/model/types.ts'
import { cueKeys, savedEvents } from './saved.ts'

// The Phase 7 shell (docs/design/DESIGN.md): appearance, interface language,
// pinyin, the shared navigation and the responsive layouts, on the real build.

const START = new Date('2026-12-18T09:00:00').getTime()

async function open(
  browser: Browser,
  options: { width: number; height?: number; colorScheme?: 'light' | 'dark'; storage?: Record<string, string>; hash?: string; locale?: string },
) {
  const context = await browser.newContext({
    viewport: { width: options.width, height: options.height ?? 900 },
    colorScheme: options.colorScheme ?? 'light',
    locale: options.locale ?? 'en-US',
  })
  const page = await context.newPage()
  await page.clock.setFixedTime(new Date(START))
  if (options.storage) await page.addInitScript((stored) => Object.entries(stored).forEach(([key, value]) => localStorage.setItem(key, value)), options.storage)
  await page.goto(`/${options.hash ?? ''}`)
  await page.locator('.workspace').waitFor()
  return page
}

const background = (page: Page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor)
const LIGHT = 'rgb(250, 247, 241)' // #FAF7F1 Porcelain
const DARK = 'rgb(16, 44, 66)' // #102C42 Cinematic Ultramarine

test('appearance follows the system until the learner picks one, and the choice survives a reload', async ({ browser }) => {
  const page = await open(browser, { width: 390, colorScheme: 'dark' })
  expect(await background(page)).toBe(DARK)
  await page.getByRole('button', { name: 'Menu' }).click()
  const trigger = page.getByRole('button', { name: 'Appearance: System' })
  await expect(trigger).toHaveAttribute('aria-expanded', 'false')
  await trigger.click()
  await expect(trigger).toHaveAttribute('aria-expanded', 'true')
  await page.getByRole('group', { name: 'Appearance' }).getByRole('button', { name: 'Light' }).click()
  // The choice closes the popover and returns focus to its button.
  await expect(page.getByRole('button', { name: 'Appearance: Light' })).toBeFocused()
  expect(await background(page)).toBe(LIGHT)
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe('light')
  await page.reload()
  expect(await background(page)).toBe(LIGHT)
  // Applied before the app runs: no dark-to-light flash.
  const early = await page.evaluate(() => document.documentElement.dataset.theme)
  expect(early).toBe('light')
  await page.context().close()
})

test('the stored theme is on the page before the first paint', async ({ browser }) => {
  const context = await browser.newContext({ colorScheme: 'light' })
  const page = await context.newPage()
  await page.addInitScript(() => {
    localStorage.setItem('huiyi.appearance', 'dark')
    document.addEventListener('DOMContentLoaded', () => {
      ;(window as unknown as { themeAtLoad: string | undefined }).themeAtLoad = document.documentElement.dataset.theme
    })
  })
  await page.goto('/')
  expect(await page.evaluate(() => (window as unknown as { themeAtLoad: string | undefined }).themeAtLoad)).toBe('dark')
  await context.close()
})

/** Characters on the page that carry pinyin, in document order. */
const annotated = (page: Page) =>
  page.locator('ruby').evaluateAll((rubies) =>
    rubies.filter((ruby) => ruby.querySelector('rt')?.textContent).map((ruby) => ruby.firstChild?.textContent ?? ''),
  )

test('a first visit is in English whatever the browser language, and a choice is kept', async ({ browser }) => {
  const page = await open(browser, { width: 1280, locale: 'zh-CN' })
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  await expect(page.getByRole('heading', { level: 1, name: 'Chinese, revisited.' })).toBeVisible()
  // One order everywhere: EN / 中文 / 拼音.
  await expect(page.getByRole('group', { name: 'Language' }).getByRole('button')).toHaveText(['EN', '中文', '拼音'])
  await page.getByRole('button', { name: 'Simplified Chinese' }).click()
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
  await page.locator('nav').getByRole('link', { name: '设置' }).click()
  await expect(page.getByRole('group', { name: '语言' }).getByRole('button')).toHaveText(['English', '中文', '中文 + 拼音'])
  await page.context().close()
})

test('pinyin stays on in sessions and placement, except on the characters a question tests', async ({ browser }) => {
  const page = await open(browser, { width: 1280 })
  await page.getByRole('button', { name: 'Simplified Chinese' }).click()
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
  await expect(page.locator('ruby')).toHaveCount(0)

  await page.getByRole('button', { name: '中文加拼音' }).click()
  const nav = page.getByRole('navigation', { name: '主导航' })
  await expect(nav.getByRole('link', { name: '设置' }).locator('rt')).toHaveText(['shè', 'zhì'])
  await expect(page.locator('.masthead .brand-subtitle rt')).toHaveText(['huí', 'yì', 'huì', 'yì'])
  const placementLink = nav.getByRole('link', { name: '跳过已会的词' })
  await expect(placementLink.locator('rt')).toHaveText(['tiào', 'guò', 'yǐ', 'huì', 'de', 'cí'])

  // Lesson 1 asks the learner to read 的. The session header and the card's
  // own instructions keep their pinyin; 的 loses it everywhere, and the
  // word's own pinyin slot stays empty.
  await pressAndSettle(page.locator('.welcome .cta'))
  const lesson = page.getByTestId('lesson-card')
  await expect(lesson.locator('.hanzi-large')).toHaveAttribute('data-word', '的')
  await expect(lesson.locator('.word-ruby rt')).toHaveText([''])
  await expect(page.getByRole('button', { name: /^结束练习/ }).locator('rt')).toHaveText(['jié', 'shù', 'liàn', 'xí'])
  await expect(lesson.locator('.prompt rt').first()).toHaveText('nǐ')
  expect(await annotated(page)).not.toContain('的')
  // The answer side gives the pinyin back: over the word, and in interface
  // text such as 不知道它的意思 under "New word to me".
  await page.getByRole('button', { name: '显示答案' }).click()
  await expect(lesson.locator('.word-ruby rt')).toHaveText(['de'])
  await expect(lesson.locator('.toggle small rt')).toContainText(['de'])
  // Lesson 2 asks for 了 (le); 读对了 on the buttons is not shown until the answer.
  await page.getByRole('button', { name: '读对了' }).click()
  await expect(lesson.locator('.hanzi-large')).toHaveAttribute('data-word', '了')
  expect(await annotated(page)).not.toContain('了')
  await page.getByRole('button', { name: '显示答案' }).click()
  expect(await annotated(page)).toContain('了')
  await page.keyboard.press('Escape')
  await expect(page.locator('.welcome')).toBeVisible()

  // Placement: no pinyin on any character of the words on screen.
  await page.goto('/#/placement')
  await expect(page.getByTestId('placement').locator('rt').first()).toBeVisible()
  await page.keyboard.press('Space')
  const words = page.locator('.word-toggle span[lang]')
  await expect(words.first()).toBeVisible()
  const onScreen = new Set((await words.allInnerTexts()).join(''))
  expect(onScreen.size).toBeGreaterThan(0)
  const shown = await annotated(page)
  expect(shown.length).toBeGreaterThan(0)
  expect(shown.filter((character) => onScreen.has(character))).toEqual([])

  await page.locator('nav').getByRole('link', { name: '设置' }).click()
  await page.getByRole('button', { name: 'English' }).click()
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  await expect(page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Settings' })).toBeVisible()
  await page.context().close()
})

test('Settings holds the full preferences, hides the quick row, and keeps the pinyin placement', async ({ browser }) => {
  const page = await open(browser, { width: 900, hash: '#/settings' })
  await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Quick preferences' })).toHaveCount(0)
  // Placement applies to card answers in every language, so it is offered in English too; Above is the default.
  await expect(page.getByRole('heading', { name: 'Pinyin placement' })).toBeVisible()
  await expect(page.getByRole('group', { name: 'Pinyin placement' }).getByRole('button')).toHaveText([/Above$/, /Below$/])
  await expect(page.getByRole('button', { name: 'Above' })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('html')).toHaveAttribute('data-pinyin-position', 'over')
  await page.getByRole('button', { name: '中文 + 拼音' }).click()
  // Names stay plain Chinese in pinyin mode: the annotation is hidden from screen readers.
  await page.getByRole('button', { name: '下方' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-pinyin', 'under')
  await page.getByRole('button', { name: '中文', exact: true }).click()
  await expect(page.locator('html')).not.toHaveAttribute('data-pinyin', /./)
  await expect(page.locator('html')).toHaveAttribute('data-pinyin-position', 'under') // still applies to answers
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-pinyin-position', 'under') // before the app runs, too
  await page.getByRole('button', { name: '中文 + 拼音' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-pinyin', 'under') // remembered
  await page.getByRole('button', { name: '深色' }).click()
  expect(await background(page)).toBe(DARK)
  await page.locator('nav').getByRole('link', { name: 'Home', exact: true }).click()
  await expect(page.getByRole('region', { name: /快捷设置/ })).toBeVisible()
  await page.context().close()
})

test('the phone menu opens, closes with Escape or a tap outside, and keeps the page', async ({ browser }) => {
  const page = await open(browser, { width: 390 })
  const button = page.getByRole('button', { name: 'Menu' })
  const nav = page.getByRole('navigation', { name: 'Main navigation' })
  await expect(nav).toBeHidden()
  await button.click()
  await expect(button).toHaveAttribute('aria-expanded', 'true')
  await expect(nav.getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page')
  await page.keyboard.press('Escape')
  await expect(nav).toBeHidden()
  await expect(button).toBeFocused()
  await button.click()
  // The menu pushes the page down. Wait for it to reopen and target a
  // noninteractive part of Home instead of clicking a viewport coordinate.
  await expect(nav).toBeVisible()
  await page.locator('.welcome-art').click()
  await expect(nav).toBeHidden()
  await expect(page.locator('.welcome')).toBeVisible()
  await button.click()
  await nav.getByRole('link', { name: 'About' }).click()
  await expect(page.getByRole('heading', { name: 'About HUIYI' })).toBeVisible()
  await expect(nav).toBeHidden()
  await page.goBack()
  await expect(page.locator('.welcome')).toBeVisible()
  await page.context().close()
})

test('keyboard: Enter on a focused control presses that control, not the page’s main action', async ({ browser }) => {
  const page = await open(browser, { width: 1280 })
  const trigger = page.getByRole('button', { name: /^Appearance:/ })
  await trigger.focus()
  await page.keyboard.press('Enter')
  await expect(trigger).toHaveAttribute('aria-expanded', 'true')
  await expect(page.getByTestId('lesson-card')).toHaveCount(0) // no session started
  await page.keyboard.press('Escape')
  await expect(trigger).toHaveAttribute('aria-expanded', 'false')
  await expect(page.locator('.welcome')).toBeVisible()
  // With nothing focused, Space still starts.
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  await page.keyboard.press(' ')
  await expect(page.getByTestId('lesson-card')).toBeVisible()
  await page.context().close()
})

const WIDTHS = [320, 375, 390, 430, 519, 520, 767, 768, 899, 900, 1024, 1179, 1180, 1280, 1440, 1920]

test('every width from 320 to 1920 px lays out without sideways scrolling, in both themes', async ({ browser }) => {
  for (const colorScheme of ['light', 'dark'] as const) {
    for (const width of WIDTHS) {
      const page = await open(browser, { width, colorScheme })
      const layout = await page.evaluate(() => {
        const visible = (selector: string) => {
          const element = document.querySelector(selector)
          return !!element && getComputedStyle(element).display !== 'none' && (element as HTMLElement).offsetWidth > 0
        }
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          menuButton: visible('.menu-button'),
          rail: visible('#site-navigation'),
          art: visible('.philosophy-art'),
          stacked: document.querySelector('.philosophy-art')!.getBoundingClientRect().top >=
            document.querySelector('.statement')!.getBoundingClientRect().bottom - 1,
          philosophyBeside:
            (document.querySelector('.philosophy') as HTMLElement).getBoundingClientRect().left >=
            (document.querySelector('.workspace') as HTMLElement).getBoundingClientRect().right - 1,
        }
      })
      const label = `${width}px ${colorScheme}`
      expect(layout.overflow, label).toBeLessThanOrEqual(0)
      expect(layout.menuButton, label).toBe(width < 768)
      expect(layout.rail, label).toBe(width >= 768)
      expect(layout.art, label).toBe(true)
      expect(layout.stacked, label).toBe(width < 520 || width >= 1180)
      expect(layout.philosophyBeside, label).toBe(width >= 1180)
      await page.context().close()
    }
  }
})

test('both brand links underline HUI only and the bilingual statement shares one accent', async ({ browser }) => {
  const page = await open(browser, { width: 1280 })
  const marks = page.locator('.brand')
  await expect(marks).toHaveCount(2)
  for (const mark of await marks.all()) {
    await expect(mark).toHaveAttribute('href', '#/')
    await expect(mark).toHaveAccessibleName('HUIYI — Home')
    await mark.hover()
    await expect(mark).toHaveCSS('text-decoration-line', 'none')
    const hui = mark.locator('.wordmark-hui')
    const stroke = await hui.evaluate(el => parseFloat(getComputedStyle(el, '::after').width))
    expect(stroke).toBeCloseTo((await hui.boundingBox())!.width, 0)
    expect(stroke).toBeLessThan((await mark.locator('.wordmark').boundingBox())!.width * .75)
  }
  const statement = page.locator('.statement')
  await expect(statement.locator('.emphasis')).toHaveText(['更在于会意。', 'but understanding.'])
  const colors = await statement.locator('p:not(.eyebrow), .emphasis').evaluateAll(nodes =>
    nodes.map(el => getComputedStyle(el).color))
  expect(colors.slice(2)).toEqual(colors.slice(0, 2))
  expect(colors[0]).not.toBe(colors[1])
  await page.context().close()
})

test('the same shell surrounds every route and keeps the panel clear of the footer', async ({ browser }) => {
  const page = await open(browser, { width: 1440 })
  for (const width of [390, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    const layout = () => page.evaluate(() => {
      const rect = (selector: string) => document.querySelector(selector)!.getBoundingClientRect()
      const panel = rect('.philosophy')
      const footer = rect('footer')
      const content = rect('main')
      const brand = rect('.masthead .brand')
      return {
        header: [brand.x, brand.y, brand.width, brand.height],
        panel: [panel.x, panel.width, panel.height],
        beside: panel.left >= content.right - 1,
        clear: (panel.left >= content.right - 1 || panel.top >= content.bottom - 1)
          && footer.top >= Math.max(panel.bottom, content.bottom) - 1,
        footerAtEnd: Math.abs(footer.bottom + scrollY - document.documentElement.scrollHeight) <= 1,
      }
    })
    await page.goto('/')
    await page.locator('.cta').waitFor()
    const expected = await layout()
    expect(expected.beside).toBe(width >= 1180)
    expect(expected.clear && expected.footerAtEnd).toBe(true)
    const routes = {
      practice: '.session-header', about: '.prose', sources: '.sources', settings: '#settings-title',
      search: '.search', 'word/真的': '.word-page', 'character/的': '.character-page',
      placement: '[data-testid="placement"]', '': '.welcome',
    }
    for (const [path, selector] of Object.entries(routes)) {
      if (path === 'practice') await pressAndSettle(page.locator('.cta'))
      else await page.goto('/#/' + path)
      await expect(page.locator(selector).first()).toBeVisible()
      const footer = page.locator('footer')
      await expect(footer).toHaveCount(1)
      await expect(footer.locator('a')).toHaveText([/HUIYI.*From remembering to understanding/, 'About', 'Sources', 'Settings', 'Privacy'])
      expect(await layout(), width + ' ' + path).toEqual(expected)
    }
  }
  await page.context().close()
})

test('the panel sticks on a tall desktop and scrolls with the page on a short one', async ({ browser }) => {
  const page = await open(browser, { width: 1440, height: 900, hash: '#/sources' })
  const panel = page.locator('.philosophy')
  await expect(panel).toHaveCSS('position', 'sticky')
  await page.evaluate(() => window.scrollTo(0, 250))
  expect((await panel.boundingBox())!.y).toBeCloseTo(30, 0)
  // At this height a panel pinned to the viewport would overlap the footer.
  await page.setViewportSize({ width: 1440, height: 672 })
  await expect(panel).toHaveCSS('position', 'sticky')
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
  const bottom = await panel.boundingBox()
  expect(bottom!.y + bottom!.height).toBeLessThan((await page.locator('footer').boundingBox())!.y)
  await page.setViewportSize({ width: 1440, height: 540 })
  await expect(panel).toHaveCSS('position', 'static')
  await expect(panel.locator('.philosophy-art')).toBeVisible()
  await page.evaluate(() => window.scrollTo(0, 250))
  expect((await panel.boundingBox())!.y).toBeLessThan(0)
  await page.context().close()
})

test('wide practice retains card width, guards the panel and resumes the revealed answer', async ({ browser }) => {
  const page = await open(browser, { width: 1440, storage: { 'huiyi.language': 'zh-pinyin' } })
  await pressAndSettle(page.locator('.welcome .cta'))
  await expect(page.locator('.brand-subtitle')).toHaveCount(2)
  await expect(page.locator('.philosophy-art')).toBeVisible()
  const card = page.getByTestId('lesson-card')
  for (const width of [1440, 1180, 1179, 1024]) {
    await page.setViewportSize({ width, height: 900 })
    expect((await card.boundingBox())?.width).toBe(width === 1180 ? 640 : 740)
    await expect(page.locator('.philosophy')).toBeVisible()
  }
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.keyboard.press('Space')
  await page.keyboard.press('n')
  await page.keyboard.press('e')
  await expect(card.locator('.entries')).toHaveAttribute('open', '')
  await page.locator('nav').getByRole('link', { name: '数据来源', exact: true }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveAccessibleName('数据来源')
  await expect(page.locator('nav [aria-current]')).toHaveAccessibleName('数据来源')
  await page.keyboard.press('d')
  await page.keyboard.press('n')
  await pressAndSettle(page.getByTestId('resume-session'))
  await expect(page.getByRole('checkbox')).toBeChecked()
  await expect(card.locator('.entries')).toHaveAttribute('open', '')
  await page.keyboard.press('e')
  await expect(card.locator('.entries')).not.toHaveAttribute('open', '')
  await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0')
  await page.keyboard.press('s')
  await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Space')
  await page.keyboard.press('1')
  await expect(card.locator('.word-ruby')).toHaveAttribute('data-word', '了')
  await expect(card.locator('.meaning')).toHaveCount(0)
  await page.context().close()
})

test('disabling character shortcuts persists, hides their hints and keeps native keys', async ({ browser }) => {
  const page = await open(browser, { width: 1280, hash: '#/settings' })
  const control = page.getByRole('checkbox', { name: 'Single-key shortcuts' })
  await control.uncheck()
  await page.reload()
  await expect(control).not.toBeChecked()
  await page.keyboard.press('Escape')
  await pressAndSettle(page.locator('.cta'))
  await page.keyboard.press('a')
  await page.keyboard.press('h')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.locator('.control-hint')).toContainText('Space')
  await page.keyboard.press('Space')
  await page.keyboard.press('n')
  await page.keyboard.press('e')
  await page.keyboard.press('3')
  await page.keyboard.press('d')
  await expect(page.getByRole('checkbox')).not.toBeChecked()
  await expect(page.locator('.entries')).not.toHaveAttribute('open', '')
  await expect(page.locator('.choice .kbd')).toHaveCount(0)
  await page.getByRole('checkbox').focus()
  await page.keyboard.press('Space')
  await expect(page.getByRole('checkbox')).toBeChecked()
  await page.getByRole('button', { name: 'Got it' }).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '1')
  await page.context().close()
})

test('neither IME nor a held shortcut changes the assessment', async ({ browser }) => {
  const page = await open(browser, { width: 390 })
  await pressAndSettle(page.locator('.cta'))
  await page.keyboard.press('Space')
  for (const event of [{ isComposing: true }, { keyCode: 229 }, { repeat: true }]) {
    await page.locator('main').dispatchEvent('keydown', { key: 'ArrowRight', ...event })
    await expect(page.locator('.choice[aria-current]')).toHaveCount(0)
  }
  await expect(page.locator('.meaning')).toBeVisible()
  await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0')
  await page.getByRole('checkbox').focus()
  await page.keyboard.press('Space')
  await expect(page.getByRole('checkbox')).toBeChecked()
  await page.context().close()
})

test('the theme loads matching artwork only where shown', async ({ browser }) => {
  for (const colorScheme of ['light', 'dark'] as const) {
    for (const width of [390, 1440]) {
      const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme })
      const loaded: string[] = []
      page.on('response', (response) => {
        const art = response.url().match(/(hero|panel)-(day|night)/)
        if (art && response.ok()) loaded.push(art[0])
      })
      await page.goto('/')
      await page.locator('.welcome-art').waitFor()
      const scene = colorScheme === 'dark' ? 'night' : 'day'
      await expect.poll(() => [...loaded].sort()).toEqual([`hero-${scene}`, `panel-${scene}`])
      await page.context().close()
    }
  }
})

test('returning from a character keeps the learner’s search', async ({ browser }) => {
  const page = await open(browser, { width: 390, hash: '#/search' })
  await page.getByRole('searchbox').fill('yinhang')
  await page.locator('.results a').first().click()
  await page.getByRole('link', { name: '行', exact: true }).click()
  await page.locator('.back-link').click()
  await expect(page.getByRole('searchbox')).toHaveValue('yinhang')
  await expect(page.locator('.results a').first()).toContainText('银行')
  await page.context().close()
})

test('a choice cannot escape through fixed branding, shortcuts or language buttons', async ({ browser }) => {
  const at = new Date(START - 86_400_000).toISOString()
  const events = [['的', 'de5', 1], ['不', 'bu4', 7], ['会', 'hui4', 20], ['中', 'zhong1', 21]].map(([word, pinyin, lesson]) => ({
    at, kind: 'lesson', lesson, word, pinyin, readings: [`${word}|${pinyin}`], recognition: 'read_correct',
  }))
  const page = await open(browser, {
    width: 1440,
    storage: { 'huiyi.language': 'zh-pinyin', 'huiyi.events.v1': JSON.stringify(events) },
  })
  await pressAndSettle(page.locator('.cta'))
  const checked: string[] = []
  for (let i = 0; i < events.length; ++i) {
    const options = page.locator('.choices.characters .choice')
    await expect(options.locator('kbd')).toHaveCount(0)
    const prompt = await page.locator('body').evaluate((body) => {
      const copy = body.cloneNode(true) as HTMLElement
      copy.querySelectorAll('.choices.characters button').forEach((option) => option.remove())
      return copy.textContent + [...copy.querySelectorAll('*')].flatMap((el) =>
        ['aria-label', 'aria-valuetext', 'title', 'data-word'].map((name) => el.getAttribute(name))).join('')
    })
    await page.keyboard.press('h')
    const help = await page.getByRole('dialog').innerText()
    await page.keyboard.press('Escape')
    const previous = await page.locator('.choice-card').elementHandle()
    await page.keyboard.press('ArrowLeft')
    for (let j = 0; j < i; j++) await page.keyboard.press('ArrowRight')
    await expect(options.nth(i)).toHaveAttribute('aria-current', 'true')
    await page.keyboard.press('Space')
    await expect(options.nth(i)).toHaveAttribute('aria-disabled', 'true')
    const answer = (await page.locator('.choice.correct .choice-label').textContent())!
    checked.push(answer)
    expect(prompt + help).not.toContain(answer)
    if (answer === '的') expect(prompt).toContain('跳过熟词')
    if (await page.locator('.choice-card .choice.primary').isVisible()) {
      await page.waitForTimeout(300)
      await page.keyboard.press('Space')
    }
    await page.waitForFunction((card) => !card?.isConnected, previous)
    await page.waitForTimeout(300)
  }
  expect(checked.sort()).toEqual(['的', '不', '会', '中'].sort())
  await page.context().close()
})

test('Home pauses the exact question and answer, and completed answers survive reload once', async ({ browser }) => {
  const page = await open(browser, { width: 1440 })
  const home = page.locator('nav').getByRole('link', { name: 'Home', exact: true })
  const resume = page.getByRole('button', { name: 'Resume practice' })
  const events = async () => (await savedEvents(page)).map((event) => event.kind)
  await pressAndSettle(page.locator('.cta'))
  await expect(page.locator('button.example, .definition-tip, .mini-entry, .entries')).toHaveCount(0)
  await home.click()
  await expect(resume).toBeVisible()
  // “Words you know by ear” is the eighth row; a preview pack without groups has none.
  await expect(page.locator('.stat')).toHaveCount(process.env.VITE_HUIYI_FAMILIARITY_URL ? 7 : 8)
  await expect(page.locator('.summary, .resume-bar')).toHaveCount(0)
  await page.keyboard.press('Space')
  await expect(page.locator('.word-ruby rt')).toHaveText('')
  await page.locator('.choice.primary').click()
  await page.keyboard.press('n')
  await page.keyboard.press('e')
  await page.locator('.masthead .brand').click()
  await pressAndSettle(resume)
  await expect(page.locator('.toggle input')).toBeChecked()
  await expect(page.locator('.entries')).toHaveAttribute('open', '')
  await page.locator('footer .brand').focus()
  await page.keyboard.press('Enter')
  await expect(resume).toBeVisible()
  await expect(page.locator('.site-footer .brand-subtitle')).toBeVisible()
  await page.locator('footer').getByRole('link', { name: 'About' }).click()
  await page.locator('footer .brand').click()
  await pressAndSettle(resume)
  await expect(page.locator('.toggle input')).toBeChecked()
  await expect(page.locator('.entries')).toHaveAttribute('open', '')
  expect(await events()).toEqual([])
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Space')
  await expect(page.locator('.word-ruby')).toHaveAttribute('data-word', '了')
  await home.click()
  await pressAndSettle(resume)
  await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '1')
  await pressAndSettle(page.locator('.session-end'))
  await expect(page.locator('.cta')).toContainText('Start')
  await pressAndSettle(page.locator('.cta'))
  await expect(page.locator('.lesson-card')).toBeVisible()
  await page.reload()
  await expect(page.locator('.cta')).toContainText('Start')
  expect(await events()).toEqual(['lesson', 'vocab'])
  await page.context().close()
})

test('examples preview on hover and focus, dismiss in order and return from the full entry', async ({ browser }) => {
  const page = await open(browser, { width: 1440 })
  await pressAndSettle(page.locator('.cta'))
  await page.locator('.choice.primary').click()
  const example = page.getByRole('button', { name: '真的', exact: true })
  const tip = page.getByRole('tooltip')
  const rect = await example.boundingBox()
  await example.hover()
  await expect(tip).toContainText('Click to open dictionary.')
  await expect(tip).toContainText('really')
  expect(await example.boundingBox()).toEqual(rect)
  await page.keyboard.press('Escape')
  await expect(tip).toHaveCount(0)
  await page.mouse.move(1, 1)
  await example.focus()
  await expect(tip).toBeVisible()
  await page.locator('button.example').nth(1).hover()
  await expect(tip).toHaveCount(1)
  await expect(example).not.toHaveAttribute('aria-describedby')
  await example.hover()
  await expect(tip).toContainText('really')
  await page.keyboard.press('Enter')
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('genuine')
  await expect(dialog.locator('.mini-characters ruby')).toHaveCount(2)
  for (const key of ['?', 'h', 'n', 'q', 'e', 'd', '3']) await page.keyboard.press(key)
  await expect(dialog).toHaveCount(1)
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(example).toBeFocused()
  await expect(page.locator('.toggle input')).not.toBeChecked()
  await expect(page.locator('.entries')).not.toHaveAttribute('open', '')
  await example.click()
  await page.mouse.click(8, 8)
  await expect(dialog).toHaveCount(0)
  await example.click()
  await dialog.locator('.full-entry').click()
  await expect(page.getByTestId('word-page')).toBeVisible()
  await pressAndSettle(page.getByTestId('resume-session'))
  await expect(example).toBeVisible()
  await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.context().close()
})

test('an example with a long entry fits the smallest screen and a missing entry is inert', async ({ browser }) => {
  const page = await open(browser, { width: 320, height: 560, colorScheme: 'dark' })
  await page.route('**/lesson_words.json', async (route) => {
    const response = await route.fetch()
    const words = await response.json()
    const example = words.find((item: { simplified: string }) => item.simplified === '真的')
    example.entries[0].definitions = Array(35).fill(0).map((_, i) => 'A long dictionary definition for scrolling ' + i)
    await route.fulfill({ response, json: words.filter((item: { simplified: string }) => item.simplified !== '的话') })
  })
  await page.reload()
  await pressAndSettle(page.locator('.cta'))
  await page.locator('.choice.primary').click()
  await expect(page.locator('.say-it-in')).toContainText('的话')
  await expect(page.getByRole('button', { name: '的话' })).toHaveCount(0)
  await page.getByRole('button', { name: '真的' }).click()
  const dialog = page.getByRole('dialog')
  const box = (await dialog.boundingBox())!
  expect(box.x + box.width / 2).toBeCloseTo(160, 0)
  expect(box.y + box.height / 2).toBeCloseTo(280, 0)
  expect(await dialog.evaluate((el) => el.scrollHeight > el.clientHeight && el.scrollWidth === el.clientWidth)).toBe(true)
  await dialog.locator('.full-entry').scrollIntoViewIfNeeded()
  await expect(dialog.getByRole('button', { name: 'Close' })).toBeInViewport()
  await dialog.getByRole('button', { name: 'Close' }).click()
  await expect(dialog).toHaveCount(0)
  await page.context().close()
})

for (const language of ['zh', 'zh-pinyin']) test('的 keeps safe Chinese navigation and the selected answer through Home in ' + language, async ({ browser }) => {
  const at = new Date(START - 86_400_000).toISOString()
  const events = [['的', 'de5', 1], ['了', 'le5', 2], ['我', 'wo3', 3], ['是', 'shi4', 4]].map(([word, pinyin, lesson]) => ({
    at, kind: 'lesson', lesson, word, pinyin, readings: [`${word}|${pinyin}`], recognition: 'read_correct',
  }))
  const page = await open(browser, { width: 390, storage: { 'huiyi.language': language, 'huiyi.events.v1': JSON.stringify(events) } })
  await pressAndSettle(page.locator('.cta'))
  await page.locator('.menu-button').click()
  const nav = page.locator('nav')
  await expect(nav.getByRole('link', { name: '跳过熟词' })).toBeVisible()
  await expect(nav).not.toContainText('的')
  const home = nav.getByRole('link', { name: 'Home', exact: true })
  await home.click()
  await expect(page.locator('.welcome')).toBeVisible()
  await expect(page.locator('.welcome, .site-footer')).toHaveCount(2)
  await expect(page.locator('footer .brand')).toBeVisible()
  await pressAndSettle(page.locator('.cta'))
  const wrong = page.locator('.choices.characters .choice').filter({ hasNotText: '的' }).first()
  await wrong.click()
  const picked = await page.locator('.choice-card').getAttribute('data-picked')
  await page.locator('footer .brand').click()
  await pressAndSettle(page.locator('.cta'))
  await expect(page.locator('.choice-card')).toHaveAttribute('data-picked', picked!)
  await expect(page.locator('.choice.wrong')).toBeVisible()
  await page.locator('.choice.primary').click()
  await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '1')
  await page.context().close()
})

for (const [label, scheme, move] of [['Arrow keys', 'arrows', 'ArrowRight'], ['WASD', 'wasd', 'd'], ['Both', 'both', 'd']]) {
  test('keyboard controls persist and only confirm deliberate selections: ' + label, async ({ browser }) => {
    const page = await open(browser, { width: 1280, hash: '#/settings' })
    const group = page.getByRole('group', { name: 'Keyboard controls' })
    const option = group.getByRole('button', { name: label })
    if (scheme === 'arrows') await expect(option).toHaveAttribute('aria-pressed', 'true')
    await option.click()
    await page.reload()
    await expect(option).toHaveAttribute('aria-pressed', 'true')
    await page.keyboard.press('Escape')
    await pressAndSettle(page.locator('.cta'))
    await page.keyboard.press('Space')
    await expect(page.locator('.meaning')).toBeVisible()
    for (const key of ['1', '3', 'Space', ...(scheme === 'both' ? [] : [scheme === 'wasd' ? 'ArrowRight' : 'd'])]) await page.keyboard.press(key)
    await expect(page.locator('.choice[aria-current]')).toHaveCount(0)
    await page.keyboard.press(move)
    await expect(page.locator('.good')).toHaveAttribute('aria-current', 'true')
    if (scheme === 'both') {
      await page.keyboard.press('ArrowLeft')
      await expect(page.locator('.bad')).toHaveAttribute('aria-current', 'true')
      await page.keyboard.press('d')
    }
    await page.locator('footer .brand').click()
    await pressAndSettle(page.locator('.cta'))
    await expect(page.locator('.good')).toHaveAttribute('aria-current', 'true')
    await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0')
    await page.keyboard.press('Space')
    await page.keyboard.press('Space')
    await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '1')
    await expect(page.locator('.meaning, .choice[aria-current]')).toHaveCount(0)
    await page.context().close()
  })
}

test('the sidebar stays flush with both viewport edges while Sources scrolls', async ({ browser }) => {
  const page = await open(browser, { width: 1280, hash: '#/sources' })
  await expect(page.locator('.sources article')).toHaveCount(HAS_CLIPS ? 10 : 9)
  for (const height of [900, 360]) {
    await page.setViewportSize({ width: 1280, height })
    for (const y of [0, 600, 99999]) {
      await page.evaluate(y => scrollTo(0, y), y)
      const box = (await page.locator('.masthead').boundingBox())!
      expect(Math.abs(box.y)).toBeLessThan(1)
      expect(box.height).toBe(height)
    }
    expect(await page.locator('.masthead').evaluate(el => el.scrollHeight > el.clientHeight)).toBe(height === 360)
  }
  await page.context().close()
})

test('help changes the active layout without disturbing a revealed lesson', async ({ browser }) => {
  const page = await open(browser, { width: 1280 })
  const press = (key: string) => page.keyboard.press(key)
  const dialog = page.getByRole('dialog')
  const word = page.locator('.toggle input')
  const hint = page.locator('.control-hint')
  const labels = () => hint.locator('kbd').evaluateAll(keys => keys.map(k => k.dataset.key))
  const arrows = ['ArrowLeft', 'ArrowRight', 'Space']
  const wasd = ['A', 'D', 'Space']
  const newWordKey = page.locator('.toggle .kbd')
  await pressAndSettle(page.locator('.cta'))
  await press('?')
  await expect(dialog).toHaveCount(0)
  await press('n')
  await press('Space')
  await expect(word).not.toBeChecked()
  expect(await labels()).toEqual(arrows)
  await expect(hint.locator('svg')).toHaveCount(2)
  await press('q')
  await expect(word).not.toBeChecked()
  await press('n')
  await expect(word).toBeChecked()
  await press('Shift+n')
  await expect(word).not.toBeChecked()
  await press('n')
  await press('Shift+e')
  await press('h')
  await expect(dialog).toBeVisible()
  await dialog.dispatchEvent('keydown', { key: 'H', repeat: true })
  await press('n')
  await dialog.getByRole('button', { name: 'WASD' }).click()
  await press('Shift+h')
  await expect(dialog).toHaveCount(0)
  await expect(word).toBeChecked()
  await expect(page.locator('.entries')).toHaveAttribute('open', '')
  expect(await labels()).toEqual(wasd)
  await expect(newWordKey).toHaveText('Q')
  await press('e')
  await press('n')
  for (const guard of [{ repeat: true }, { isComposing: true }, { ctrlKey: true }, { metaKey: true }, { altKey: true }]) {
    await page.locator('main').dispatchEvent('keydown', { key: 'q', ...guard })
  }
  await expect(word).toBeChecked()
  await press('q')
  await expect(word).not.toBeChecked()
  await press('Shift+q')
  await press('h')
  await dialog.getByRole('button', { name: 'Both' }).click()
  await expect(dialog.locator('.key-cluster')).toHaveCount(2)
  await press('Escape')
  await expect(dialog).toHaveCount(0)
  expect(await labels()).toEqual(arrows)
  await page.evaluate(() => document.fonts.ready)
  const before = await hint.boundingBox()
  await press('Shift+a')
  expect(await labels()).toEqual(wasd)
  expect(await hint.boundingBox()).toEqual(before)
  await press('n')
  await expect(word).not.toBeChecked()
  await press('Q')
  await press('h')
  await press('h')
  await expect(page.locator('.bad')).toHaveAttribute('aria-current', 'true')
  await press('ArrowRight')
  expect(await labels()).toEqual(arrows)
  await expect(word).toBeChecked()
  await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0')
  await page.goto('/#/settings')
  await page.reload()
  await expect(page.locator('.scheme-picker button[aria-pressed=true]')).toHaveText('Both')
  await page.context().close()
})

test('the dictionary links to the word page and keeps the card for the return', async ({ browser }) => {
  const page = await open(browser, { width: 390 })
  await pressAndSettle(page.locator('.cta'))
  await page.locator('.choice.primary').click()
  await page.locator('.entries summary').click()
  await page.locator('.entries .full-entry').click()
  await expect(page.getByTestId('word-page')).toBeVisible()
  await expect(page.getByTestId('word-page').locator('.full-entry')).toHaveCount(0)
  await page.goBack()
  await expect(page.locator('.entries')).toHaveAttribute('open', '')
  await page.context().close()
})

// The same dimensions with different primary input capabilities must have
// different defaults. Keyboard preferences do not imply a keyboard is present.
for (const width of [390, 1024]) {
  test('touch-only practice has no keyboard UI or reserved space at ' + width, async ({ browser }) => {
    const page = await browser.newPage({ hasTouch: true, isMobile: true, viewport: { width, height: 844 } })
    await page.goto('/#/settings')
    await page.locator('.scheme-picker button').last().tap()
    await page.goto('/')
    await expect(page.locator('.cta .kbd')).toBeHidden()
    await pressAndSettle(page.locator('.cta'), 'tap')
    const hidden = async () => {
      await expect(page.locator('.session-end')).toBeVisible()
      await expect(page.locator('.keyboard-help, .control-hint, .kbd').filter({ visible: true })).toHaveCount(0)
      const space = await page.locator('.activity-controls').evaluate(group =>
        group.getBoundingClientRect().bottom - group.querySelector('.choices')!.getBoundingClientRect().bottom)
      expect(Math.abs(space)).toBeLessThan(1)
    }
    await hidden()
    await page.locator('.choice.primary').tap()
    await page.locator('.toggle').tap()
    await expect(page.locator('.toggle input')).toBeChecked()
    await page.locator('.entries summary').tap()
    await expect(page.locator('.entries')).toHaveAttribute('open', '')
    await page.locator('.entries summary').tap()
    for (const key of ['Shift', 'x', '?', 'Control+z']) await page.keyboard.press(key)
    await page.locator('main').dispatchEvent('keydown', { key: 'Process', isComposing: true })
    await hidden()
    await page.locator('.choice.good').tap()
    await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '1')
    await hidden()
    await pressAndSettle(page.locator('.session-end'), 'tap')
    await page.goto('/#/placement')
    await page.locator('.choice.primary').tap()
    await page.locator('.word-toggle').first().tap()
    await expect(page.locator('.word-toggle.on')).toHaveCount(1)
    await expect(page.locator('.control-hint')).toBeHidden()
    await page.context().close()
  })
}

for (const width of [390, 1024, 1366]) {
  test('keyboard input on a touch screen survives later taps at ' + width, async ({ browser }) => {
    const page = await browser.newPage({ hasTouch: true, isMobile: width < 1366, viewport: { width, height: 844 } })
    await page.goto('/')
    await pressAndSettle(page.locator('.cta'), 'tap')
    const hint = page.locator('.control-hint')
    const help = page.locator('.keyboard-help')
    await expect(hint).toBeHidden()
    await expect(help).toBeHidden()
    if (width === 390) {
      await page.keyboard.press('h')
      await expect(page.getByRole('dialog')).toBeVisible()
      await page.keyboard.press('Escape')
    } else if (width === 1024) {
      await page.keyboard.press('ArrowRight')
      await expect(page.locator('.choice.primary')).toHaveAttribute('aria-current', 'true')
    }
    await page.keyboard.press('Space')
    await expect(hint).toBeVisible()
    await expect(help.locator('.kbd')).toHaveText('H')
    await expect(page.locator('.session-end .kbd')).toBeVisible()
    await help.tap()
    await expect(page.getByRole('dialog')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(help).toBeFocused()
    const before = await hint.boundingBox()
    await page.locator('.toggle').tap()
    await expect(hint).toBeVisible()
    expect(await hint.boundingBox()).toEqual(before)
    await page.locator('.choice.good').click()
    await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '1')
    await expect(hint).toBeVisible()
    await page.context().close()
  })
}

for (const width of [390, 1440]) {
  test('mouse and keyboard prompts are available immediately at ' + width, async ({ browser }) => {
    const page = await browser.newPage({ hasTouch: false, isMobile: false, viewport: { width, height: 844 } })
    await page.goto('/')
    await expect(page.locator('.cta .kbd')).toBeVisible()
    await pressAndSettle(page.locator('.cta'))
    await expect(page.locator('.keyboard-help')).toBeVisible()
    await expect(page.locator('.control-hint')).toBeVisible()
    await page.locator('.choice.primary').click()
    await expect(page.locator('.control-hint kbd')).toHaveCount(3)
    await expect(page.locator('.toggle .kbd')).toHaveText('N')
    await page.context().close()
  })
}

test('the daily plan offers one session and resumes its exact card from either Home action', async ({ browser }) => {
  const at = new Date(START - 8 * 86_400_000).toISOString()
  const event = { at, kind: 'lesson', lesson: 1, word: '的', pinyin: 'de5', readings: ['的|de5'], recognition: 'read_correct' }
  const page = await open(browser, { width: 1280, storage: { 'huiyi.events.v1': JSON.stringify([event]) } })
  const guided = page.locator('.cta')
  const review = page.locator('.review-action')
  const home = page.locator('footer .brand')
  await expect(page.locator('.today')).toHaveText('10 lessons available · 1 review due')
  await expect(review).toBeEnabled()
  await page.keyboard.press('Enter')
  await expect(page.locator('.progress-count')).toHaveText('0 / 1 · Review')
  await page.locator('.choice.primary').click()
  await page.keyboard.press('n')
  await page.keyboard.press('e')
  await page.keyboard.press('ArrowRight')
  await expect(page.locator('.good')).toHaveAttribute('aria-current', 'true')
  await home.click()
  await expect(guided).toBeDisabled()
  await expect(guided).toHaveAccessibleDescription('Finish or end your current review to start practice.')
  await expect(guided.locator('kbd')).toHaveCount(0)
  await expect(review).toHaveAccessibleName('Resume review')
  await page.keyboard.press('Space')
  await expect(review).toBeVisible()
  await page.keyboard.press('Enter')
  await expect(page.locator('.toggle input')).toBeChecked()
  await expect(page.locator('.entries')).toHaveAttribute('open', '')
  await expect(page.locator('.good')).toHaveAttribute('aria-current', 'true')
  await page.keyboard.press('Space')
  await expect(page.locator('.summary')).toBeVisible()
  await expect(review).toBeDisabled()
  await expect(review).toHaveAccessibleDescription('No reviews are eligible now.')
  await page.keyboard.press('Enter')
  await expect(guided).toBeEnabled()
  await pressAndSettle(guided)
  await expect(page.locator('.progress-count')).toHaveText('0 / 10 · Learning')
  await home.click()
  await expect(guided).toHaveAccessibleName('Resume practice')
  await expect(review).toHaveAccessibleDescription('Finish or end your current practice to start a review session.')
  await page.keyboard.press('Enter')
  await expect(guided).toBeVisible()
  await page.waitForTimeout(300)
  await page.keyboard.press('Space')
  await pressAndSettle(page.locator('.session-end'))
  await expect(guided).toHaveAccessibleName('Start practice')
  await page.context().close()
})

test('a touch-only learner can start and end either kind of session with due reviews', async ({ browser }) => {
  const page = await browser.newPage({ isMobile: true, hasTouch: true, viewport: { width: 390, height: 844 } })
  await page.goto('/')
  await pressAndSettle(page.locator('.cta'), 'tap')
  await page.locator('.choice').first().tap()
  await page.locator('.choice.primary').tap()
  await page.locator('footer .brand').tap()
  await expect(page.locator('.review-action')).toBeDisabled()
  await pressAndSettle(page.locator('.cta'), 'tap')
  await pressAndSettle(page.locator('.session-end'), 'tap')
  await expect(page.locator('.review-action')).toBeEnabled()
  await expect(page.locator('.home-actions kbd:visible')).toHaveCount(0)
  await pressAndSettle(page.locator('.review-action'), 'tap')
  await expect(page.locator('.progress-count')).toHaveText('0 / 1 · Review')
  await page.locator('.choice.primary').tap()
  await expect(page.locator('.entries kbd')).toBeHidden()
  await pressAndSettle(page.locator('.session-end'), 'tap')
  await expect(page.locator('.cta')).toBeEnabled()
  await page.context().close()
})

test('guided progress follows interleaved retrieval and reinforcement without resetting either count', async ({ browser }) => {
  const at = new Date(START - 8 * 86_400_000).toISOString()
  const events = [['的','de5'], ['了','le5'], ['我','wo3'], ['是','shi4'], ['你','ni3'], ['在','zai4']].map(([word,pinyin], i) => ({
    at, kind: 'lesson', lesson: i + 1, word, pinyin, readings: [word + '|' + pinyin], recognition: 'read_correct',
  }))
  const page = await open(browser, { width: 1280, storage: { 'huiyi.events.v1': JSON.stringify(events) } })
  await expect(page.locator('.cta')).toBeEnabled()
  await page.keyboard.press('Space')
  const count = page.locator('.session-progress .progress-count')
  for (let answered = 0; answered < 4; answered++) {
    await expect(count).toHaveText(answered + ' / 12 · Review')
    await page.locator('.choice.primary').click()
    await page.locator(answered === 0 ? '.bad' : '.good').click()
  }
  await expect(count).toHaveText('0 / 11 · Learning')
  await page.locator('.choice.primary').click()
  await page.locator('.good').click()
  await expect(count).toHaveText('4 / 12 · Review')
  await page.context().close()
})

// Placement unlocks 个 without showing a pronunciation or making a review due.
const placed = {
  at: new Date(START).toISOString(), kind: 'lesson', lesson: 18, word: '一个', pinyin: 'yi1 ge5',
  readings: ['一|yi1', '个|ge4'], recognition: 'placed',
}
const firstRead = { 'huiyi.events.v1': JSON.stringify([placed]) }

/** The words recorded as shown outside graded cards, in this tab. */
const previews = (page: Page): Promise<string[]> =>
  cueKeys(page).then(keys => keys.flatMap(key => (key.startsWith('w:') ? [key.slice(2).split('|')[0]] : [])))

test('search records the results the learner could see, not those passed while typing or below the fold', async ({ browser }) => {
  const page = await open(browser, { width: 1024, height: 700, hash: '#/search' })
  const results = page.locator('.results li')
  await page.getByRole('searchbox').pressSequentially('yinhang', { delay: 60 })
  await expect(results).toHaveCount(1)
  await expect.poll(() => previews(page)).toEqual(['银行'])

  await page.getByRole('searchbox').fill('shi')
  await expect(results).toHaveCount(50)
  await expect.poll(async () => (await previews(page)).length).toBeGreaterThan(1)
  const last = (await results.last().locator('.result-word').innerText()).trim()
  const first = (await results.first().locator('.result-word').innerText()).trim()
  expect(await previews(page)).toContain(first)
  expect(await previews(page)).not.toContain(last)
  await results.last().scrollIntoViewIfNeeded()
  await expect.poll(() => previews(page)).toContain(last)
  await page.context().close()
})

for (const lookedUp of [true, false]) {
  test('a scheduled review ' + (lookedUp ? 'looked up before its answer stays due' : 'answered unaided moves on'), async ({ browser }) => {
    const learned = {
      at: new Date(START - 8 * 86_400_000).toISOString(), kind: 'lesson', lesson: 1, word: '的', pinyin: 'de5',
      readings: ['的|de5'], recognition: 'read_correct',
    }
    const page = await open(browser, { width: 1024, storage: { 'huiyi.events.v1': JSON.stringify([learned]) } })
    await pressAndSettle(page.getByRole('button', { name: /Review only/ }))
    await expect(page.locator('.read-card .word-ruby')).toHaveAttribute('data-word', '的')
    if (lookedUp) {
      await page.locator('nav a[href="#/search"]').click()
      await page.getByRole('searchbox').fill('的')
      await page.locator('.results a').first().click()
      await expect(page.getByTestId('word-page')).toBeVisible()
      await pressAndSettle(page.getByTestId('resume-session'))
    }
    await page.locator('.choice.primary').click()
    await page.locator('.good').click()
    await expect.poll(async () => (await savedEvents(page)).length).toBeGreaterThan(1)
    const review = (await savedEvents(page))[1]
    expect(review).toMatchObject({ card: 'read', word: '的', first: false, answer: 'got' })
    expect(review.primed === true).toBe(lookedUp)
    const held = page.getByText('reading check waits for a later session')
    if (lookedUp) await expect(held).toBeVisible()
    else await expect(held).toHaveCount(0)
    await page.context().close()
  })
}

for (const lookup of ['search', 'character', 'after reveal']) {
  test('first read records only exposure before reveal: ' + lookup, async ({ browser }) => {
    const page = await open(browser, { width: 1024, storage: firstRead,
      hash: lookup === 'character' ? '#/character/个' : '' })
    if (lookup === 'character') {
      await expect(page.locator('.character-page .word-ruby rt')).toHaveText('gè')
      await page.locator('.masthead .brand').click()
    }
    await pressAndSettle(page.locator('.cta'))
    await expect(page.locator('.read-card .word-ruby')).toHaveAttribute('data-word', '个')
    if (lookup === 'search') {
      await page.locator('nav a[href="#/search"]').click()
      await page.getByRole('searchbox').fill('一个')
      await expect(page.locator('.results .pinyin').first()).toBeVisible()
      await expect.poll(() => previews(page)).not.toEqual([])
      await pressAndSettle(page.getByTestId('resume-session'))
    }
    await page.locator('.choice.primary').click()
    if (lookup === 'after reveal') {
      await page.locator('.entries summary').click()
      await page.locator('.full-entry').click()
      await expect(page.getByTestId('word-page')).toBeVisible()
      await pressAndSettle(page.getByTestId('resume-session'))
    }
    await page.locator('.good').click()
    await expect.poll(async () => (await savedEvents(page)).length).toBeGreaterThan(1)
    const review = (await savedEvents(page))[1]
    expect(review).toMatchObject({ card: 'read', word: '个', first: true, answer: 'got' })
    expect(review.primed === true).toBe(lookup !== 'after reveal')
    await page.context().close()
  })
}

test('keyboard selection announces the plain Chinese label and hint once', async ({ browser }) => {
  const page = await open(browser, { width: 1024, storage: { ...firstRead, 'huiyi.language': 'zh-pinyin' } })
  await pressAndSettle(page.locator('.cta'))
  await page.locator('.choice.primary').click()
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('ArrowRight')
  const selected = page.locator('.choice[aria-current]')
  await expect(selected.locator('rt')).toHaveCount(8)
  await expect(selected).toHaveAccessibleName('差不多 声调不确定')
  await expect(page.locator('.activity-controls [role=status]')).toHaveText('差不多 声调不确定')
  await page.context().close()
})

test('home actions fill narrow banners and keep the resume label beside Space and the arrow', async ({ browser }) => {
  const page = await open(browser, { width: 390 })
  const check = async (width: number) => {
    await page.setViewportSize({ width, height: 844 })
    const actions = await page.locator('.home-action').evaluateAll(buttons => buttons.map(button => {
      const copy = button.closest('.welcome-copy')!
      const style = getComputedStyle(copy)
      const label = button.querySelector('span')!
      return {
        spare: copy.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - button.clientWidth,
        lines: Math.round(label.getBoundingClientRect().height / parseFloat(getComputedStyle(label).lineHeight)),
        overflow: button.scrollWidth - button.clientWidth,
      }
    }))
    expect(actions).toHaveLength(2)
    for (const action of actions) {
      if (width < 600) expect.soft(action.spare, String(width)).toBeLessThanOrEqual(1)
      if (width >= 1024) expect.soft(action.spare, String(width)).toBeGreaterThan(10)
      expect.soft(action.lines, String(width)).toBe(1)
      expect.soft(action.overflow, String(width)).toBe(0)
    }
  }
  await expect(page.locator('.cta')).toBeEnabled()
  await expect(page.locator('.next-review')).toHaveCount(0)
  await expect(page.locator('.today')).toHaveText('10 lessons available · 0 reviews due')
  await check(390)
  await page.keyboard.press('Space')
  await expect(page.locator('.lesson-card')).toBeVisible()
  await page.locator('.masthead .brand').click()
  await expect(page.locator('.cta')).toHaveAccessibleName('Resume practice')
  await expect(page.locator('.cta kbd')).toBeVisible()
  for (const width of [320, 390, 620, 862, 1024, 1440]) await check(width)
  await page.context().close()
})

test('home countdown changes on minute boundaries and enables review at the deadline', async ({ page }) => {
  await page.clock.install({ time: START - 1000 })
  await page.clock.pauseAt(START)
  const at = new Date(START - 3 * 86_400_000 + 134 * 60_000 + 15_000).toISOString()
  await page.addInitScript(event => localStorage.setItem('huiyi.events.v1', JSON.stringify([event])),
    { at, kind: 'lesson', lesson: 1, word: '的', pinyin: 'de5', readings: ['的|de5'], recognition: 'read_correct' })
  await page.goto('/')
  const countdown = page.locator('.next-review')
  await expect(page.locator('.today')).toHaveText('10 lessons available · Next review in 2h 15m.')
  await page.clock.fastForward(15_000)
  await expect(countdown).toHaveText('Next review in 2h 14m.')
  await page.clock.fastForward(133 * 60_000)
  await expect(countdown).toHaveText('Next review in 1m.')
  await expect(page.locator('.review-action')).toBeDisabled()
  await page.clock.fastForward(60_000)
  await expect(countdown).toHaveCount(0)
  await expect(page.locator('.today')).toHaveText('10 lessons available · 1 review due')
  await expect(page.locator('.review-action')).toBeEnabled()
})

/**
 * A number of new words in; a log with today's ten lessons done three hours
 * ago, twenty more placed, and all but that many of the words these unlock
 * already tried. The next review, a lesson's choice card, is due 21 hours
 * from START.
 */
function logWithNewWords(count: number): string {
  const data = loadData()
  const at = new Date(START - 3 * 3_600_000).toISOString()
  const yesterday = new Date(START - 27 * 3_600_000).toISOString() // tries that use none of today's allowance
  const events: LearnerEvent[] = data.lessons.slice(0, 30).map((lesson, index) => ({
    at, kind: 'lesson', lesson: lesson.number, word: lesson.word, pinyin: lesson.pinyin,
    readings: lesson.new.map((reading) => readingKey(reading.character, reading.pinyin)),
    ...(index < 10 ? { recognition: 'read_correct' } : { recognition: 'placed', check_in_days: 3 }),
  }))
  const words = unlockedWords(replay(events), data)
  expect(words.length).toBeGreaterThanOrEqual(count)
  for (const word of words.slice(count)) {
    events.push({ at: yesterday, kind: 'review', card: 'read', word, pinyin: data.words.get(word)!.pinyin, answer: 'got', first: true })
  }
  return JSON.stringify(events.sort((a, b) => Date.parse(a.at) - Date.parse(b.at)))
}

const NEW_WORDS = {
  en: { several: '6 new words to try · Next review in 21h.', one: '1 new word to try · Next review in 21h.' },
  zh: { several: '6 个新词可尝试 · 距离下次复习还有 21 小时。', one: '1 个新词可尝试 · 距离下次复习还有 21 小时。' },
}

for (const language of ['en', 'zh', 'zh-pinyin'] as const) {
  test(`Home counts new words waiting for a first try, new and paused (${language})`, async ({ browser }) => {
    const text = NEW_WORDS[language === 'en' ? 'en' : 'zh']
    const storage = (count: number) => ({ 'huiyi.events.v1': logWithNewWords(count), 'huiyi.language': language })
    // What a learner reads: without the syllables over the characters and the hidden plain copy.
    const today = (page: Page) => page.locator('.today').evaluate((line) => {
      const copy = line.cloneNode(true) as HTMLElement
      copy.querySelectorAll('rt, .visually-hidden').forEach((each) => each.remove())
      return copy.textContent
    })

    const page = await open(browser, { width: 390, storage: storage(6) })
    expect(await today(page)).toBe(text.several)
    if (language === 'zh-pinyin') await expect(page.locator('.today rt').first()).toHaveText('gè')
    // Practice holds exactly the words Home announced.
    await pressAndSettle(page.locator('.cta'))
    await expect(page.locator('.read-card')).toBeVisible()
    await expect(page.locator('.progress-count')).toContainText('0 / 6')
    await page.context().close()

    // Paused after one of two words: Home counts the one left.
    const paused = await open(browser, { width: 390, storage: storage(2) })
    await pressAndSettle(paused.locator('.cta'))
    await paused.getByRole('button', { name: language === 'en' ? 'Show answer' : '显示答案', exact: true }).click()
    await paused.getByRole('button', { name: language === 'en' ? /^Got it/ : '读对了' }).click()
    await expect(paused.locator('.progress-count')).toContainText('1 / 2')
    await paused.locator('.masthead .brand').click()
    expect(await today(paused)).toBe(text.one)
    // Days later it still counts the paused session, not a new plan: by then reviews due would leave no room for new words.
    await pressAndSettle(paused.locator('.cta'))
    await paused.clock.setFixedTime(new Date(START + 4 * 86_400_000))
    await paused.locator('.masthead .brand').click()
    expect((await today(paused))!.split(' · ')[0]).toBe(text.one.split(' · ')[0])
    await paused.context().close()

    const single = await open(browser, { width: 390, storage: storage(1) })
    expect(await today(single)).toBe(text.one)
    await single.context().close()
  })
}

test('Home counts lessons, new words and due reviews together', async ({ browser }) => {
  const page = await open(browser, { width: 390, storage: { 'huiyi.events.v1': logWithNewWords(6) } })
  await page.clock.setFixedTime(new Date(START + 86_400_000)) // new lessons, and the first choice cards are due
  await page.reload()
  await expect(page.locator('.today')).toHaveText(/^10 lessons available · 6 new words to try · \d+ reviews due$/)
  await page.context().close()
})

test('landscape navigation clears simulated horizontal safe areas', async ({ page }) => {
  // Browser emulation reports zero for the hardware insets, even on iPhone profiles.
  await page.route('**/*.css', async route => {
    const response = await route.fetch()
    const body = (await response.text()).replace(/env\(safe-area-inset-(left|right)[^)]*\)/g, '47px')
    await route.fulfill({ response, body })
  })
  await page.setViewportSize({ width: 844, height: 390 })
  await page.goto('/')
  const nav = page.locator('#site-navigation')
  await expect(nav).toBeVisible()
  expect((await nav.boundingBox())!.x).toBeGreaterThanOrEqual(47)
  await page.setViewportSize({ width: 740, height: 360 })
  const button = page.locator('.menu-button')
  await button.click()
  await expect(nav).toBeVisible()
  for (const item of [button, nav]) {
    const box = (await item.boundingBox())!
    expect(box.x).toBeGreaterThanOrEqual(47)
    expect(box.x + box.width).toBeLessThanOrEqual(740 - 47)
  }
})

test('placement keeps choices across Back, reload and edits without upgrading a correction', async ({ browser }) => {
  const page = await open(browser, { width: 390, hash: '#/placement' })
  const flow = page.getByTestId('placement')
  const back = flow.getByRole('button', { name: 'Back', exact: true })
  const edit = flow.getByRole('button', { name: 'Edit selection' })
  const cells = flow.locator('.word-toggle')
  const check = page.getByTestId('placement-check')
  const options = check.locator('.choice-label')
  const word = check.locator('.hanzi-large')
  const result = page.getByTestId('placement-result')
  const words = lessonWords()
  const display = new Map(words.map(w => [w.simplified, w.display]))
  const correct = async () => display.get((await word.textContent())!)!
  const begin = flow.getByRole('button', { name: 'Begin' })
  await begin.click()
  await cells.first().click()
  const firstGrid = await cells.allTextContents()
  await back.press('Enter')
  await begin.click()
  await expect(cells.first()).toHaveAttribute('aria-pressed', 'true')
  await cells.nth(1).click()
  await flow.getByRole('button', { name: 'Next' }).click()
  await cells.first().click()
  await back.click()
  await expect(cells).toHaveText(firstGrid)
  await flow.getByRole('button', { name: 'Next' }).click()
  await expect(cells.first()).toHaveAttribute('aria-pressed', 'true')
  await cells.first().click()
  const finish = flow.getByRole('button', { name: /Stop tapping/ })
  const checkFirst = flow.getByRole('button', { name: 'Quick check first' })
  await finish.click()
  await checkFirst.click()
  const progress = flow.getByRole('progressbar')
  await expect(progress).toHaveAttribute('aria-valuenow', '0')
  const first = await word.textContent()
  const choices = await options.allTextContents()
  const right = await correct()
  const wrong = choices.find(option => option !== right)!
  await back.click()
  await checkFirst.click()
  await expect(options).toHaveText(choices)
  await check.getByText(wrong, { exact: true }).click()
  await expect(progress).toHaveAttribute('aria-valuenow', '1')
  const second = await correct()
  await check.getByText(second, { exact: true }).click()
  await expect(result.locator('.check-summary dd')).toHaveText(['2 / 24', '2', '1', '1'])
  await page.reload()
  await expect(result.locator('.check-summary dd')).toHaveText(['2 / 24', '2', '1', '1'])
  await expect(progress).toHaveAttribute('aria-valuenow', '2')
  await back.click()
  await expect(progress).toHaveAttribute('aria-valuenow', '1')
  await expect(check.locator('[aria-pressed=true]')).toHaveText(second)
  await back.click()
  await page.reload()
  await expect(word).toHaveText(first!)
  await expect(options).toHaveText(choices)
  await expect(check.locator('[aria-pressed=true]')).toHaveText(wrong)
  await check.getByText(right, { exact: true }).click()
  await expect(check.locator('[aria-pressed=true]')).toHaveText(second)
  await edit.click()
  await finish.click()
  await checkFirst.click()
  await expect(check.locator('[aria-pressed=true]')).toHaveText(right)
  await check.getByText(right, { exact: true }).click()
  await check.getByText(second, { exact: true }).click()
  await expect(result.locator('.check-summary dd')).toHaveText(['2 / 24', '2', '1', '1'])
  await expect(result).toContainText('No lessons skipped')
  await expect(result.locator('.check-answer s')).toHaveText(wrong)
  await expect(result.locator('.check-answer strong')).toContainText(right)
  await expect(result.locator('.check-answer')).toContainText('Corrected')
  await edit.click()
  await back.click()
  await cells.nth(firstGrid.indexOf(first!)).click()
  await flow.getByRole('button', { name: 'Next' }).click()
  await finish.click()
  await checkFirst.click()
  await expect(check.locator('[aria-pressed=true]')).toHaveText(second)
  await check.getByText(second, { exact: true }).click()
  await expect(result.locator('.check-summary dd')).toHaveText(['1 / 24', '1', '1', '0'])
  await expect(result).toContainText('No lessons skipped')
  expect(await savedEvents(page)).toEqual([])
  await page.context().close()
})

test('abandoned placement exposes the shown reading without saving progress', async ({ browser }) => {
  const page = await open(browser, { width: 1280, hash: '#/placement', storage: firstRead })
  const flow = page.getByTestId('placement')
  await flow.locator('.primary').click()
  await flow.locator('.word-toggle').first().click()
  await page.reload()
  await expect(flow.locator('.word-toggle.on')).toHaveCount(1)
  await flow.locator('.primary').click()
  await flow.getByRole('button', { name: /Stop tapping/ }).click()
  await flow.getByRole('button', { name: 'Quick check first' }).click()
  const word = await flow.locator('.hanzi-large').textContent()
  await page.goto('/#/')
  await page.reload()
  expect(await savedEvents(page)).toHaveLength(1)
  expect((await cueKeys(page)).join('\n')).toContain('w:' + word + '|')
  await page.goto('/#/placement')
  await expect(flow.locator('.hanzi-large')).toHaveText(word!)
  for (let step = 0; step < 3; step++) await flow.getByRole('button', { name: 'Back', exact: true }).click()
  await flow.locator('.word-toggle.on').click()
  await flow.locator('.primary').click()
  await flow.getByRole('button', { name: /Stop tapping/ }).click()
  await expect(page.getByTestId('placement-result')).toContainText('No words selected')
  await expect(flow.getByRole('progressbar')).toHaveCount(0)
  await expect(flow.locator('.primary')).toHaveText('Edit selection')
  await flow.getByRole('link', { name: 'Discard and exit' }).click()
  await expect(page.locator('.welcome')).toBeVisible()
  expect(await page.evaluate(() => sessionStorage.getItem('huiyi.placement.v1'))).toBeNull()
  expect((await cueKeys(page)).join('\n')).toContain('w:' + word + '|')
  expect(await savedEvents(page)).toHaveLength(1)
  await page.context().close()
})

for (const [language, position] of [['zh', 'over'], ['zh-pinyin', 'over'], ['zh-pinyin', 'under']]) {
  test('editable placement in ' + language + ' ' + position, async ({ browser }) => {
    const page = await open(browser, { width: 320, colorScheme: 'dark', hash: '#/placement',
      storage: { 'huiyi.language': language, 'huiyi.pinyin-position': position } })
    const flow = page.getByTestId('placement')
    await flow.locator('.primary').click()
    await flow.locator('.word-toggle').first().click()
    await flow.locator('.word-toggle').nth(1).click()
    await flow.locator('.primary').click()
    await flow.getByRole('button', { name: '停止点选' }).click()
    await flow.getByRole('button', { name: '先快速检查' }).click()
    await flow.locator('.choice').first().click()
    await expect(flow.getByRole('button', { name: '修改选词', exact: true })).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
    await flow.getByRole('button', { name: '上一步', exact: true }).press('Enter')
    await expect(flow.locator('[aria-pressed=true]')).toHaveCount(1)
    await flow.locator('[aria-pressed=true]').click()
    await flow.locator('.choice').first().click()
    await expect(flow.getByRole('heading', { name: '检查结果' })).toBeVisible()
    const disclosure = flow.locator('.check-review summary')
    if (await disclosure.count()) await disclosure.press('Enter')
    await expect(flow.getByRole('link', { name: /完整词条/ })).toHaveCount(2)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
    await page.context().close()
  })
}

for (const revealed of [false, true]) {
  test('placement respects a paused lesson ' + (revealed ? 'after' : 'before') + ' reveal', async ({ browser }) => {
    const page = await open(browser, { width: 1280 })
    // This seed samples 的, the first lesson, on the first screen.
    await page.clock.setFixedTime(new Date('2026-12-18T09:00:00.022Z'))
    await pressAndSettle(page.locator('.cta'))
    const card = page.getByTestId('lesson-card')
    await expect(card.locator('.hanzi-large')).toHaveText('的')
    if (revealed) await card.locator('.primary').click()
    await page.locator('nav a[href="#/placement"]').click()
    const flow = page.getByTestId('placement')
    await flow.locator('.primary').click()
    await flow.getByRole('button', { name: '的', exact: true }).click()
    await flow.locator('.primary').click()
    await flow.getByRole('button', { name: /Stop tapping/ }).click()
    await flow.getByRole('button', { name: 'Quick check first' }).click()
    await expect(page.getByTestId('placement-check')).toBeVisible()
    await pressAndSettle(page.getByTestId('resume-session'))
    if (revealed) await card.locator('.good').click()
    else {
      await card.locator('.primary').click()
      await expect(card.locator('.good')).toHaveCount(0)
      await card.getByRole('button', { name: 'Continue' }).click()
    }
    await expect.poll(async () => (await savedEvents(page)).length).toBeGreaterThan(0)
    const [event] = await savedEvents(page)
    expect(event.recognition).toBe(revealed ? 'read_correct' : 'not_yet')
    await page.context().close()
  })
}

for (const mixed of [true, false]) {
  test('placement results with paused practice and ' + (mixed ? 'mixed answers' : 'all misses'), async ({ browser }) => {
    const page = await open(browser, { width: 1280 })
    await pressAndSettle(page.locator('.cta'))
    const bar = page.getByRole('progressbar')
    await expect(bar).toBeVisible()
    const track = await bar.boundingBox()
    const original = await page.locator('.progress-count').textContent()
    await page.locator('nav a[href="#/placement"]').click()
    const flow = page.getByTestId('placement')
    const warning = flow.getByText(/will end your current practice session/)
    await expect(warning).toHaveCount(0)
    await flow.locator('.primary').click()
    for (let i = 0; i < 4; i++) await flow.locator('.word-toggle').nth(i).click()
    await flow.locator('.primary').click()
    await flow.getByRole('button', { name: /Stop tapping/ }).click()
    await flow.getByRole('button', { name: 'Quick check first' }).click()
    await expect(bar).toHaveAttribute('aria-valuemax', '4')
    const checkTrack = await bar.boundingBox()
    expect(checkTrack!.x).toBeCloseTo(track!.x, 0)
    expect(checkTrack!.y).toBeCloseTo(track!.y, 0)
    const words: { simplified: string; display: string; meaning: string }[] =
      lessonWords()
    for (let i = 0; i < 4; i++) {
      const text = await flow.locator('.hanzi-large').textContent()
      const correct = words.find(w => w.simplified === text)!.display
      const options = await flow.locator('.choice-label').allTextContents()
      await flow.locator('.choice').nth(options.findIndex(o => (o === correct) === (mixed && i > 0))).click()
    }
    await expect(page.locator('.progress-count')).toHaveText('4 / 4 · Quick check')
    await expect(page.getByTestId('resume-session')).not.toContainText('/')
    await expect(warning).toHaveCount(mixed ? 1 : 0)
    const rows = flow.locator('.check-answer')
    await expect(rows).toHaveCount(mixed ? 1 : 4)
    if (mixed) {
      await expect(flow).toContainText('You can skip 3 lessons')
      const missed = await rows.locator('.check-word').textContent()
      const entry = words.find(w => w.simplified === missed)!
      await expect(rows.locator('.check-meaning')).toHaveText(entry.meaning)
      await expect(rows.locator('strong')).toContainText(entry.display)
      const exposures = async () => (await cueKeys(page)).filter(key => key.startsWith('p:result:w:')).length
      expect(await exposures()).toBe(1)
      await rows.getByRole('link', { name: 'View full entry for ' + missed }).press('Enter')
      await expect.poll(() => previews(page)).toContain(missed)
      await page.goBack()
      await expect(flow).toContainText('You can skip 3 lessons')
      await flow.locator('.check-review summary').press('Enter')
      await expect(rows).toHaveCount(4)
      expect(await exposures()).toBe(4)
    } else {
      await expect(flow.locator('.primary')).toHaveText('Resume practice')
      await flow.locator('.primary').click()
      await expect(page.locator('.progress-count')).toHaveText(original!)
    }
    await page.context().close()
  })
}
