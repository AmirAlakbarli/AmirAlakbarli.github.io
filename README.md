# amiralakbarli.github.io

Personal website of **Amir Alakbarli**, AI Engineer (computer vision, geospatial AI, LLM/VLM systems).

**Live:** https://amiralakbarli.github.io/

A single static page: plain HTML, CSS and JavaScript. There is no framework, no build step and no tracking. GitHub Pages serves the `main` branch as-is.

## Structure

```
index.html                  All page content (sections: hero, about, work, experience,
                            skills, publications, education & awards, contact)
404.html                    "Page not found" page
assets/css/style.css        Design tokens (light/dark themes), layout and components
assets/js/main.js           Theme toggle, mobile menu, active nav, reveal-on-scroll,
                            copy-email button, Baku local time
assets/js/viewer.js         Hero illustration: procedurally generated satellite-style
                            tile with a water mask and field boxes
assets/img/                 Portrait, avatar, Open Graph image, app icons
assets/fonts/               Self-hosted Inter, Instrument Serif, JetBrains Mono (latin)
assets/Amir_Alakbarli_Resume.pdf
favicon.svg, favicon-32.png, apple-touch-icon.png, site.webmanifest
robots.txt, sitemap.xml, .nojekyll
```

## Updating the site

| Change | What to edit |
|---|---|
| Text, roles, projects, awards | `index.html`. Each section has a comment header, e.g. `<!-- ============ Experience ============ -->` |
| Resume PDF | Replace `assets/Amir_Alakbarli_Resume.pdf` and keep the same file name |
| Photo | Replace `assets/img/amir-alakbarli-480/720.{webp,jpg}` (4:5) and `amir-avatar-256.{webp,jpg}` (square) |
| Colors and fonts | Tokens at the top of `assets/css/style.css` (`:root` for light, `[data-theme="dark"]` for dark) |
| Social preview image | `assets/img/og-image.png` (1200×630) |
| Search engines | Update `<lastmod>` in `sitemap.xml` after big changes |

## Preview locally

```bash
python -m http.server 8000
# open http://localhost:8000
```

## Deploy

Commit and push to `main`. GitHub Pages publishes the update within a minute or two.

## Credits

Fonts: [Inter](https://rsms.me/inter/), [Instrument Serif](https://github.com/Instrument/instrument-serif) and [JetBrains Mono](https://www.jetbrains.com/lp/mono/), all under the SIL Open Font License. Icons are drawn in the style of [Lucide](https://lucide.dev) (ISC). The GitHub and LinkedIn marks come from [Simple Icons](https://simpleicons.org) (CC0).

Content © Amir Alakbarli. All rights reserved.
