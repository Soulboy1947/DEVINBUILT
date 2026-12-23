# Build spec: Krish's equity research portfolio

## Working rules (my agent quota is small)
- Build ONE phase at a time. Stop after each, tell me how to preview it, and wait.
- Do not rewrite files that already work. Keep replies short.
- Use placeholder content, clearly marked "SAMPLE". Never invent real company facts, figures or my experience.

## Goal
A portfolio that shows recruiters my equity research and my interest in tech + finance. Visually polished, fast, good on phones.

## Stack
- Astro static site, plain CSS with design tokens, TypeScript. Minimal dependencies.
- Deploy free on GitHub Pages or Vercel. No backend, database, or API keys in the browser.
- One folder per company, so adding research never needs layout changes:
  `src/content/companies/<ticker>/` with `meta.json` (name, sector, rating, publish date, price at publish, price target, theme colours, hero style, weight), `chapters/*.mdx`, `summary.mdx`, `model.json`.

## Pages
- `/` Portfolio home
- `/research/<ticker>` Full report
- `/research/<ticker>/brief` Condensed report
- `/about` About me, projects, other work, resume link, contact

## Home page
- Readable in 10 seconds: total return, return vs benchmark (S&P 500 and S&P/TSX), number of calls, best and worst.
- Line chart of portfolio value over time against the benchmarks. Each position enters on its publish date at that day's closing price.
- One card per company: sector, rating, entry price, current price, return, price target.
- Label it "Model portfolio (hypothetical, not real money)". Equal weight by default.
- Handle currency (USD/CAD) explicitly and state which currency returns are shown in.

## Price data
- Scheduled GitHub Action, once per trading day, fetches closing prices from a free source and writes `data/prices.json`. Show "as of <date>".
- Entry price and publish date are locked once set. Losing calls stay visible.
- If a fetch fails, keep the last good data and do not break the site.
- Handle splits and dividends consistently and document the choice.

## Company report page (Apple product page feel)
- Large hero: company name, one-line thesis, rating, price target, upside, price tracker since my call. Button: "Short on time? Read the brief".
- Scroll chapters: Why it interests me, Business overview, Industry, Thesis, Financials, Valuation, Catalysts, Risks. Chapters are optional and reorderable.
- Reusable visual blocks so it is never a wall of text: big stat, 3-point cards, chart with takeaway, timeline, comparison table, bull/base/bear, pull quote, image with caption.
- Each company sets its own colours, hero motif and chart style from `meta.json` (for example, energy and software should feel clearly different).
- Subtle scroll animations that respect reduced-motion. Sticky chapter navigation.

## Brief page
Same theme. Rating, target, 3 thesis points, 3 risks, one chart, valuation snapshot. Under 2 minutes to read. Link back to the full report.

## Valuation module
- Driven entirely by `model.json`; support different methods per company. Build a 5-year DCF first (FCFF, WACC, terminal value), then comparables. Leave a clean way to add DDM, sum-of-parts, NAV.
- On the page: editable assumptions, a spreadsheet-style table showing every line, a chart of projected values, bull/base/bear toggle, sensitivity grid (WACC vs terminal growth).
- Visitor edits are temporary, with a "Reset to my assumptions" button. My published assumptions change only in `model.json`.
- "Download Excel" button that exports the model with live formulas.
- Unit tests for the valuation math, including a hand-checkable example.

## Always include
- Footer disclaimer: student research, not investment advice.
- Sources section and "data as of" date on every report.
- `README.md` explaining how to add a company, edit assumptions and deploy.

## Phases
1. Project setup, content structure, design tokens, one sample company, routing. Deploy it.
2. Company report page and visual blocks.
3. Valuation module and tests.
4. Price Action and portfolio home page.
5. Brief page, About page, second sample company with a very different theme.
6. Mobile and accessibility pass, README.
