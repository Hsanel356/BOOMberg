import { DAY, isoDate, timestamp, toNumber } from '../universe.mjs';
import { endpoint } from './http.mjs';

const FRED = 'https://api.stlouisfed.org';
const FINNHUB = 'https://finnhub.io';
export const CONTEXT_SOURCES = { fred: 'FRED · published observations', finnhub: 'Finnhub · published news' };

export async function fetchFredIndicator(json, indicator, token) {
  const response = await json(endpoint(FRED, '/fred/series/observations', {
    series_id: indicator.id, api_key: token, file_type: 'json', limit: 30, sort_order: 'desc',
  }));
  if (!Array.isArray(response?.observations)) throw new Error('Invalid FRED observations');
  const observations = response.observations.map((observation) => ({
    value: toNumber(observation?.value),
    time: timestamp(observation?.date),
  })).filter(({ value, time }) => value !== null && time !== null);
  if (!observations.length) throw new Error('FRED data unavailable');
  const { id, title, region, unit } = indicator;
  return {
    id, title, region, unit,
    value: observations[0].value,
    previous: observations[1]?.value ?? null,
    observedAt: observations[0].time,
    source: CONTEXT_SOURCES.fred,
    mode: 'live',
    timing: 'published',
  };
}

function articleUrl(input) {
  if (typeof input !== 'string') return null;
  try {
    const url = new URL(input);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
  } catch {
    return null;
  }
}

function readArticle(record, symbol) {
  const title = typeof record?.headline === 'string' ? record.headline.trim() : '';
  const publishedAt = typeof record?.datetime === 'number' ? timestamp(record.datetime * 1000) : null;
  if (!title || !publishedAt) return null;
  return {
    id: 'finnhub-' + String(record.id ?? publishedAt),
    title,
    summary: typeof record.summary === 'string' ? record.summary.trim().slice(0, 320) : '',
    source: typeof record.source === 'string' ? record.source : 'Finnhub',
    url: articleUrl(record.url),
    publishedAt,
    symbols: symbol ? [symbol] : [],
  };
}

export async function fetchFinnhubNews(json, symbol, category, token, now) {
  const path = symbol ? '/api/v1/company-news' : '/api/v1/news';
  const params = symbol ? { symbol, from: isoDate(now - 7 * DAY), to: isoDate(now) } : { category };
  const response = await json(endpoint(FINNHUB, path, params), { 'X-Finnhub-Token': token });
  if (!Array.isArray(response)) throw new Error('Invalid Finnhub feed');
  const articles = response.map((record) => readArticle(record, symbol)).filter(Boolean);
  return [...new Map(articles.map((article) => [article.id, article])).values()]
    .sort((first, second) => second.publishedAt.localeCompare(first.publishedAt))
    .slice(0, 24);
}
