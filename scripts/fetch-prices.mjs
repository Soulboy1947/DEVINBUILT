#!/usr/bin/env node
/**
 * Daily price fetch for the portfolio site.
 *
 * Source: Yahoo Finance chart API (unofficial, no API key).
 *   https://query1.finance.yahoo.com/v8/finance/chart/<SYMBOL>?range=10y&interval=1d
 *
 * Conventions (keep consistent — see SPEC.md "Price data"):
 *   - Uses ADJUSTED closing prices (dividends reinvested, splits adjusted),
 *     so returns are total-ish returns, not raw price returns.
 *   - Series are stored ascending by date as { date: 'YYYY-MM-DD', close }.
 *   - On any per-symbol failure the previous entry for that symbol is kept.
 *   - If EVERY fetch fails the file is left untouched and we exit 0, so a
 *     broken source never breaks the site or the Action.
 *
 * Company symbols: meta.json may set "priceSymbol" (e.g. "SHOP.TO" for TSX).
 * Defaults to the folder ticker. Benchmarks are hard-coded below.
 */
import { readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const COMPANIES_DIR = 'src/content/companies';
const OUT_FILE = 'src/data/prices.json';
const UA = { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)' };

const BENCHMARKS = [
  { key: 'SPX', label: 'S&P 500', yahoo: '^GSPC', currency: 'USD' },
  { key: 'TSX', label: 'S&P/TSX Composite', yahoo: '^GSPTSE', currency: 'CAD' },
];

async function fetchSeries(symbol) {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=10y&interval=1d`;
  const res = await fetch(url, { headers: UA });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${symbol}`);
  const json = await res.json();
  const result = json?.chart?.result?.[0];
  if (!result) throw new Error(`No data for ${symbol}: ${json?.chart?.error?.description ?? 'unknown'}`);

  const stamps = result.timestamp ?? [];
  const adj = result.indicators?.adjclose?.[0]?.adjclose;
  const raw = result.indicators?.quote?.[0]?.close;
  const closes = adj ?? raw;
  if (!closes) throw new Error(`No close data for ${symbol}`);

  const byDate = new Map();
  stamps.forEach((ts, i) => {
    const close = closes[i];
    if (close == null || !Number.isFinite(close)) return;
    const date = new Date(ts * 1000).toISOString().slice(0, 10);
    byDate.set(date, Math.round(close * 10000) / 10000);
  });
  const series = [...byDate.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, close]) => ({ date, close }));
  if (series.length === 0) throw new Error(`Empty series for ${symbol}`);
  return series;
}

function listTickers() {
  const dir = join(process.cwd(), COMPANIES_DIR);
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => {
      const metaPath = join(dir, d.name, 'meta.json');
      if (!existsSync(metaPath)) return null;
      const meta = JSON.parse(readFileSync(metaPath, 'utf8'));
      return { ticker: d.name, symbol: meta.priceSymbol ?? meta.ticker ?? d.name, currency: meta.currency ?? 'USD' };
    })
    .filter(Boolean);
}

const old = existsSync(OUT_FILE) ? JSON.parse(readFileSync(OUT_FILE, 'utf8')) : { prices: {}, benchmarks: {} };
const prices = { ...(old.prices ?? {}) };
const benchmarks = { ...(old.benchmarks ?? {}) };
let updated = 0;
const failures = [];

for (const { ticker, symbol, currency } of listTickers()) {
  try {
    const series = await fetchSeries(symbol);
    prices[ticker] = { price: series.at(-1).close, currency, symbol, series };
    updated++;
    console.log(`ok   ${ticker} (${symbol}) — ${series.length} points, last ${series.at(-1).date} @ ${series.at(-1).close}`);
  } catch (err) {
    failures.push(`${ticker}: ${err.message}`);
    console.warn(`FAIL ${ticker} (${symbol}) — keeping previous data: ${err.message}`);
  }
}

for (const b of BENCHMARKS) {
  try {
    const series = await fetchSeries(b.yahoo);
    benchmarks[b.key] = { label: b.label, currency: b.currency, symbol: b.yahoo, series };
    updated++;
    console.log(`ok   ${b.key} (${b.yahoo}) — ${series.length} points, last ${series.at(-1).date} @ ${series.at(-1).close}`);
  } catch (err) {
    failures.push(`${b.key}: ${err.message}`);
    console.warn(`FAIL ${b.key} (${b.yahoo}) — keeping previous data: ${err.message}`);
  }
}

if (updated === 0) {
  console.error('All fetches failed — leaving prices.json untouched.');
  process.exit(0);
}

const allDates = Object.values({ ...prices, ...benchmarks })
  .flatMap((v) => (v.series ?? []).map((p) => p.date))
  .sort();

const out = {
  asOf: allDates.at(-1),
  methodology:
    'Adjusted closing prices (dividends reinvested, splits adjusted) via Yahoo Finance chart API. Fetched daily by .github/workflows/prices.yml.',
  note: old.note, // preserve any manual SAMPLE note if present
  prices,
  benchmarks,
};

writeFileSync(OUT_FILE, JSON.stringify(out, null, 2) + '\n');
console.log(`Wrote ${OUT_FILE} (asOf ${out.asOf}). ${failures.length} failure(s) kept old data.`);
