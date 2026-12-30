// Prevention: whatever a component shows is recorded with `useShownRecord`, so
// it is recorded again on leaving. A `remember*` call anywhere else must be one
// of the exceptions below (docs/learning-design.md, "Independent reading checks").
import { expect, test } from 'vitest'

const SOURCES = import.meta.glob<string>('./*.tsx', { query: '?raw', import: 'default', eager: true })
const CALL = /\bremember(Examples|Words|Clues|Previews|Character|Reference|Readings|Reveal|Check|Definitions|Shown)?\b\(/

/** Line by line. Add one only for something that is not on screen at that moment. */
const ALLOWED: Record<string, string[]> = {
  // Marks an answer as seen before it is displayed, as the learner asks for it.
  // The card that then shows it records it with useShownRecord.
  'App.tsx': [
    "rememberReveal(data, { word, shows: 'reading' })",
    "onReveal={() => rememberReveal(data, { word: data.words.get(item.word)!, shows: 'reading' })}",
    "<ChoiceCard data={data} checkPreview={checkPreview} onReveal={({ character, pinyin }) => rememberReveal(data, { character, pinyin })} makeQuestion={() => choiceQuestion(practiceState, data, item.character, item.pinyin)} onDone={onDone} />",
    "<MeaningCard checkPreview={checkPreview} onReveal={() => rememberReveal(data, { word: data.words.get(item.word)!, shows: 'meaning' })} word={data.words.get(item.word)!} data={data} onDone={onDone} />",
  ],
  // Not about pronunciation: the search text and the keyboard layout last used.
  'pages.tsx': ['useEffect(() => remember(text), [text, remember])'],
  'controls.tsx': ['remember(layout)'],
}

/** Helpers that only pass on to a `remember*`; their own callers are checked. */
const HELPERS = ['rememberShown', 'rememberDefinitions', 'rememberReference']

/** The source without the whole of each `opening(...)` call or `function name` body. */
function without(source: string, opening: RegExp, open: string, close: string): string {
  for (let found = opening.exec(source); found; found = opening.exec(source)) {
    let end = source.indexOf(open, found.index + found[0].length - 1)
    for (let depth = 0; end < source.length; end++) {
      if (source[end] === open) depth++
      if (source[end] === close && --depth === 0) break
    }
    source = source.slice(0, found.index) + source.slice(end + 1)
  }
  return source
}

function unrecorded(source: string): string[] {
  let rest = without(source, /useShownRecord\(/, '(', ')')
  for (const name of HELPERS) rest = without(rest, new RegExp(`(export )?function ${name}\\(.*\\{\\n`), '{', '}')
  return rest.split('\n').map(line => line.trim()).filter(line => CALL.test(line) && !line.startsWith('//') && !line.startsWith('*'))
}

test('a component records what it shows only through useShownRecord', () => {
  expect(Object.keys(SOURCES)).toContain('./cards.tsx')
  const found = Object.fromEntries(Object.entries(SOURCES)
    .map(([path, source]) => [path.slice(2), unrecorded(source).filter(line => !ALLOWED[path.slice(2)]?.includes(line))])
    .filter(([, lines]) => lines.length))
  expect(found).toEqual({})
})

test('the check notices a record made once', () => {
  expect(unrecorded('useEffect(() => {\n  rememberPreviews(data, [word])\n}, [word])')).toEqual(['rememberPreviews(data, [word])'])
  expect(unrecorded('useShownRecord(name, () => rememberPreviews(data, [word]))')).toEqual([])
})
