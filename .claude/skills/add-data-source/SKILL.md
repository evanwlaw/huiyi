---
name: add-data-source
description: Checklist for adding a new data source to the HUIYI pipeline. Use when adding or updating any dataset, dictionary, audio set, or word list.
---
1. Find the license on the source's own site. Quote it to me and stop if it's unclear or non-commercial-only.
2. Pin a version (commit hash, release, or recorded date).
3. Add the download to pipeline/download.py and record URL, date, SHA-256 in sources.json.
4. Note what attribution is required (author, ID, link) and keep those fields in the parsed data.
5. Add the source to the README "Data sources" table and to data/build/LICENSE if it affects built data.
6. Write a parse test using real characters (们 长 行).