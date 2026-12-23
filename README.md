# Krish — Equity Research Portfolio

A static portfolio site for equity research, built with [Astro](https://astro.build). Recruiters see the calls, returns vs benchmarks, and full report pages; visitors can play with each company's valuation model.

Everything marked **SAMPLE** is placeholder content — replace it before publishing.

## Stack

- Astro static site + MDX for report chapters
- Plain CSS with design tokens (`src/styles/tokens.css`, `src/styles/global.css`), per-company themes
- TypeScript for the valuation engine and portfolio math
- No backend, no database, no API keys in the browser

## Run locally

```sh
npm install
npm run dev      # dev server
npm run build    # static output in dist/
npm run preview  # preview the build
npm test         # valuation unit tests
```

## Deploy

Any static host works. Two easy options:

- **GitHub Pages**: set `site` in `astro.config.mjs` to your `https://<user>.github.io` URL, add a GitHub Action that runs `npm run build` and uploads `dist/` (or use `@astrojs/github-pages` / the official Pages starter workflow).
- **Vercel / Netlify**: import the repo, framework preset "Astro", done — no config needed.

## Price data

`.github/workflows/prices.yml` runs `scripts/fetch-prices.mjs` once per trading day. It pulls adjusted closes from Yahoo Finance's chart API (no key) and writes `src/data/prices.json`.

Conventions (documented in the script header):

- **Adjusted closes** — dividends reinvested, splits adjusted. Returns are closer to total returns than raw price returns.
- Entry price and publish date are locked in `meta.json` once set; losing calls stay visible.
- If a fetch fails, the last good `prices.json` is kept and the site still builds.

## Add a company

1. Create `src/content/companies/<TICKER>/` with:
   - `meta.json` — name, sector, rating (`Buy`/`Hold`/`Sell`), `publishDate`, `priceAtPublish`, `priceTarget`, `currency` (`USD`/`CAD`), `weight`, one-line `thesis`, `theme` (accent colours, `heroStyle`: `gradient|grid|waves|minimal`, `chartStyle`: `area|line|bars`), and optional `brief.thesisPoints`/`brief.risks` (max 3 each).
   - `chapters/*.mdx` — optional, reorderable via numeric filename prefixes (e.g. `01-why.mdx`). Chapters: Why it interests me, Business overview, Industry, Thesis, Financials, Valuation, Catalysts, Risks.
   - `summary.mdx` — optional condensed summary shown on both report and brief.
   - `model.json` — valuation model (see below).
2. Optionally set `priceSymbol` in `meta.json` for non-US listings (e.g. `"SHOP.TO"` for TSX); defaults to the folder name.
3. Build — pages, cards, chart series and TOC entries are generated automatically.

Available MDX components inside chapters/summary: `BigStat`, `PointCards`/`PointCard`, `ChartTakeaway`, `Timeline`/`TimelineItem`, `CompareTable`, `BullBaseBear`/`Scenario`, `PullQuote`, `Figure`. See `src/components/blocks/` and `src/lib/mdx-components.ts`.

## Valuation model

`model.json` drives the interactive valuation block on the report page (`src/components/Valuation.astro`, engine in `src/lib/valuation.ts`).

- `method: "dcf"` renders a 5-year FCFF DCF with WACC + Gordon-growth terminal value.
- `assumptions` are the published base case; `scenarios` (e.g. `bull`, `bear`) override individual fields. Other methods (DDM, sum-of-parts, NAV, comparables) plug into the same `runValuation`/`resolveAssumptions` interface.
- Visitors can edit assumptions in the browser — changes are temporary. "Reset to my assumptions" restores the published values; only `model.json` changes what ships.
- "Download Excel" exports a live-formula workbook (`src/lib/dcf-export.ts`).
- Unit tests: `npm test` (see `test/valuation.test.ts`).

## Pages

| Route | What |
|---|---|
| `/` | Portfolio home — blended return, per-currency returns, vs S&P 500 / S&P/TSX, best/worst, indexed chart, company cards |
| `/research/<TICKER>` | Full report — themed hero, price tracker, scroll chapters, sticky TOC, valuation module, sources |
| `/research/<TICKER>/brief` | Condensed report — rating, target, 3 thesis points, 3 risks, one chart, valuation snapshot |
| `/about` | About, projects, resume/contact links |

Footer disclaimer on every page: student research, not investment advice.

## Mobile & accessibility

- Responsive layouts collapse to single columns; tables scroll horizontally inside their containers.
- Skip-to-content link, `aria-current` on nav and chapter TOC, labelled SVG charts, `aria-live` on valuation outputs, `prefers-reduced-motion` disables scroll reveals and smooth scrolling.
- `noscript` fallback keeps `[data-reveal]` content visible without JavaScript.
