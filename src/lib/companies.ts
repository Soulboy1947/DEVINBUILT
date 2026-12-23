import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

export interface Theme {
  accent: string;
  accent2?: string;
  heroStyle?: 'gradient' | 'grid' | 'waves' | 'minimal';
  chartStyle?: 'area' | 'line' | 'bars';
}

export interface CompanyMeta {
  name: string;
  sector: string;
  rating: string;
  publishDate: string; // ISO date, locked once set
  priceAtPublish: number;
  priceTarget: number;
  currency: 'USD' | 'CAD';
  weight: number; // portfolio weight, equal weight by default
  thesis: string; // one-line thesis for the hero
  theme: Theme;
  heroStyle?: string;
  brief?: {
    thesisPoints?: string[]; // up to 3, shown on the brief page
    risks?: string[]; // up to 3, shown on the brief page
  };
}

export interface Chapter {
  slug: string; // filename without extension — orderable via numeric prefix
  title: string;
  Content: any; // Astro MDX Content component
}

export interface Company {
  ticker: string;
  dir: string;
  meta: CompanyMeta;
  model: Record<string, unknown>;
  summary: { Content: any } | null;
  chapters: Chapter[];
}

const COMPANIES_DIR = 'src/content/companies';
const chapterModules = import.meta.glob('/src/content/companies/*/chapters/*.mdx', { eager: true }) as Record<
  string,
  { frontmatter?: { title?: string }; Content: any }
>;

const summaryModules = import.meta.glob('/src/content/companies/*/summary.mdx', { eager: true }) as Record<
  string,
  { Content: any }
>;

function tickerFromPath(p: string): string {
  const parts = p.split('/');
  return parts[parts.length - 2];
}

export function listCompanies(): Company[] {
  const dir = join(process.cwd(), COMPANIES_DIR);
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => loadCompany(d.name))
    .filter((c): c is Company => c !== null)
    .sort((a, b) => a.ticker.localeCompare(b.ticker));
}

export function loadCompany(ticker: string): Company | null {
  const dir = join(process.cwd(), COMPANIES_DIR, ticker);
  const metaPath = join(dir, 'meta.json');
  const modelPath = join(dir, 'model.json');
  if (!existsSync(metaPath)) return null;

  const meta = JSON.parse(readFileSync(metaPath, 'utf8')) as CompanyMeta;
  const model = existsSync(modelPath)
    ? (JSON.parse(readFileSync(modelPath, 'utf8')) as Record<string, unknown>)
    : {};

  const chapters: Chapter[] = Object.entries(chapterModules)
    .filter(([p]) => tickerFromPath(p) === ticker)
    .map(([p, mod]) => ({
      slug: p.split('/').pop()!.replace(/\.mdx$/, ''),
      title: mod.frontmatter?.title ?? p.split('/').pop()!.replace(/\.mdx$/, ''),
      Content: mod.Content,
    }))
    .sort((a, b) => a.slug.localeCompare(b.slug));

  const summaryEntry = Object.entries(summaryModules).find(
    ([p]) => tickerFromPath(p) === ticker
  );

  return {
    ticker,
    dir,
    meta,
    model,
    summary: summaryEntry ? { Content: summaryEntry[1].Content } : null,
    chapters,
  };
}

export interface PricePoint {
  date: string; // YYYY-MM-DD
  close: number;
}

export interface PriceSeries {
  price?: number; // latest close (companies only)
  currency: string;
  symbol?: string;
  label?: string; // benchmarks only
  series?: PricePoint[];
}

export interface PricesFile {
  asOf: string;
  note?: string;
  methodology?: string;
  prices: Record<string, PriceSeries>;
  benchmarks?: Record<string, PriceSeries>;
}

export function loadPrices(): PricesFile | null {
  const p = join(process.cwd(), 'src/data/prices.json');
  if (!existsSync(p)) return null;
  return JSON.parse(readFileSync(p, 'utf8')) as PricesFile;
}
