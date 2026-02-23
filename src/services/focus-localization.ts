import type { ClusteredEvent, NewsItem } from '@/types';
import type { GdeltArticle } from '@/services/gdelt-intel';

export type FocusMapView =
  | 'global'
  | 'america'
  | 'mena'
  | 'eu'
  | 'asia'
  | 'nepal'
  | 'latam'
  | 'africa'
  | 'oceania';

const NEPAL_BOUNDS = {
  minLat: 26,
  maxLat: 31.5,
  minLon: 80,
  maxLon: 89.5,
};

const NEPAL_TERMS = [
  'nepal',
  'nepali',
  'kathmandu',
  'pokhara',
  'biratnagar',
  'lalitpur',
  'lumbini',
  'mustang',
  'annapurna',
  'everest',
  'himalaya',
  'bagmati',
];

const SOUTH_ASIA_TERMS = [
  ...NEPAL_TERMS,
  'south asia',
  'india',
  'new delhi',
  'bhutan',
  'bangladesh',
  'sri lanka',
  'pakistan',
  'himalayan',
];

const NEPAL_NEIGHBOR_CODES = ['IN', 'CN', 'PK'] as const;

function asLower(text: string | null | undefined): string {
  return (text ?? '').toLowerCase();
}

function containsAnyTerm(text: string, terms: readonly string[]): boolean {
  const lower = asLower(text);
  return terms.some((term) => lower.includes(term));
}

function inNepalBounds(lat: number | undefined, lon: number | undefined): boolean {
  if (lat == null || lon == null) return false;
  return lat >= NEPAL_BOUNDS.minLat &&
    lat <= NEPAL_BOUNDS.maxLat &&
    lon >= NEPAL_BOUNDS.minLon &&
    lon <= NEPAL_BOUNDS.maxLon;
}

function itemMatchesTerms(item: NewsItem, terms: readonly string[]): boolean {
  if (inNepalBounds(item.lat, item.lon)) return true;
  return containsAnyTerm(`${item.title} ${item.source}`, terms);
}

function clusterMatchesTerms(cluster: ClusteredEvent, terms: readonly string[]): boolean {
  if (inNepalBounds(cluster.lat, cluster.lon)) return true;
  if (containsAnyTerm(cluster.primaryTitle, terms)) return true;
  return cluster.allItems.some((item) => itemMatchesTerms(item, terms));
}

function articleMatchesTerms(article: GdeltArticle, terms: readonly string[]): boolean {
  return containsAnyTerm(`${article.title} ${article.source}`, terms);
}

function uniqueByLink<T extends { link?: string; url?: string; title: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const item of items) {
    const key = item.link ?? item.url ?? item.title;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

export function isNepalLocalizedView(view: FocusMapView | string | null | undefined): boolean {
  return view === 'nepal';
}

export function getFocusCountryForView(view: FocusMapView | string | null | undefined): string | null {
  return isNepalLocalizedView(view) ? 'NP' : null;
}

export function getNeighborCountriesForView(
  view: FocusMapView | string | null | undefined
): readonly string[] {
  return isNepalLocalizedView(view) ? NEPAL_NEIGHBOR_CODES : [];
}

export function localizeNewsForView(
  items: NewsItem[],
  options: {
    view: FocusMapView | string | null | undefined;
    asiaFallback?: NewsItem[];
    allowGlobalFallback?: boolean;
    maxFallbackItems?: number;
  }
): NewsItem[] {
  if (!isNepalLocalizedView(options.view)) return items;
  const maxFallbackItems = options.maxFallbackItems ?? 20;
  const allowGlobalFallback = options.allowGlobalFallback ?? true;

  const nepalDirect = items.filter((item) => itemMatchesTerms(item, NEPAL_TERMS));
  if (nepalDirect.length > 0) return uniqueByLink(nepalDirect);

  const southAsia = items.filter((item) => itemMatchesTerms(item, SOUTH_ASIA_TERMS));
  if (southAsia.length > 0) return uniqueByLink(southAsia);

  if (options.asiaFallback && options.asiaFallback.length > 0) {
    const asiaNepal = options.asiaFallback.filter((item) => itemMatchesTerms(item, NEPAL_TERMS));
    if (asiaNepal.length > 0) return uniqueByLink(asiaNepal);

    const asiaRegional = options.asiaFallback.filter((item) => itemMatchesTerms(item, SOUTH_ASIA_TERMS));
    if (asiaRegional.length > 0) return uniqueByLink(asiaRegional);
  }

  if (!allowGlobalFallback) return [];

  const softRegionalTerms = ['asia', 'himalaya', 'india', 'china', 'pakistan', 'bhutan', 'bangladesh', 'monsoon', 'earthquake', 'flood'];
  const softRegional = items.filter((item) => itemMatchesTerms(item, softRegionalTerms));
  if (softRegional.length > 0) {
    return uniqueByLink(softRegional).slice(0, maxFallbackItems);
  }

  if (options.asiaFallback && options.asiaFallback.length > 0) {
    return uniqueByLink(options.asiaFallback).slice(0, maxFallbackItems);
  }

  if (items.length > 0) {
    return uniqueByLink(items).slice(0, maxFallbackItems);
  }

  return [];
}

export function localizeClustersForView(
  clusters: ClusteredEvent[],
  view: FocusMapView | string | null | undefined
): ClusteredEvent[] {
  if (!isNepalLocalizedView(view)) return clusters;

  const nepalDirect = clusters.filter((cluster) => clusterMatchesTerms(cluster, NEPAL_TERMS));
  if (nepalDirect.length > 0) return nepalDirect;

  const southAsia = clusters.filter((cluster) => clusterMatchesTerms(cluster, SOUTH_ASIA_TERMS));
  if (southAsia.length > 0) return southAsia;

  return [];
}

export function localizeGdeltArticlesForView(
  articles: GdeltArticle[],
  view: FocusMapView | string | null | undefined,
  options?: { allowGlobalFallback?: boolean; maxFallbackItems?: number }
): GdeltArticle[] {
  if (!isNepalLocalizedView(view)) return articles;
  const maxFallbackItems = options?.maxFallbackItems ?? 8;
  const allowGlobalFallback = options?.allowGlobalFallback ?? false;

  const nepalDirect = articles.filter((article) => articleMatchesTerms(article, NEPAL_TERMS));
  if (nepalDirect.length > 0) return uniqueByLink(nepalDirect);

  const southAsia = articles.filter((article) => articleMatchesTerms(article, SOUTH_ASIA_TERMS));
  if (southAsia.length > 0) return uniqueByLink(southAsia);

  if (!allowGlobalFallback) return [];

  const softRegionalTerms = ['asia', 'himalaya', 'india', 'china', 'pakistan', 'bhutan', 'bangladesh', 'monsoon', 'earthquake', 'flood'];
  const softRegional = articles.filter((article) => articleMatchesTerms(article, softRegionalTerms));
  if (softRegional.length > 0) {
    return uniqueByLink(softRegional).slice(0, maxFallbackItems);
  }

  if (articles.length > 0) {
    return uniqueByLink(articles).slice(0, maxFallbackItems);
  }

  return [];
}
