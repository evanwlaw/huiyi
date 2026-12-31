# HUIYI<br><sub><sub>回忆 → 会意 · from remembering to understanding</sub></sub>

<p align="center">
  <img src="huiyi_demo.png" width="70%" alt="A HUIYI lesson for 学习 (xuéxí, to learn; to study). It highlights the new character 习, shows other words that use it, and asks “How did you read it?” with Missed and Got it buttons.">
</p>

A full-stack Chinese learning platform built for heritage speakers.

Inspired by 回忆 (remembering) and 会意 (understanding), HUIYI helps heritage speakers build upon their existing familiarity with Chinese to develop stronger literacy, comprehension, and conversational fluency.

## Data pipeline

```mermaid
flowchart LR
    A["Download<br/>raw source files"] --> B["Parse<br/>one parser per source"]
    B --> C["Merge<br/>one record per character"]
    C --> D["Algorithms<br/>phonetic families, lookalikes"]
    D --> E["Build<br/>JSON in data/build/"]
    E --> F["App<br/>API + web"]
```

## Running the app locally

The browser app lives in `web/` and needs Python 3.12 and Node.js.
Progress is stored in your browser.

```bash
source .venv/bin/activate
python -m pipeline.build     # the export, into data/build/
python -m pipeline.mvp       # the app's lesson data, into data/build/mvp/
cd web && npm install && npm run dev
```

Then open the address Vite prints (usually http://localhost:5173).

Play buttons appear only if the pronunciation clips are built, before
`npm run dev`. This needs [ffmpeg](https://ffmpeg.org) and about 170 MB:

```bash
python -m pipeline.download  # adds audio-cmn's recordings to data/raw/, skips what is there
python -m pipeline.clips     # the clips, into data/build/mvp/audio/ (about 2 minutes)
```

Tests: `pytest` for the pipeline. In `web/`, `npm test` runs the learning
logic tests and `npm run e2e` runs the browser tests; the first time, run
`npx playwright install chromium`. `npm run e2e:webkit` runs them in
WebKit, Safari's engine (first run `npx playwright install webkit`),
`npm run e2e:store` tests the progress storage, moving earlier
progress to it and imports, in both, and
`npm run ui-pinyin` checks the interface's pinyin against the dictionary.

GitHub Actions runs `pytest`, `npm test`, the TypeScript check and the storage
tests on every pull request. It does not run the other browser tests, which need
the generated lesson data.

Evaluations, each described in the [learning
design](docs/learning-design.md):

| Command | What it measures |
|---|---|
| `python -m pipeline.evaluate_order` | Lesson order against character-frequency order |
| `python -m pipeline.evaluate_lookalikes` | Lookalike ranking against hand-picked confusable pairs |
| `python -m pipeline.evaluate_families` | Agent-assisted judgments of sampled sound families (`sample` draws the sample) |
| `node scripts/simulate.ts` (in `web/`) | Daily review load for simulated learners |
| `node scripts/placement.ts` (in `web/`) | Placement for simulated learners with uneven knowledge |
| `npm run size` (in `web/`, after `npm run build`) | Download size against its budget |
| `npm run pilot -- FILES` (in `web/`) | Pilot figures from learners' progress files ([pilot guide](docs/pilot.md)) |
| `npm run learners` (in `web/`) | Whether simulated learners over 180 days lose an answer or get a wrong due date, with two devices, wrong clocks and skips |
| `npm run skips` (in `web/`) | Whether every character reading is still taught whichever words are skipped |
| `npm run phones -- FILE` (in `web/`) | Speed on emulated phones with a progress file |
| `npm run try-app -- FILE` (in `web/`) | The whole app on a copy of a progress file, in temporary browsers |
| `node scripts/compat.ts OLD_MVP` (in `web/`) | Whether progress from an earlier export replays against the current one |

## Documentation

| Guide | What it covers |
|---|---|
| [Learning design](docs/learning-design.md) | How placement, practice and spaced review work, and what counts as independent recall |
| [Data design](docs/data-design.md) | Source data, pronunciation rules, export formats and licensing questions |
| [Curriculum review](docs/curriculum-review.md) | Agent-assisted checks of opening lessons, character meanings and sound clues |
| [Interface](docs/interface.md) | Responsive layouts, language modes, keyboard navigation and accessibility |
| [Opening without a connection](docs/offline.md) | How the app is kept on the device, how new versions arrive and how to turn it off |
| [Send feedback](docs/feedback.md) | What a report contains, the receiver, its limits and how to turn it on |
| [Hosting](docs/hosting.md) | How a version is built, tried and published on Cloudflare |
| [Pilot guide](docs/pilot.md) | How a two-week test with learners would run. Not planned |
| [Roadmap](docs/roadmap.md) | Implementation status, open questions and release checks |

## License

- **Code** in this repository is licensed under the GNU Affero General Public
  License v3.0. See [LICENSE](LICENSE).
- **Generated word data** in `data/build/`, including the app's lesson files, is
  licensed as a whole under the [GNU GPL v3](data/build/GPL-3.0.txt), not the AGPL.
  Every source keeps its own credit, license and notice. See
  [data/build/LICENSE](data/build/LICENSE).
- **Pronunciation clips**, built from audio-cmn, stay under
  [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). They are not in this repository.
- **Raw source files** in `data/raw/` are not included in this repository.
  Run `python -m pipeline.download` to fetch them.

## Data sources

| Source | Used for | License |
|---|---|---|
| [CC-CEDICT](https://www.mdbg.net/chinese/dictionary?page=cedict) (published by MDBG) | Words, pinyin, definitions, simplified/traditional forms | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| [Make Me a Hanzi](https://github.com/skishore/makemeahanzi) `dictionary.txt` (commit `bddc96d`) | Character decomposition, radicals, etymology hints. The app's sound clues and lookalikes are derived from it | [LGPL-3.0-or-later](https://www.gnu.org/licenses/lgpl-3.0.html) |
| [HSK 3.0 word and character lists](https://github.com/elkmovie/hsk30) by Pleco Inc. (commit `7f3d4fd`), from the official standard GF0025-2021 (source: [www.chinesetest.cn](https://www.chinesetest.cn)) | Learning order: HSK level of each word and character, handwriting lists | [MIT](https://github.com/elkmovie/hsk30/blob/master/LICENSE), © 2021 Pleco Inc. See note below. |
| [Shiberu Chinese (Mandarin) Word Frequency List 2026](https://shiberu.app/chinese-frequency-list) by Shiberu | Word frequency, Simplified (mainland) | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| [Shiberu Traditional Chinese (Taiwan) Word Frequency List 2026](https://shiberu.app/traditional-chinese-frequency-list) by Shiberu | Word frequency, Traditional (Taiwan) | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| [Unihan database](https://www.unicode.org/reports/tr38/) (Unicode 18.0.0) `Unihan_Readings.txt`, by Unicode, Inc. | Character readings and how often each reading is used, to tell which reading a word uses (一个 → 个 gè) and to add readings CC-CEDICT lacks (钥 yào) | [Unicode License v3](https://www.unicode.org/license.txt) |
| [普通话异读词审音表](https://zh.wikisource.org/w/index.php?oldid=2550568) (1985), Wikisource transcription, revision 2550568 | The official mainland ruling on disputed readings: where it reads a character one way in every word (统读, e.g. 究 jiū), it settles disagreements about phrase pinyin | Public domain: an official government document, excluded from copyright by Article 5(1) of the PRC Copyright Law ([as marked on Wikisource](https://zh.wikisource.org/wiki/Template:PD-PRC-exempt)) |
| [g2pW](https://github.com/GitYCC/g2pW) pronunciation model ([YC-Chen/g2pW](https://huggingface.co/YC-Chen/g2pW), revision `fb4784f`, `G2PWModel-v2-onnx.zip`) with the [bert-base-chinese](https://huggingface.co/google-bert/bert-base-chinese) tokenizer (revision `8f23c25`) | A second opinion on the pinyin of phrases CC-CEDICT doesn't list (长时间 → cháng). Run separately; only its predictions are used, the model is not redistributed | [Apache-2.0](https://www.apache.org/licenses/LICENSE-2.0) (model weights, code and tokenizer). Training data: no stated license, see note below. |
| [audio-cmn](https://github.com/hugolpz/audio-cmn) (commit `3b48e38`): Audio-CMN (2015), Chen Wang, Yue Tan, Nicolas Vion, Hugo Pierre Lopez | Recordings of words (Yue Tan) and syllables (Chen Wang), trimmed, evened out in volume and joined into the app's clips | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |

Notes:
- MDBG does not allow scripted downloads of CC-CEDICT. Download
  `cedict_1_0_ts_utf-8_mdbg.txt.gz` by hand from the link above into `data/raw/`.
- Only Make Me a Hanzi's `dictionary.txt` is used. Its `graphics.txt` (stroke
  data) has a different license (Arphic Public License) and is not used.
- The HSK lists come from the Chinese Proficiency Grading Standards for
  International Chinese Language Education (GF0025-2021), published by the
  Ministry of Education of the People's Republic of China. Pleco Inc. OCR'd
  them from the official PDF and published them under the MIT license. The
  official standard itself has no stated license for its lists; only the
  word-to-level mapping is used here.
- The Shiberu lists are built from FineWeb-2, HPLT, CC-100, forum and Q&A
  collections (Zhihu, Baidu Tieba, Hupu, PTT, Dcard), OpenSubtitles and Chinese
  Wikipedia. Their full source credits are in
  [data/build/LICENSE](data/build/LICENSE).
- From Unihan only these reading fields are used: `kHanyuPinlu` (reading
  frequencies from the *Xiandai Hanyu Pinlu Cidian*), `kXHC1983` (readings in
  the *Xiandai Hanyu Cidian*), `kHanyuPinyin` (readings in the *Hanyu Da
  Zidian*) and `kMandarin` (most customary reading).
- The 审音表 is used as transcribed on Wikisource, pinned to one revision;
  the government's own copy is a scanned PDF. Only its 统读 ("one reading in
  every word") entries are applied automatically, and three that the 2016
  revision draft changes (荫, 粳, 剽) are sent to manual review instead.
- **g2pW's training data has an unresolved license question.** The weights
  and code are Apache-2.0, but the g2pW paper says the weights were trained
  on the authors' in-house MPB dataset, which has no published license (not
  verified for the exact checkpoint used here). Whether that affects using
  the model's predictions is unknown. **It must be resolved before public
  release: documenting the question does not establish permission.** g2pW's
  answers are only marked "unverified" or used as one of two agreeing
  opinions, and are kept in their own file (`data/raw/g2pw_readings.json`).
- g2pW runs only in its own environment (`requirements-g2pw.txt`, about
  2.3 GB with PyTorch): `python -m pipeline.predict_g2pw`. Nothing else in
  the pipeline imports it, and the API never does.
- g2pW follows Taiwan pronunciation (研究 yán jiù); HUIYI teaches mainland
  pronunciation, so a known Taiwan reading from g2pW is never preferred over
  the mainland one.
