# Site implementation

## Architecture

### Rendering and localization

`index.html` owns markup, navigation and SEO, including Open Graph, Twitter and
JSON-LD for Vlad, his apps and Laching. `404.html` is the localized error template.
Cloudflare serves the nearest error page.

`src/i18n/languages.json` lists code, name, path and `og:locale`, default first.
The Vite plugin `scripts/i18n.mjs` renders both pages per language, serves localized
routes in dev, and generates `sitemap.xml`. It supplies `{{ page.* }}` values for
`lang`, canonical URL, home path, Open Graph locale, `hreflang` and `.lang-switch`.
Preserve embedded HTML such as `<br />`, counter spans and the accent in `work.title`.

Both check and build enforce matching keys, resolved placeholders, used strings,
identical IDs per template and WCAG 2.5.3. Start the wordmark label with “VM”
and language labels with their codes.

### Counters and artwork

`src/main.js` fills `#year`, `#microsoft-experience` (from December 2019) and
`#professional-experience` (Microsoft years plus three). Keep fallback text current.

An `IntersectionObserver` adds `.is-visible` to `section:not(.hero)` and
`.interest-card` to start “click.” and the interest drawings. Never fade in sections.
The inline head script adds `.js` so animations can wait for entry. Without JS or
with reduced motion, show the still pose.

Play `.project-art` on entry and reset only when fully off screen. Reuse each
project's art and translate all text inside it.

- mybackhurts completes chair squats 6–10 using the landing page poses.
- Sunny from the character sheet says four lines and dozes off.
- Mister Pagliacci uses the menu bar line drawing. His panel drops open and he speaks.
- Open-source crates drop under the three app marks.

### Responsive CSS

Use `src/style.css` tokens. `--ink-soft` works on paper and project tints.
The translucent menu needs darker soft ink over the Work band. When a glyph
ends the bar, keep its panel notch clear of the rounded corner (`--say-corner`). Preserve
`--accent-text`, `prefers-reduced-motion` and the following narrow layouts.

| Width           | Behavior                                                                                                                    |
| --------------- | --------------------------------------------------------------------------------------------------------------------------- |
| 720px and below | Mobile layout. Keep Safari 15 in `vite.config.ts` to preserve `max-width` queries. Safari before 16.4 ignores range syntax. |
| 360–320px       | `clamp()` reduces menu padding and glyph width. Focus offset shrinks down to 300px. Keep two rows and full text size.       |
| Below 314px     | Allow up to three menu rows and raise `scroll-padding-top`.                                                                 |
| Below 312px     | Enable `&shy;` in the two long Italian headings, including “chiacchiere?”. Avoid premature splits above this width.         |

### Assets

`public/` passes through unchanged. Render `favicon-96.png` for Google Search and
`favicon.ico` at 16, 32 and 48px for older clients from `favicon.svg`. Keep `robots.txt`,
the manifest and Cloudflare's `_headers` (CSP, HSTS and caching).

`src/fonts.css` declares latin and latin-ext subsets in `public/fonts/`. Fraunces
and DM Mono come from Google Fonts, Atkinson Hyperlegible Next (OFL) from
`@fontsource/atkinson-hyperlegible-next`.

## Deployment

`.github/workflows/deploy.yml` runs `npm ci && npm run check && npm run build && npm run site-check`.
On `main`, `wrangler deploy` uses `wrangler.json` for the `vmihalachi-com` Worker
(static assets, `/it` redirects to `/it/`, nearest error page, no logs).
Same-repo PRs use `wrangler versions upload --preview-alias pr-<number>`.
Find the URL in the job summary. Dependabot lacks secrets and skips previews.

## HSTS preload

[Check preload status](https://hstspreload.org/?domain=vmihalachi.com) for the
28 November 2026 submission. Browser rollout can take months. Once active, HTTPS
applies on the first visit to every subdomain, including Signalio's `go.vmihalachi.com`.
Keep `Strict-Transport-Security` in `public/_headers` at one year or more with
`includeSubDomains` and `preload`. New subdomains need valid certificates from day one.
If removal is requested, drop `preload` first and then
[request removal](https://hstspreload.org/removal/). This also takes months.
