# Hosting

HUIYI runs on Cloudflare at `learn.projecthui.com`, as one Worker described in
`web/wrangler.jsonc`:

- **The app** is files. Cloudflare serves them without running any of our code.
- **`/api/feedback`** runs `web/server/worker.ts`, the receiver for
  [Send feedback](feedback.md).
- **Once a day**, just after midnight UTC, the same Worker deletes feedback
  older than 12 months and emails the owner if any arrived that day.
- **Feedback** is kept in a D1 database, `huiyi-feedback`. The test copy
  writes to another one, `huiyi-feedback-preview`.

**Merging never publishes.** The word data and audio are not in Git, so the app
is built on the owner's computer and uploaded with Wrangler, Cloudflare's
command-line tool. Publishing is a separate decision each time.

## Publishing a version

From `web/`, on a clean `main`, with the word data and clips built:

```bash
npm run build:site                  # the app, with feedback on
npm run try-site                    # uploads a test copy of that build
npm run check-site -- https://TEST-ADDRESS dist-test
```

The test copy is a project of its own, `learn-huiyi-test`, with its own address
and feedback database. Anyone with the address can open it, and it asks search
engines not to list it. Try it on a phone: play a word, open it without a
connection, send feedback. Then publish the same `dist`:

```bash
npx wrangler@4 deploy --env=""
npm run check-site -- https://learn.projecthui.com dist --every-clip
```

Tag the commit with the version in `web/package.json`. To go back, build and
deploy the earlier tag ([what happens on learners' devices](offline.md)).

## Settings kept in Cloudflare

These are not in the repository:

- the settings that must stay off so that pages arrive unchanged
  ([list](offline.md#what-the-host-must-do));
- **Always Use HTTPS**, on. Without it the site also opens at a plain `http://`
  address, where it cannot work offline and keeps separate progress;
- **Continuous script monitoring**, off (Security → Settings). When on, some
  visitors' browsers send reports about the page's files to Cloudflare;
- the rate rule for feedback ([values](feedback.md#the-receiver));
- the secret `ALERT_TO`, the address the daily email goes to. It must be
  verified under Email Routing. Set it with
  `npx wrangler@4 secret put ALERT_TO --env=""`;
- the forwarding of `info@projecthui.com`, the contact address on the privacy
  page.

Request logs are off in `wrangler.jsonc`, because they would hold visitors'
addresses.
