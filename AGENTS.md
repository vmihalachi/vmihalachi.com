# vmihalachi.com

Static portfolio built with Vite+ and Node 24 (`.nvmrc`). Before copy changes read
`PRODUCT.md` for audience, voice and permitted facts. Use specific, restrained
first-person copy. Never invent credentials, projects or claims.

## Skills

Read the matching `.agents/skills/<name>/SKILL.md` even without automatic discovery.

- `edit-copy` for visible text, labels, metadata and translations.
- `add-project` for project cards, localized copy, art and colors.

## Commands

```sh
npm install
npm run dev
npm run check    # format, lint, types, CSP, i18n, build and site checks
npm run csp:fix  # after any change to the inline head script
npm run build    # dist/
npm run preview
```

Run `npm run check` before finishing. CI and the source/content Stop hook run it too.
Fix failures. There is no test suite. Skip `vp test`. Pre-commit runs `vp staged`
with `vp check --fix`.

`npm run site-check` checks `dist/` for media queries, type and template styling.
Never edit the shared `scripts/site-check.mjs` here. Fix design first. A deliberate
exception needs a `why` in `site-check.json` naming the drawing or documented choice.

## Architecture

Read the relevant section of [site implementation](docs/site.md) for rendering,
counters, animation sequences, responsive breakpoints, assets and fonts.

- `index.html` and `404.html` share `{{ key }}` placeholders across English (`/`,
  x-default), Italian (`/it/`) and Romanian (`/ro/`). Put all visible text in
  `src/i18n/{en,it,ro}.json`. HTML is inserted as written. Change markup once in
  the template. New languages need `languages.json` and a matching strings file.
- `scripts/i18n.mjs` renders both templates and the sitemap. Keep identical keys,
  no unused strings, and the same English IDs across locales. Match nav links to
  section IDs. Accessible names must include visible text verbatim. Keep all three
  description tags on `{{ meta.description }}`.
- Preserve `src/main.js` counter IDs and current no-JS fallbacks. Start art on entry,
  reset after full exit and keep reduced-motion and no-JS states still.
- Pushes to `main` deploy to Cloudflare Workers. Same-repo PRs get previews
  except Dependabot. See [deployment details](docs/site.md#deployment).

## Conventions and gotchas

- In `src/style.css` use `:root` tokens. Minimum type is 16px outside art
  (`--text-small`), 14px inside, `--text-body` (1.1rem) for running copy.
  Use color for hierarchy and preserve 4.5:1 contrast, including under the
  translucent menu. Use `--accent-text` for text.
- No scroll reveals, eyebrow labels, numbering or section marks above headings.
  Only “click.” in Work gets an accent. Other headings have one color and no
  emphasis spans or `<em>`. Preserve Safari 15 in `build.cssTarget` for older iPhones.
- Use `target="_blank" rel="noopener noreferrer"` for external links.
- Any inline `<head>` script edit, even whitespace, requires `npm run csp:fix`.
  Add new external origins to the CSP in `public/_headers`.
- Keep HSTS `max-age` ≥ one year, `includeSubDomains` and `preload`. All subdomains
  need valid HTTPS from day one. See [preload status and removal](docs/site.md#hsts-preload).

## Finding code

Read known files directly. Use `rg` or `git grep` for symbols. Outline large files
then read ranges (`grep -nE '^/\* |^\.[a-z-]+ \{' src/style.css`). The hook blocks
whole reads over 600 lines.

## Vite+

Run `vp install` after pulling. `vp <name>` runs built-ins, `vp run <name>` runs
package scripts. `vp check` skips CSP, i18n and site checks. Import from `vite-plus`
only for Vite/Vitest APIs. See `node_modules/vite-plus/docs` or the
[Vite+ guide](https://viteplus.dev/guide/).

## Sessions

One task per session. Start fresh for unrelated work and hand off follow-ups.
Use `jbcontext search` for unknown locations where available, then `context-explorer`
for unresolved discovery. Use `/compact` at milestones in long sessions.
