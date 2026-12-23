import type { Company, PricePoint, PricesFile } from './companies';

export interface ChartSeries {
  key: string;
  label: string;
  color: string;
  points: { date: string; value: number }[]; // normalized, first point = 1
}

export interface PortfolioStats {
  asOf: string | null;
  calls: number;
  totalReturnPct: number | null;
  returnsByCurrency: { currency: string; returnPct: number }[];
  benchmarkReturns: { key: string; label: string; currency: string; returnPct: number }[];
  best: { ticker: string; name: string; returnPct: number; currency: string } | null;
  worst: { ticker: string; name: string; returnPct: number; currency: string } | null;
  chart: ChartSeries[];
}

const BENCH_COLORS: Record<string, string> = {
  SPX: '#8b93a7',
  TSX: '#b08a4f',
};

function forwardFill(series: PricePoint[]): Map<string, number> {
  const m = new Map<string, number>();
  let last: number | null = null;
  for (const p of series) {
    if (p.close != null) last = p.close;
    if (last != null) m.set(p.date, last);
  }
  return m;
}

function valueOn(map: Map<string, number>, date: string): number | null {
  // exact date, else latest prior date
  const exact = map.get(date);
  if (exact != null) return exact;
  let last: number | null = null;
  for (const [d, v] of map) {
    if (d > date) break;
    last = v;
  }
  return last;
}

function retPct(entry: number, current: number): number {
  return entry > 0 ? ((current / entry - 1) * 100) : 0;
}

/**
 * Build the model-portfolio index and benchmark comparison.
 *
 * Each position enters on its publish date at that day's closing price.
 * Before entry a position contributes a flat 1.0 (cash-like), so the index
 * is a weighted sum of per-position return indices starting at 1.
 * Returns are computed in each position's own currency; the blended index
 * mixes currencies and is labelled as such on the page.
 */
export function buildPortfolio(companies: Company[], prices: PricesFile | null): PortfolioStats {
  const empty: PortfolioStats = {
    asOf: prices?.asOf ?? null,
    calls: companies.length,
    totalReturnPct: null,
    returnsByCurrency: [],
    benchmarkReturns: [],
    best: null,
    worst: null,
    chart: [],
  };
  if (!prices || companies.length === 0) return empty;

  // Per-company prepared series: entry date = first close on/after publishDate.
  const positions = companies.map((c) => {
    const entry = prices.prices[c.ticker];
    const series = entry?.series ?? [];
    const entryIdx = series.findIndex((p) => p.date >= c.meta.publishDate);
    const entryPoint = entryIdx >= 0 ? series[entryIdx] : null;
    const entryDate = entryPoint?.date ?? c.meta.publishDate;
    const entryClose = entryPoint?.close ?? c.meta.priceAtPublish;
    const map = forwardFill(series);
    return {
      company: c,
      weight: c.meta.weight,
      entryDate,
      entryClose,
      map,
      currency: c.meta.currency,
    };
  });

  const weightSum = positions.reduce((s, p) => s + p.weight, 0) || 1;
  const startDate = positions.map((p) => p.entryDate).sort()[0];

  // Chart axis = dates where at least one position has a price. Benchmarks are
  // forward-filled onto those dates, so the window always matches real coverage.
  const dateSet = new Set<string>();
  for (const p of positions) for (const d of p.map.keys()) if (d >= startDate) dateSet.add(d);
  const dates = [...dateSet].sort();
  if (dates.length === 0) return empty;

  const portPoints: { date: string; value: number }[] = [];
  const benchMaps = new Map<string, { label: string; currency: string; map: Map<string, number> }>();
  const benchFirst = new Map<string, number>();

  // Precompute benchmark forward-fill maps and their value at startDate.
  for (const [key, b] of Object.entries(prices.benchmarks ?? {})) {
    const map = forwardFill(b.series ?? []);
    const v0 = valueOn(map, startDate);
    if (v0 != null) {
      benchMaps.set(key, { label: b.label ?? key, currency: b.currency, map });
      benchFirst.set(key, v0);
    }
  }

  for (const date of dates) {
    let idx = 0;
    for (const p of positions) {
      const w = p.weight / weightSum;
      if (date < p.entryDate) {
        idx += w * 1;
      } else {
        const close = valueOn(p.map, date);
        idx += w * (close != null && p.entryClose > 0 ? close / p.entryClose : 1);
      }
    }
    portPoints.push({ date, value: idx });
  }

  const chart: ChartSeries[] = [
    { key: 'PORT', label: 'Portfolio', color: 'var(--accent)', points: portPoints },
  ];
  for (const [key, b] of benchMaps) {
    const base = benchFirst.get(key)!;
    chart.push({
      key,
      label: b.label,
      color: BENCH_COLORS[key] ?? '#8b93a7',
      points: dates.map((date) => ({
        date,
        value: (valueOn(b.map, date) ?? base) / base,
      })),
    });
  }

  const first = portPoints[0].value;
  const last = portPoints.at(-1)!.value;
  const totalReturnPct = first > 0 ? (last / first - 1) * 100 : null;

  // Per-currency sub-index returns (positions grouped by currency).
  const byCurrency = new Map<string, typeof positions>();
  for (const p of positions) {
    const arr = byCurrency.get(p.currency) ?? [];
    arr.push(p);
    byCurrency.set(p.currency, arr);
  }
  const returnsByCurrency = [...byCurrency.entries()].map(([currency, ps]) => {
    const wsum = ps.reduce((s, p) => s + p.weight, 0) || 1;
    const lastDate = dates.at(-1)!;
    const endVal = ps.reduce((s, p) => {
      const w = p.weight / wsum;
      if (lastDate < p.entryDate) return s + w;
      const close = valueOn(p.map, lastDate);
      return s + w * (close != null && p.entryClose > 0 ? close / p.entryClose : 1);
    }, 0);
    // start value is always 1 (all contributions are 1 at/before entry)
    return { currency, returnPct: (endVal - 1) * 100 };
  });

  const benchmarkReturns = [...benchMaps.entries()].map(([key, b]) => {
    const base = benchFirst.get(key)!;
    const end = valueOn(b.map, dates.at(-1)!) ?? base;
    return { key, label: b.label, currency: b.currency, returnPct: retPct(base, end) };
  });

  // Best / worst call by native-currency return to latest close.
  const callStats = positions.map((p) => {
    const latest = prices.prices[p.company.ticker]?.price ?? p.entryClose;
    return {
      ticker: p.company.ticker,
      name: p.company.meta.name,
      currency: p.currency,
      returnPct: retPct(p.entryClose, latest),
    };
  });
  const sorted = [...callStats].sort((a, b) => b.returnPct - a.returnPct);

  return {
    asOf: prices.asOf,
    calls: companies.length,
    totalReturnPct,
    returnsByCurrency,
    benchmarkReturns,
    best: sorted[0] ?? null,
    worst: sorted.at(-1) ?? null,
    chart,
  };
}
