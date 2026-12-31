# Opening without a connection

A learner on the subway opens HUIYI and studies as usual. After one complete
visit online the browser keeps the whole app on the device: the page, its
code, fonts and pictures, the lesson data and the license texts, about 5 MB.
Answers were already saved on the device.

This uses a service worker, a script the browser runs beside the page that can
answer the page's requests from stored files. It is `web/src/offline/sw.ts`,
written by hand with no added library. It works only in a build, not in the
development server.

## One version at a time

New code with old lesson data could ask about the wrong reading. Two things
rule that out:

- **The address holds the content.** A build keeps its lesson data at
  `data/<hash>/`, and its code asks for exactly that folder.
- **All or nothing.** The build writes a list of every file with its SHA-256
  hash into `sw.js`. The worker downloads them all into a new copy and checks
  each one. Only when every file is there and right does it start answering
  from that copy. Unchanged files come from the previous copy.

If one file is missing or wrong, or the connection drops, the version in use
stays. What has arrived is kept, so the next attempt fetches only the rest.

## How a new version reaches the learner

The app looks for a new version when it opens, when the learner comes back to
the tab or the connection returns (at most every 10 minutes), and every hour in
a tab left visible. The new version downloads in the background. A page
that is already open goes on with its own code and data, which are in memory.
It changes in one of three ways:

| Situation | What happens |
|---|---|
| The learner opens or reloads HUIYI | The new version opens |
| The tab stays open | A bar on any page says a new version is ready, with **Update**. It never shows during a session, including a paused one, or while answers are unsaved. It appears only as a page opens or on returning to the tab, so it moves nothing under a finger |
| The tab is never closed or updated | The page reloads itself while the tab is hidden, if there is no session, unsaved answer, open dialog, Quick Check or import. It tries once per version |

A learner in the middle of a card is never interrupted. Progress is in
IndexedDB, which the worker never opens.

The worker also keeps the version that was in use before the current one, for
tabs still open on it. If an older version is published again, that is the one
kept next time, not the copy made last.

## What is not kept

- **Feedback** and anything else under `/api/` always goes to the server.
- **Audio clips** are kept only once played. Each played clip is then fetched
  whole, normally from the browser's own cache. The worker also answers a
  request for part of a clip itself: Safari asks for parts, and Cloudflare Pages
  [answers with the whole file](https://developers.cloudflare.com/pages/configuration/serving-pages/).

**A clip's file name must contain a hash of its content.** A kept clip is never
checked again, so a corrected recording under the old name would never reach a
learner who had played it. `pipeline/clips.py` makes the names, and
`pipeline/audio.py` refuses a folder in which one does not match.

## When storage is full or refused

The app works online as before. The worker first checks that the copy fits with
5 MB to spare for progress. If space runs out during a download, the partial
copy is deleted. Private windows and some browsers refuse storage altogether;
About then says HUIYI needs a connection. Browsers may clear a site's storage
after weeks without a visit. Safari does so after seven days of browser use
without one, progress included, unless the site is on the Home Screen, so
downloading progress still matters.

## Turning it off for everyone

Build with `VITE_OFFLINE=off` and publish that build at the same address. Its
`sw.js` deletes every copy on a learner's device and removes itself at the next
check. Pages still open then stop saying that they open without a connection.
Progress is not touched. **Do not simply delete `sw.js`:** devices would
go on using their old copy.

A device reached this way needs a connection to open the app again. To turn
offline use on again, publish an ordinary build.

## What the host must do

- Serve over HTTPS, and answer a missing file with status 404. Cloudflare Pages
  does this only if there is a `404.html`; without one it answers with the
  app's page. The build writes one.
- Not cache `sw.js` or the page itself. The build writes a `_headers` file that
  says so, and lets files under `assets/` and `data/` be cached for a year.
- **Send every file unchanged, the page above all.** The worker refuses a page
  with even one added script. The app would then work online, never open without
  a connection, and show no error. Only About would say it needs a connection.

Cloudflare can change pages on their way out. The build asks it not to, with
`Cache-Control: no-transform` on the page, which
[prevents changes by supported features](https://developers.cloudflare.com/rules/configuration-rules/response-body-inspection/).
Do not rely on that alone. Keep these off for the app's address:

| Setting | What it does to the page |
|---|---|
| [Web Analytics](https://developers.cloudflare.com/pages/how-to/web-analytics/), in the Pages project's Metrics and for the domain | Adds a script |
| [Email Address Obfuscation](https://developers.cloudflare.com/waf/tools/scrape-shield/email-address-obfuscation/), on by default | Replaces email addresses and adds a script |
| [Bot Fight Mode](https://developers.cloudflare.com/cloudflare-challenges/challenge-types/javascript-detections/) and JavaScript Detections | Adds a script. With Bot Fight Mode on, JavaScript Detections cannot be turned off |
| [Rocket Loader](https://developers.cloudflare.com/speed/optimization/content/rocket-loader/) | Changes how scripts load |
| [Zaraz](https://developers.cloudflare.com/zaraz/advanced/load-zaraz-manually/), its Auto-inject script | Adds a script |
| Automatic HTTPS Rewrites, Cloudflare Fonts, Replace insecure JavaScript libraries, AI Labyrinth, Always Online | Rewrite links or add content where they apply |

**After every publish**, check the public address from `web/`:

```bash
npm run check-site -- https://ADDRESS dist
```

It fetches the page, `sw.js` and every file on its list, and reports any wrong
status, content or header, the security headers included, a missing file not answered with 404, and a published
version that is not the one in `dist`. It exits 1 if anything is wrong.

Clips are not on that list, because a device keeps only those it has played.
The check asks for every clip named in `audio/manifest.json` and compares its
size with `dist`, then downloads and compares 20 of them. It prints how many it
found and compared. `--every-clip` at the end of the command downloads all of
them, about 48 MB.

## Security headers

A header is a line the host sends with a file, and the browser obeys it. The
build writes these into `_headers` for every file (`web/scripts/headers.ts`).

| Header | What it does |
|---|---|
| `Content-Security-Policy` | The page may load and contact only its own address, so a script that got into it could not run or send anything elsewhere. |
| its `frame-ancestors 'none'` | No other site can show HUIYI inside its own page and trick a learner into pressing something. |
| `X-Content-Type-Options: nosniff` | The browser believes the type the host gives a file and never guesses that a text or picture is a script. |
| `Referrer-Policy: no-referrer` | A site opened from a link in HUIYI is not told where the learner came from. |
| `Permissions-Policy` | The camera, microphone, location, payments and other things HUIYI never uses are off, even for HUIYI's own code. |

`index.html` has one small script inside it, which sets the theme before
anything is drawn. The policy allows exactly that text by its hash, worked out by
the build, and no other script inside the page. A page with a changed script
would open without its theme until the app starts.

The copy on the device keeps these headers, so they hold without a connection.
Changing them makes a new version. Cloudflare Pages does not apply `_headers` to
[answers from Functions](https://developers.cloudflare.com/pages/configuration/headers/),
so the feedback receiver sets its own; it only ever answers with JSON.

A new feature that loads from another address, or puts a script or style into
the page as text, is refused until the policy allows it. `npm run dev` does not
send the headers. `vite preview` and the browser tests do, and
`web/e2e/security.spec.ts` uses each part of the app and fails if anything is refused.

## Limits

- Tested in Chromium and WebKit on a computer, with a small server that can be
  stopped, not on a phone or on Cloudflare.
- A tab two versions behind may fail to load a picture it had not shown yet.
  Its code and data are in memory and go on working.
- After offline use is switched off and on again, Chromium is slow to make the
  new copy while a tab from before is still open. The app works online
  meanwhile, and closing the old tab ends the wait.
- The first complete visit needs a connection until everything has arrived.
  About says when HUIYI can be opened without one.
