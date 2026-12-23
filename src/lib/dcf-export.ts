// Builds a single-sheet .xls file (Excel 2003 SpreadsheetML) for the DCF
// model with live formulas, so a visitor can download it and change inputs.
// No dependencies — SpreadsheetML is plain XML that Excel and Numbers open.

import type { DcfAssumptions } from './valuation';

function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function col(i: number): string {
  // 0-based column index -> Excel letter(s)
  let s = '';
  i += 1;
  while (i > 0) {
    const m = (i - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    i = Math.floor((i - 1) / 26);
  }
  return s;
}

interface Cell {
  ref: string;
  value?: number | string;
  formula?: string;
  bold?: boolean;
}

export function buildDcfWorkbookXml(
  a: DcfAssumptions,
  opts: { title?: string; price?: number } = {}
): string {
  const n = Math.max(1, Math.round(a.growthYears));
  const cells: Cell[] = [];
  const put = (row: number, c: number, cell: Cell) =>
    cells.push({ ...cell, ref: `${col(c)}${row}` });

  // --- Assumptions block (A3:B10) ---
  const assumptions: [string, keyof DcfAssumptions][] = [
    ['FCFF year 1', 'fcffYear1'],
    ['Explicit-period growth', 'growthRate'],
    ['Forecast years', 'growthYears'],
    ['WACC', 'wacc'],
    ['Terminal growth', 'terminalGrowth'],
    ['Net debt', 'netDebt'],
    ['Shares outstanding', 'sharesOutstanding'],
    ['Current price', 'price' as keyof DcfAssumptions],
  ];
  put(1, 0, { ref: 'A1', value: opts.title ?? 'DCF valuation (SAMPLE)', bold: true });
  assumptions.forEach(([label], i) => {
    const r = 3 + i;
    put(r, 0, { ref: `A${r}`, value: label });
    const key = assumptions[i][1];
    const v = key === ('price' as string) ? (opts.price ?? '') : (a[key as keyof DcfAssumptions] ?? '');
    put(r, 1, { ref: `B${r}`, value: typeof v === 'number' ? v : v });
  });
  const B = (key: string) => `$B$${3 + assumptions.findIndex(([, k]) => k === key)}`;

  // --- Forecast table (rows 12+) ---
  const head = 12;
  ['Year', 'FCFF', 'Discount factor', 'PV (FCFF)'].forEach((h, i) =>
    put(head, i, { ref: `${col(i)}${head}`, value: h, bold: true })
  );
  const first = head + 1;
  const last = first + n - 1;
  for (let y = 1; y <= n; y++) {
    const r = first + y - 1;
    put(r, 0, { ref: `A${r}`, value: y });
    put(r, 1, {
      ref: `B${r}`,
      formula: y === 1 ? `=${B('fcffYear1')}` : `=B${r - 1}*(1+${B('growthRate')})`,
    });
    put(r, 2, { ref: `C${r}`, formula: `=1/(1+${B('wacc')})^A${r}` });
    put(r, 3, { ref: `D${r}`, formula: `=B${r}*C${r}` });
  }

  // --- Terminal value & summary ---
  let r = last + 2;
  const sumRow = r;
  put(r, 0, { ref: `A${r}`, value: 'PV of explicit FCFF' });
  put(r, 3, { ref: `D${r}`, formula: `=SUM(D${first}:D${last})`, bold: true });
  r++;
  put(r, 0, { ref: `A${r}`, value: `Terminal value (end of year ${n})` });
  put(r, 1, { ref: `B${r}`, formula: `=B${last}*(1+${B('terminalGrowth')})/(${B('wacc')}-${B('terminalGrowth')})` });
  put(r, 2, { ref: `C${r}`, formula: `=C${last}` });
  put(r, 3, { ref: `D${r}`, formula: `=B${r}*C${r}` });
  r++;
  put(r, 0, { ref: `A${r}`, value: 'Enterprise value' });
  put(r, 3, { ref: `D${r}`, formula: `=D${sumRow}+D${r - 1}`, bold: true });
  r++;
  put(r, 0, { ref: `A${r}`, value: 'Less: net debt' });
  put(r, 3, { ref: `D${r}`, formula: `=-${B('netDebt')}` });
  r++;
  put(r, 0, { ref: `A${r}`, value: 'Equity value' });
  put(r, 3, { ref: `D${r}`, formula: `=D${r - 2}+D${r - 1}`, bold: true });
  const equityRow = r;
  r++;
  put(r, 0, { ref: `A${r}`, value: 'Per share' });
  put(r, 3, { ref: `D${r}`, formula: `=D${equityRow}/${B('sharesOutstanding')}`, bold: true });
  const perShareRow = r;
  r++;
  put(r, 0, { ref: `A${r}`, value: 'Upside vs current price' });
  put(r, 3, { ref: `D${r}`, formula: `=IF(${B('price')}="", "", D${perShareRow}/${B('price')}-1)`, bold: true });

  // --- Serialize ---
  const byRow = new Map<number, Cell[]>();
  for (const c of cells) {
    const rowNum = parseInt(c.ref.slice(1), 10);
    if (!byRow.has(rowNum)) byRow.set(rowNum, []);
    byRow.get(rowNum)!.push(c);
  }
  const rowsXml = [...byRow.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([rowNum, cs]) => {
      const cellsXml = cs
        .sort((a, b) => {
          const pa = /^([A-Z]+)(\d+)$/.exec(a.ref)!;
          const pb = /^([A-Z]+)(\d+)$/.exec(b.ref)!;
          return pa[2] === pb[2] ? pa[1].localeCompare(pb[1]) : Number(pa[2]) - Number(pb[2]);
        })
        .map((c) => {
          const style = c.bold ? ' ss:StyleID="sBold"' : '';
          if (c.formula) {
            return `<Cell${style}><Data ss:Type="String"></Data><Formula>${esc(c.formula)}</Formula></Cell>`;
          }
          const type = typeof c.value === 'number' ? 'Number' : 'String';
          return `<Cell${style}><Data ss:Type="${type}">${esc(String(c.value))}</Data></Cell>`;
        })
        .join('');
      return `<Row ss:Index="${rowNum}">${cellsXml}</Row>`;
    })
    .join('');

  return `<?xml version="1.0"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
 <Styles>
  <Style ss:ID="sBold"><Font ss:Bold="1"/></Style>
 </Styles>
 <Worksheet ss:Name="DCF">
  <Table>${rowsXml}</Table>
 </Worksheet>
</Workbook>`;
}
