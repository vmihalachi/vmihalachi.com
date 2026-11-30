---
name: edit-copy
description: Change, add, or translate visible text on vmihalachi.com (headings, paragraphs, links, labels, meta description, art captions) in English, Italian, and Romanian. Use for any copy edit, wording change, new text, or translation fix, so all three languages stay in sync and within PRODUCT.md.
---

# Edit copy

## 1. Read `PRODUCT.md` first

It sets the voice (first person, conversational, specific, and restrained) and the only
facts that may be stated about Vlad. Don't add credentials, clients, metrics, projects,
or details of his Microsoft work beyond the role and tenure. If a change needs a fact
that isn't there, ask.

## 2. Find the strings

Text lives in `src/i18n/en.json`, `it.json`, and `ro.json`, grouped by section (`hero`,
`work`, `project` for mybackhurts, `sunnysays`, `pagliacci`, `tools` for the open-source card, `interests`, `contact`, and so
on, plus `notFound` for the 404 page). `index.html` and `404.html` hold only
`{{ section.key }}` placeholders. Look up the placeholder in the template to see where a
string is used.

## 3. Change all three languages together

- Edit English, then write the Italian and Romanian versions so they read naturally in
  each language. Don't translate word for word. The other languages may be phrased
  differently, but they must say the same things.
- Keep the same inline HTML in each language: `<br />` line breaks and the `<span>`
  around "click." in `work.title` (its translation's last word). That is the page's one
  accent word, so don't add `<em>` or a highlighted `<span>` to other titles.
- Use each language's typography: curly apostrophes (’) in English and Italian, and
  Romanian `ș` and `ț` with a comma below (not `ş`/`ţ` with a cedilla).
- New text: add a placeholder to `index.html` and the same key to all three files. The
  build fails on a missing key, an extra key, or an unused string.
- Removed text: delete the key from all three files.

## 4. Special strings

- `work.experience` contains `<span id="professional-experience">` and
  `<span id="microsoft-experience">`. `main.js` fills them in, counting from December 2019
  (professional experience is that plus 3). Keep both IDs in every language and keep the
  numbers inside current, because they're what visitors without JS see.
- `meta.description` fills the meta, Open Graph, and Twitter descriptions. Keep it under
  about 155 characters.
- Art text appears inside the drawings, so keep it short enough to fit at its current size;
  never shrink the type to fit a longer line (see the type floor in `AGENTS.md`). That covers
  `project.artExercise`, Sunny's `line1` to `line4`, and `pagliacci.artLine` (his signature
  line, written in Italian and translated like the rest) and `pagliacci.artShh`.
  Sunny talks for a time proportional to the line's length, so keep its lines one short
  sentence.
- `nav.*` labels are short. Sections have no marks, eyebrows or caps labels above their
  headings, so don't add strings for them. Section IDs and anchors stay in English in
  every language.

## 5. Check it

Run `npm run check`. It builds the site and runs the site check on it (see `AGENTS.md`),
and it validates the i18n keys and that every language renders the same
element IDs. Then preview `/`, `/it/`, and `/ro/` for line breaks and overflow,
especially on mobile.
