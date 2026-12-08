import { setTimeout as delay } from 'node:timers/promises';
import { cacheRequests, endpoint, getJson } from '../providers/http.mjs';
import { DAY, DEMO_AS_OF, SOURCE } from '../universe.mjs';

const SEC_DATA = 'https://data.sec.gov';
const SEC_ARCHIVES = 'https://www.sec.gov/Archives/edgar/data';
const CIK_BY_SYMBOL = new Map([
  ['AAPL', '0000320193'], ['MSFT', '0000789019'], ['NVDA', '0001045810'], ['TSLA', '0001318605'],
  ['AMZN', '0001018724'], ['GOOGL', '0001652044'], ['META', '0001326801'], ['JPM', '0000019617'],
]);

const FORM_NAMES = new Map([
  ['10-K', 'Annual report'], ['10-Q', 'Quarterly report'], ['8-K', 'Current report'],
  ['DEF 14A', 'Definitive proxy statement'],
]);
const ACCESSION = /^\d{10}-\d{2}-\d{6}$/;
const ANNUAL_FORMS = new Set(['10-K', '10-K/A']);
const FACTS = [
  { id: 'revenue', label: 'Revenue', unit: 'USD', duration: true,
    tags: ['RevenueFromContractWithCustomerExcludingAssessedTax', 'Revenues', 'SalesRevenueNet'] },
  { id: 'net-income', label: 'Net income', unit: 'USD', duration: true, tags: ['NetIncomeLoss'] },
  { id: 'diluted-eps', label: 'Diluted earnings per share', unit: 'USD/shares', duration: true, tags: ['EarningsPerShareDiluted'] },
  { id: 'total-assets', label: 'Total assets', unit: 'USD', duration: false, tags: ['Assets'] },
  { id: 'total-liabilities', label: 'Total liabilities', unit: 'USD', duration: false, tags: ['Liabilities'] },
  { id: 'cash', label: 'Cash and cash equivalents', unit: 'USD', duration: false, tags: ['CashAndCashEquivalentsAtCarryingValue'] },
];

export const EDGAR_PROVIDER = {
  id: 'sec-edgar',
  name: 'SEC EDGAR',
  description: 'Recent US company filings and as-reported annual US GAAP facts. Requires a server-side organization and contact email in BOOMBERG_SEC_USER_AGENT.',
  needsKey: false,
  capabilities: ['Company filings', 'Annual fundamentals'],
  documentation: 'https://www.sec.gov/search-filings/edgar-application-programming-interfaces',
};

function isDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function filingLink(cik, accession, document) {
  const safeDocument = typeof document === 'string' && /^[a-z\d][a-z\d._-]*$/i.test(document);
  const filename = safeDocument ? document : accession + '-index.html';
  return SEC_ARCHIVES + '/' + Number(cik) + '/' + accession.replaceAll('-', '') + '/' + filename;
}

function readFilings(payload, cik) {
  const recent = payload?.filings?.recent;
  if (!Array.isArray(recent?.accessionNumber) || !Array.isArray(recent.form) || !Array.isArray(recent.filingDate)) {
    throw new Error('Invalid EDGAR submissions');
  }
  const filings = new Map();
  for (const [index, accession] of recent.accessionNumber.entries()) {
    const form = recent.form[index];
    const baseForm = typeof form === 'string' ? form.replace(/\/A$/, '') : '';
    const formTitle = FORM_NAMES.get(baseForm);
    const filedAt = recent.filingDate[index];
    if (typeof accession !== 'string' || !ACCESSION.test(accession) || !isDate(filedAt) || !formTitle) continue;
    const reportDate = recent.reportDate?.[index];
    filings.set(accession, {
      accession, form, filedAt, reportDate: isDate(reportDate) ? reportDate : null,
      title: form === baseForm ? formTitle : formTitle + ' amendment',
      url: filingLink(cik, accession, recent.primaryDocument?.[index]),
    });
  }
  return [...filings.values()].sort((first, second) =>
    second.filedAt.localeCompare(first.filedAt) || second.accession.localeCompare(first.accession));
}

function isAnnualObservation(observation, duration) {
  if (!ANNUAL_FORMS.has(observation?.form) || observation.fp !== 'FY'
    || !isDate(observation.end) || !isDate(observation.filed)
    || observation.filed < observation.end || !Number.isFinite(observation.val)) return false;
  if (!duration) return observation.start === undefined;
  if (!isDate(observation.start)) return false;
  const periodDays = (Date.parse(observation.end) - Date.parse(observation.start)) / DAY;
  return periodDays >= 330 && periodDays <= 400;
}

function readFactCandidates(payload, symbol) {
  const companyFacts = payload?.facts;
  if (!companyFacts || typeof companyFacts !== 'object' || Array.isArray(companyFacts)) {
    throw new Error('Invalid EDGAR company facts');
  }
  return FACTS
    // Contract revenue can exclude major sources of bank income. Keep the JPM
    // research view to facts with clear, comparable concepts.
    .filter((fact) => symbol !== 'JPM' || fact.id !== 'revenue')
    .map((fact) => {
      const candidates = fact.tags.flatMap((tag, priority) => {
        const values = companyFacts['us-gaap']?.[tag]?.units?.[fact.unit];
        if (!Array.isArray(values)) return [];
        return values.filter((observation) => isAnnualObservation(observation, fact.duration))
          .map((observation) => ({ observation, tag, priority }));
      });
      return { fact, candidates };
    });
}

function selectFacts(groups, annualReport, filings, cik) {
  const periodEnd = annualReport?.reportDate ?? groups.flatMap(({ candidates }) =>
    candidates.map(({ observation }) => observation.end)).sort().at(-1);
  const filingByAccession = new Map(filings.map((filing) => [filing.accession, filing]));
  const facts = [];
  for (const { fact, candidates } of groups) {
    const selected = candidates.filter(({ observation }) => observation.end === periodEnd)
      .sort((first, second) => first.priority - second.priority
        || second.observation.filed.localeCompare(first.observation.filed)
        || Number(second.observation.accn === annualReport?.accession) - Number(first.observation.accn === annualReport?.accession))[0];
    if (!selected) continue;
    const { observation, tag } = selected;
    const accession = typeof observation.accn === 'string' && ACCESSION.test(observation.accn) ? observation.accn : null;
    facts.push({
      id: fact.id, label: fact.label, taxonomy: 'us-gaap', tag, unit: fact.unit, value: observation.val,
      periodStart: fact.duration ? observation.start : null, periodEnd: observation.end,
      filedAt: observation.filed, form: observation.form, accession,
      url: accession ? (filingByAccession.get(accession)?.url ?? filingLink(cik, accession)) : null,
    });
  }
  return facts;
}

const DEMO_VALUES = {
  AAPL: [390, 93, 6.05, 355, 279, 31], MSFT: [255, 91, 12.2, 513, 244, 19],
  NVDA: [124, 69, 2.82, 116, 35, 10], TSLA: [95, 6, 1.72, 111, 44, 16],
  AMZN: [626, 52, 4.85, 617, 326, 77], GOOGL: [343, 93, 7.72, 439, 119, 24],
  META: [167, 58, 22.34, 275, 91, 41], JPM: [null, 54, 18.21, 3900, 3560, 350],
};

function demoResearch(instrument, warnings) {
  const { symbol, name } = instrument;
  const filings = [
    { accession: 'demo-' + symbol + '-8k', form: '8-K', filedAt: '2026-11-18', reportDate: '2026-11-17', title: 'Sample current report', url: null },
    { accession: 'demo-' + symbol + '-10q', form: '10-Q', filedAt: '2026-10-28', reportDate: '2026-09-30', title: 'Sample quarterly report', url: null },
    { accession: 'demo-' + symbol + '-10k', form: '10-K', filedAt: '2026-02-12', reportDate: '2025-12-31', title: 'Sample annual report', url: null },
  ];
  const annual = filings.at(-1);
  const facts = FACTS.flatMap((fact, index) => {
    const value = DEMO_VALUES[symbol][index];
    if (value === null) return [];
    return [{
      id: fact.id, label: fact.label, taxonomy: null, tag: null, unit: fact.unit,
      value: fact.unit === 'USD' ? value * 1_000_000_000 : value,
      periodStart: fact.duration ? '2025-01-01' : null, periodEnd: annual.reportDate,
      filedAt: annual.filedAt, form: annual.form, accession: annual.accession, url: null,
    }];
  });
  return { data: { symbol, name, cik: null, filings, facts }, source: SOURCE,
    mode: 'demo', asOf: DEMO_AS_OF, warnings, timing: 'synthetic' };
}

export function supportsResearch(symbol) {
  return CIK_BY_SYMBOL.has(symbol);
}

let nextRequestStart = Promise.resolve();

function requestEdgar(json, url, userAgent) {
  // Limit outbound starts across all EDGAR services in the process to four per second.
  const turn = nextRequestStart;
  nextRequestStart = turn.then(() => delay(250));
  return turn.then(() => json(url, { 'User-Agent': userAgent }));
}

export function createEdgarResearch({ env = process.env, fetchImpl = globalThis.fetch } = {}) {
  const userAgent = env.BOOMBERG_SEC_USER_AGENT?.trim();
  const enabled = typeof userAgent === 'string' && userAgent.length <= 200
    && /^[\x20-\x7e]+ +[\w.%+-]+@[\w.-]+\.[a-z]{2,}$/i.test(userAgent);
  const json = getJson(fetchImpl);
  const request = cacheRequests();

  async function research(instrument) {
    const { symbol, name } = instrument;
    const cik = CIK_BY_SYMBOL.get(symbol);
    if (!cik) throw new RangeError('SEC research is unavailable for this symbol.');
    if (!enabled) return demoResearch(instrument, userAgent
      ? ['SEC EDGAR requires an organization and contact email in BOOMBERG_SEC_USER_AGENT. Showing synthetic demo research.']
      : []);

    const [availableFilings, candidates] = await Promise.all([
      request(cik + ':filings', 15 * 60_000, async () =>
        readFilings(await requestEdgar(json, endpoint(SEC_DATA, '/submissions/CIK' + cik + '.json'), userAgent), cik)),
      request(cik + ':facts', 60 * 60_000, async () =>
        readFactCandidates(await requestEdgar(json, endpoint(SEC_DATA, '/api/xbrl/companyfacts/CIK' + cik + '.json'), userAgent), symbol)),
    ]);
    const filings = availableFilings ?? [];
    const annualReport = filings.filter((filing) => ANNUAL_FORMS.has(filing.form) && filing.reportDate)
      .sort((first, second) => second.reportDate.localeCompare(first.reportDate))[0];
    const facts = candidates ? selectFacts(candidates, annualReport, filings, cik) : [];
    if (!filings.length && !facts.length) return demoResearch(instrument,
      ['SEC EDGAR filings and annual facts were unavailable. Showing synthetic demo research.']);

    const warnings = [];
    if (!filings.length) warnings.push('Recent SEC EDGAR filings were unavailable.');
    if (!facts.length) warnings.push('SEC EDGAR annual US GAAP facts were unavailable for the selected fiscal period.');
    const recentFilings = filings.slice(0, 12);
    const latestDate = [...recentFilings, ...facts].map((row) => row.filedAt).sort().at(-1);
    return { data: { symbol, name, cik, filings: recentFilings, facts }, source: 'SEC EDGAR',
      mode: 'live', asOf: latestDate + 'T00:00:00.000Z', warnings, timing: 'published' };
  }

  return { provider: { ...EDGAR_PROVIDER, enabled }, research };
}
