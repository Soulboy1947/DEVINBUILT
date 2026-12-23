// Valuation engine. Pure TypeScript, no Node or DOM APIs, so it runs
// at build time, in the browser (Astro bundles it into the page script),
// and in unit tests.
//
// model.json schema:
// {
//   "method": "dcf",                       // dispatch key; add "ddm" | "sotp" | "nav" later
//   "note": "optional author note",
//   "assumptions": { ...DcfAssumptions },  // the published (base) case
//   "scenarios": {                         // optional bull/base/bear overrides
//     "bull":  { "growthRate": 0.08 },     // partial overrides merged over assumptions
//     "bear":  { "wacc": 0.11 }
//   }
// }

export interface DcfAssumptions {
  fcffYear1: number; // unlevered free cash flow in year 1, in the company's reporting currency
  growthRate: number; // FCFF growth during the explicit forecast period (e.g. 0.06)
  growthYears: number; // length of the explicit period (e.g. 5)
  wacc: number; // weighted average cost of capital (e.g. 0.09)
  terminalGrowth: number; // perpetual growth after the explicit period (e.g. 0.025)
  sharesOutstanding: number; // millions or units — only the ratio matters for per-share
  netDebt?: number; // net debt subtracted from EV (positive = net debt); default 0
}

export interface CompanyModel {
  method?: string;
  note?: string;
  assumptions?: Partial<DcfAssumptions>;
  scenarios?: Record<string, Partial<DcfAssumptions>>;
  // Room for other methods:
  // ddm?: {...}; sotp?: {...}; nav?: {...};
}

export interface DcfYearRow {
  year: number;
  fcff: number;
  pv: number;
}

export interface DcfResult {
  ok: boolean;
  error?: string;
  rows: DcfYearRow[];
  pvExplicit: number; // sum of discounted explicit-period FCFF
  terminalValue: number; // undiscounted Gordon-growth terminal value at end of year N
  pvTerminal: number; // terminal value discounted back N years
  enterpriseValue: number;
  equityValue: number; // EV - net debt
  perShare: number;
}

export function resolveAssumptions(
  model: CompanyModel,
  scenario?: string
): DcfAssumptions | null {
  const base = model.assumptions;
  if (!base) return null;
  const merged: Partial<DcfAssumptions> = { ...base };
  const overrides = scenario ? model.scenarios?.[scenario] : undefined;
  if (overrides) Object.assign(merged, overrides);
  const a = merged as Partial<DcfAssumptions>;
  if (
    typeof a.fcffYear1 !== 'number' ||
    typeof a.growthRate !== 'number' ||
    typeof a.growthYears !== 'number' ||
    typeof a.wacc !== 'number' ||
    typeof a.terminalGrowth !== 'number' ||
    typeof a.sharesOutstanding !== 'number'
  ) {
    return null;
  }
  return {
    fcffYear1: a.fcffYear1,
    growthRate: a.growthRate,
    growthYears: Math.max(1, Math.round(a.growthYears)),
    wacc: a.wacc,
    terminalGrowth: a.terminalGrowth,
    sharesOutstanding: a.sharesOutstanding,
    netDebt: a.netDebt ?? 0,
  };
}

export function runDcf(a: DcfAssumptions): DcfResult {
  const fail = (error: string): DcfResult => ({
    ok: false,
    error,
    rows: [],
    pvExplicit: 0,
    terminalValue: 0,
    pvTerminal: 0,
    enterpriseValue: 0,
    equityValue: 0,
    perShare: 0,
  });

  if (a.sharesOutstanding <= 0) return fail('sharesOutstanding must be positive');
  if (a.growthYears < 1) return fail('growthYears must be at least 1');
  if (a.wacc <= a.terminalGrowth) {
    return fail('WACC must be greater than terminal growth');
  }

  const rows: DcfYearRow[] = [];
  let pvExplicit = 0;
  let fcff = a.fcffYear1;
  for (let y = 1; y <= a.growthYears; y++) {
    const pv = fcff / Math.pow(1 + a.wacc, y);
    rows.push({ year: y, fcff, pv });
    pvExplicit += pv;
    fcff *= 1 + a.growthRate;
  }

  const lastFcf = rows[rows.length - 1].fcff;
  const terminalValue = (lastFcf * (1 + a.terminalGrowth)) / (a.wacc - a.terminalGrowth);
  const pvTerminal = terminalValue / Math.pow(1 + a.wacc, a.growthYears);
  const enterpriseValue = pvExplicit + pvTerminal;
  const equityValue = enterpriseValue - (a.netDebt ?? 0);
  const perShare = equityValue / a.sharesOutstanding;

  return {
    ok: true,
    rows,
    pvExplicit,
    terminalValue,
    pvTerminal,
    enterpriseValue,
    equityValue,
    perShare,
  };
}

// Dispatch by model.method. Add new methods here as they are built.
export function runValuation(model: CompanyModel, scenario?: string): DcfResult | null {
  if (!model || model.method !== 'dcf') return null;
  const a = resolveAssumptions(model, scenario);
  if (!a) return null;
  return runDcf(a);
}

export function upsideVsPrice(perShare: number, price: number): number | null {
  if (!price || price <= 0) return null;
  return (perShare / price - 1) * 100;
}

// Sensitivity grid: per-share value over a WACC x terminal-growth matrix.
export function sensitivityGridFor(
  a: DcfAssumptions,
  waccValues: number[],
  growthValues: number[]
): { wacc: number[]; growth: number[]; values: (number | null)[][] } {
  const values = waccValues.map((w) =>
    growthValues.map((g) => {
      const r = runDcf({ ...a, wacc: w, terminalGrowth: g });
      return r.ok ? r.perShare : null;
    })
  );
  return { wacc: waccValues, growth: growthValues, values };
}

export function sensitivityGrid(
  model: CompanyModel,
  scenario: string | undefined,
  waccValues: number[],
  growthValues: number[]
): { wacc: number[]; growth: number[]; values: (number | null)[][] } {
  const a = resolveAssumptions(model, scenario);
  if (!a) return { wacc: waccValues, growth: growthValues, values: [] };
  return sensitivityGridFor(a, waccValues, growthValues);
}
