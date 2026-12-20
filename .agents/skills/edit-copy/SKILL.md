---
name: edit-copy
description: Edit or translate any vmihalachi.com text, including metadata, labels and art, across English, Italian and Romanian within PRODUCT.md.
---

# Edit copy

## Voice and translations

`PRODUCT.md` defines Vlad's voice and permitted facts. Ask about missing facts.
Keep Microsoft details to role and tenure. Never invent credentials, clients, projects or metrics.

Use the same keys in `src/i18n/{en,it,ro}.json` and corresponding placeholders in `index.html`
or `404.html`. Remove obsolete keys everywhere. Preserve meaning, natural phrasing,
inline markup and line breaks across languages. Only the translated final word of `work.title`
gets the accent span. Use curly apostrophes in English and Italian and comma-below ș and ț in Romanian.

## Special strings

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

## Checks

Run `npm run check`. It builds the site and runs the site check on it (see `AGENTS.md`),
and it validates the i18n keys and that every language renders the same
element IDs. Then preview `/`, `/it/`, and `/ro/` for line breaks and overflow,
especially on mobile.
