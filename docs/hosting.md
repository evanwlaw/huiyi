# Hosting

HUIYI runs on Cloudflare at `learn.projecthui.com`, as one Worker described in
`web/wrangler.jsonc`:

- **The app** is files. Cloudflare serves them without running any of our code.
- **`/api/feedback`** runs `web/server/worker.ts`, the receiver for
  [Send feedback](feedback.md).
- **Once a day** the same Worker deletes feedback older than 12 months.
- **Feedback** is kept in a D1 database, `huiyi-feedback`. Test copies write to
  another one, `huiyi-feedback-preview`.

**Merging never publishes.** The word data and audio are not in Git, so the app
is built on the owner's computer and uploaded with Wrangler, Cloudflare's
command-line tool. Publishing is a separate decision each time.

## Publishing a version

From `web/`, on a clean `main`, with the word data and clips built:

```bash
npm run build:site                                     # the app, with feedback on
npx wrangler@4 preview --name try                      # a test copy, at an address it prints
npm run check-site -- https://TEST-ADDRESS dist        # it arrived unchanged
```

Try the test copy on a phone: play a word, open it without a connection, send
feedback. Anyone with its address can open it. Then, from the same `dist`:

```bash
npx wrangler@4 deploy
npm run check-site -- https://learn.projecthui.com dist
```

Tag the commit with the version in `web/package.json`. To go back, build and
deploy the earlier tag ([what happens on learners' devices](offline.md)).

## Settings kept in Cloudflare

These are not in the repository:

- the settings that must stay off so that pages arrive unchanged
  ([list](offline.md#what-the-host-must-do));
- the rate rule for feedback ([values](feedback.md#the-receiver));
- the forwarding of `info@projecthui.com`, the contact address on the privacy
  page.

Request logs are off in `wrangler.jsonc`, because they would hold visitors'
addresses.
