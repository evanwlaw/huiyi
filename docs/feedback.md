# Send feedback

A learner who sees wrong pinyin, or a button that does nothing, can say so
from the page where it happened. Reports are how mistakes in the word data
that no automatic check finds get noticed.

The app side is built and hidden until a build names a receiver. The receiver
is written and tested, but not deployed. Where reports are finally kept is
still to be decided.

## What the learner does

**Send feedback** is in the footer of every page, as a flag at the top of
practice and the Quick Check, and as **Report a problem with this entry** on
word and character entries. The learner picks what is wrong (the pinyin, the
meaning, the audio, something confusing, something broken, something else),
may add a comment, and sees a list of everything that will be sent. Nothing is
sent before **Send**.

If the report does not arrive, the dialog says it was not sent and keeps the
text, by page and word, for as long as the tab is open. The app never retries
by itself.

## What is sent

| Field | Example | Note |
|---|---|---|
| `kind` | `pinyin` | One of six |
| `comment` | Should be háng | Optional, up to 1,000 characters |
| `page` | `word` | The page's name. Never its address, which can hold a search |
| `word`, `pinyin`, `meaning` | 银行, yín háng, bank | Only what the screen shows |
| `language` | `en` | Interface language |
| `version` | `0.1.0+0e8bc8c` | Package version and commit, also at the end of About |

No progress, account, device or report identifier, address of the page or
browser description is attached. The list on screen is made from the same
object that is sent (`buildReport` in `web/src/feedback/report.ts`).

**An open question stays a question.** A reading question gives only its
characters. A character choice gives its word with ＿ for the missing
character. Opening the dialog records nothing, does not show the answer and
does not count as an attempt. A card that would move on by itself waits.

**Presses.** Mouse and touch presses are ignored for 600 ms after the dialog
opens or closes, and a held key acts once, so neither can use what appears
underneath. A second press on **Send** does nothing while a report is on its
way.

## The receiver

`web/functions/api/feedback.ts` is a Cloudflare Pages Function at
`/api/feedback`. It accepts a report only if all of this holds, and otherwise
stores nothing:

- a `POST` with JSON from the app's own origin;
- at most 6,000 bytes;
- only the fields above, each within its length.

It answers `201 {"stored": true}` only after the report is stored. The app
believes nothing else: a server without the receiver may answer any address
with a page and status 200.

**Storage** is behind one interface, `ReportStore`, with one method. Sending
reports somewhere else, such as an issue tracker, replaces that one object.
The version here writes a row to a D1 database (`web/functions/feedback.sql`):
the fields, the day it arrived and how many times. Equal reports on the same
day share a row, so a retry whose first answer was lost is not a second
report. No IP address, cookie, browser description or time of day is stored or
logged by the function.

**Limits on abuse.** The function accepts 300 different reports a day, so a
flood cannot fill the database; after that it answers 429 until the next day.
Someone can still use up a day's limit on purpose, and nothing stops that
completely. A rate limiting rule in Cloudflare slows it down. The free plan
allows one rule, counts over 10 seconds and blocks for 10 seconds
([availability](https://developers.cloudflare.com/waf/rate-limiting-rules/#availability)):

| Field | Value |
|---|---|
| If incoming requests match | URI Path equals `/api/feedback` |
| With the same | IP |
| When rate exceeds | 3 requests in 10 seconds |
| Then | Block, for 10 seconds |

A person sending or retrying a report stays far below this. One address can
still send about 3 reports every 10 to 20 seconds, so it can reach the day's
limit within the hour.
Cloudflare counts the addresses for that rule; the function never sees them
stored.

Comments are untrusted text. Anything that later displays them must show them
as text, never as HTML.

## Turning it on

1. Create a D1 database, run `feedback.sql` on it, and bind it to the Pages
   project as `FEEDBACK`. Without the binding the receiver answers 503.
2. Add the rate rule.
3. Build with `VITE_FEEDBACK_URL=/api/feedback`. Without it there is no
   feedback control in the app.
4. Say in the privacy text what is stored and for how long.

To turn it off, build without the variable, or remove the binding: the app
then says the report was not sent.

## Limits

- The learner's comment can still hold personal details. The dialog asks them
  not to add any; nothing checks.
- The function was tested with a stand-in store and with SQLite, which D1 is
  built on, not in Cloudflare.
- There is no keyboard shortcut, since the control is used rarely.
