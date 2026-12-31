// Marking words as known by ear, and opening the app with only some lessons.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, type BrowserContext, type Page } from '@playwright/test'
import { settle } from './heard.ts'

/** A generated file as the app serves it. Read from disk: a response is gone if the page leaves while it is being read. */
export const generated = <T>(name: string) => JSON.parse(readFileSync(join(process.env.HUIYI_DATA ?? '../data/build/mvp', name), 'utf-8')) as T

/** The marking page's groups, in its order. */
export const GROUPS = generated<{ groups: string[] }>('spoken_senses.json').groups

const LABEL = { use: 'I use it', understand: 'I understand it', sounds: 'Sounds familiar', new: 'New to me' }

export const row = (page: Page, word: string) => page.locator(`[data-testid="familiar-word"][data-word="${word}"]`)

/** Answers about words on the marking page, then goes Home. */
export async function mark(page: Page, group: string, answers: Record<string, keyof typeof LABEL>) {
  await page.goto('/#/familiar?group=' + (GROUPS.indexOf(group) + 1))
  // A group ignores presses for a moment after it appears (the second tap of a
  // double tap), so the wait starts once it is there.
  await expect(row(page, Object.keys(answers)[0])).toBeVisible()
  await settle(page)
  for (const [word, answer] of Object.entries(answers)) {
    await row(page, word).getByRole('button', { name: LABEL[answer], exact: true }).click()
    await expect(row(page, word)).toContainText('Saved · ' + LABEL[answer])
  }
  await page.goto('/#/')
}

/**
 * Only these lessons, so a chosen one is taught at once. The app checks its
 * word list against the course, so the lesson marks of absent lessons go too.
 */
export async function onlyLessons(context: BrowserContext, lessons: string[]) {
  const all = generated<{ word: string }[]>('lessons.json').filter(each => lessons.includes(each.word))
  const pack = generated<{ senses: { ref: string[]; lesson?: boolean }[] }>('spoken_senses.json')
  const senses = pack.senses.map(sense => lessons.includes(sense.ref[1]) ? sense : { ...sense, lesson: undefined })
  await context.route('**/lessons.json', route => route.fulfill({ json: all }))
  await context.route('**/spoken_senses.json', route => route.fulfill({ json: { ...pack, senses } }))
}
