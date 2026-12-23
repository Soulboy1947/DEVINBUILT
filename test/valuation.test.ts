import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  runDcf,
  runValuation,
  resolveAssumptions,
  sensitivityGridFor,
  upsideVsPrice,
  type DcfAssumptions,
  type CompanyModel,
} from '../src/lib/valuation.ts';
import { buildDcfWorkbookXml } from '../src/lib/dcf-export.ts';

// Hand-checkable example:
//   FCFF1 = 100, growth 10%, 2 explicit years, WACC 10%, terminal g 5%, 100 shares.
//   Y1 FCFF = 100,  PV = 100/1.1        = 90.9091
//   Y2 FCFF = 110,  PV = 110/1.21       = 90.9091
//   TV      = 110*1.05/(0.10-0.05)     = 2310
//   PV(TV)  = 2310/1.21                = 1909.0909
//   EV      = 2090.9091  -> per share  = 20.9091
const base: DcfAssumptions = {
  fcffYear1: 100,
  growthRate: 0.1,
  growthYears: 2,
  wacc: 0.1,
  terminalGrowth: 0.05,
  sharesOutstanding: 100,
  netDebt: 0,
};

test('runDcf matches hand-computed example', () => {
  const r = runDcf(base);
  assert.equal(r.ok, true);
  assert.equal(r.rows.length, 2);
  assert.ok(Math.abs(r.rows[0].pv - 90.9091) < 0.001);
  assert.ok(Math.abs(r.rows[1].pv - 90.9091) < 0.001);
  assert.ok(Math.abs(r.pvExplicit - 181.8182) < 0.001);
  assert.ok(Math.abs(r.terminalValue - 2310) < 0.001);
  assert.ok(Math.abs(r.pvTerminal - 1909.0909) < 0.001);
  assert.ok(Math.abs(r.enterpriseValue - 2090.9091) < 0.001);
  assert.ok(Math.abs(r.perShare - 20.9091) < 0.001);
});

test('net debt reduces equity value', () => {
  const r = runDcf({ ...base, netDebt: 100 });
  assert.equal(r.ok, true);
  assert.ok(Math.abs(r.equityValue - (r.enterpriseValue - 100)) < 1e-9);
  assert.ok(Math.abs(r.perShare - 19.9091) < 0.001);
});

test('rejects WACC <= terminal growth', () => {
  const r = runDcf({ ...base, wacc: 0.05, terminalGrowth: 0.05 });
  assert.equal(r.ok, false);
  const r2 = runDcf({ ...base, wacc: 0.04, terminalGrowth: 0.05 });
  assert.equal(r2.ok, false);
});

test('rejects non-positive shares', () => {
  const r = runDcf({ ...base, sharesOutstanding: 0 });
  assert.equal(r.ok, false);
});

test('resolveAssumptions merges scenario overrides', () => {
  const model: CompanyModel = {
    method: 'dcf',
    assumptions: base,
    scenarios: { bull: { growthRate: 0.15 }, bear: { wacc: 0.12 } },
  };
  const bull = resolveAssumptions(model, 'bull');
  assert.equal(bull?.growthRate, 0.15);
  assert.equal(bull?.wacc, 0.1); // untouched fields keep base values
  const bear = resolveAssumptions(model, 'bear');
  assert.equal(bear?.wacc, 0.12);
  const none = resolveAssumptions(model);
  assert.equal(none?.growthRate, 0.1);
});

test('resolveAssumptions returns null when incomplete', () => {
  assert.equal(resolveAssumptions({ method: 'dcf' }), null);
  assert.equal(resolveAssumptions({ method: 'dcf', assumptions: { fcffYear1: 1 } }), null);
});

test('runValuation dispatches on method', () => {
  assert.equal(runValuation({ method: 'ddm', assumptions: base }), null);
  const r = runValuation({ method: 'dcf', assumptions: base });
  assert.equal(r?.ok, true);
});

test('sensitivityGridFor returns per-share matrix with nulls for invalid cells', () => {
  const g = sensitivityGridFor(base, [0.09, 0.1], [0.04, 0.06]);
  assert.equal(g.values.length, 2);
  assert.equal(g.values[0].length, 2);
  // center-ish cell (wacc 0.1, g 0.04) should be a positive number
  assert.ok(typeof g.values[1][0] === 'number' && g.values[1][0] > 0);
  // wacc 0.09 < g 0.06? no — but a cell with g >= wacc would be null;
  // here all combos are valid, check null path separately:
  const bad = sensitivityGridFor(base, [0.05], [0.06]);
  assert.equal(bad.values[0][0], null);
});

test('upsideVsPrice', () => {
  assert.ok(Math.abs((upsideVsPrice(22, 20) ?? 0) - 10) < 1e-9);
  assert.equal(upsideVsPrice(22, 0), null);
});

test('workbook XML contains live formulas', () => {
  const xml = buildDcfWorkbookXml(base, { title: 'Test <Co>', price: 20 });
  assert.match(xml, /<Workbook/);
  assert.match(xml, /<Formula>=B13<\/Formula>|<Formula>=\$B\$3<\/Formula>/);
  assert.match(xml, /\(1\+\$B\$4\)/); // growth formula
  assert.match(xml, /\$B\$6-\$B\$7/); // WACC - terminal growth in TV
  assert.match(xml, /SUM\(D13:D14\)/); // explicit PV sum for 2 years
  assert.match(xml, /Test &lt;Co&gt;/);
});
