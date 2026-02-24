import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));

const feedsSource = readFileSync(resolve(__dirname, '../src/config/feeds.ts'), 'utf-8');
const appSource = readFileSync(resolve(__dirname, '../src/App.ts'), 'utf-8');
const apiSource = readFileSync(resolve(__dirname, '../api/nepal-news.js'), 'utf-8');


describe('Nepal backend feed bundles', () => {
  it('defines a backend Nepal feed aggregator endpoint with curated topics', () => {
    assert.match(apiSource, /SUPPORTED_TOPICS/);
    assert.match(apiSource, /'general'/);
    assert.match(apiSource, /'world'/);
    assert.match(apiSource, /'security'/);
    assert.match(apiSource, /'government'/);
    assert.match(apiSource, /'economy'/);
    assert.match(apiSource, /'finance'/);
    assert.match(apiSource, /'markets'/);
    assert.match(apiSource, /'energy'/);
    assert.match(apiSource, /'disaster'/);
    assert.match(apiSource, /'southasia'/);
    assert.match(apiSource, /'asia'/);
    assert.match(apiSource, /'middleeast'/);
    assert.match(apiSource, /'africa'/);
    assert.match(apiSource, /'latam'/);
    assert.match(apiSource, /'election'/);
    assert.match(apiSource, /'development'/);
    assert.match(apiSource, /'social'/);
    assert.match(apiSource, /'thinktanks'/);
    assert.match(apiSource, /MIN_TOPIC_ITEMS/);
    assert.match(apiSource, /TOPIC_FALLBACKS/);
    assert.match(apiSource, /TOPIC_RELEVANCE_RULES/);
    assert.match(apiSource, /DEFAULT_SOURCE_CAP/);
    assert.match(apiSource, /https:\/\/kathmandupost\.com\/rss/);
    assert.match(apiSource, /https:\/\/risingnepaldaily\.com\/rss/);
    assert.match(apiSource, /https:\/\/english\.onlinekhabar\.com\/feed/);
    assert.match(apiSource, /https:\/\/www\.nepalnews\.com\/feed\//);
    assert.match(apiSource, /news\.google\.com\/rss\/search\?q=/);
  });

  it('adds Nepal focus category overrides that use backend endpoint bundles', () => {
    assert.match(feedsSource, /const nepalNews = \(topic: string, limit = 60, sourceCap = 14\)/);
    assert.match(feedsSource, /export const NEPAL_FOCUS_FEED_OVERRIDES/);
    assert.match(feedsSource, /politics:\s*\[/);
    assert.match(feedsSource, /middleeast:\s*\[/);
    assert.match(feedsSource, /asia:\s*\[/);
    assert.match(feedsSource, /gov:\s*\[/);
    assert.match(feedsSource, /thinktanks:\s*\[/);
    assert.match(feedsSource, /africa:\s*\[/);
    assert.match(feedsSource, /latam:\s*\[/);
    assert.match(feedsSource, /nepalNews\('world'/);
    assert.match(feedsSource, /nepalNews\('middleeast'/);
    assert.match(feedsSource, /nepalNews\('africa'/);
    assert.match(feedsSource, /nepalNews\('latam'/);
    assert.match(feedsSource, /nepalNews\('energy'/);
    assert.match(feedsSource, /nepalNews\('finance'/);
    assert.match(feedsSource, /nepalNews\('thinktanks'/);
    assert.match(feedsSource, /nepalNews\('election'/);
    assert.match(feedsSource, /nepalNews\('development'/);
    assert.match(feedsSource, /nepalNews\('social'/);
    assert.match(feedsSource, /nepalNews\('security'/);
    assert.match(feedsSource, /nepalNews\('government'/);
    assert.match(feedsSource, /nepalNews\('economy'/);
  });

  it('defines Nepal-specific intel source bundles', () => {
    assert.match(feedsSource, /export const NEPAL_INTEL_SOURCES: Feed\[\]/);
    assert.match(feedsSource, /\{ name: 'Nepal Security Wire', url: nepalNews\('security'/);
    assert.match(feedsSource, /\{ name: 'Nepal Analysis Wire', url: nepalNews\('analysis'/);
    assert.match(feedsSource, /\{ name: 'Nepal Gov Wire', url: nepalNews\('government'/);
  });

  it('switches category and intel feed bundles when Nepal view is active', () => {
    assert.match(appSource, /private getCategoryFeedsForActiveView\(/);
    assert.match(appSource, /NEPAL_FOCUS_FEED_OVERRIDES\[category\]/);
    assert.match(appSource, /private getIntelSourcesForActiveView\(\)/);
    assert.match(appSource, /if \(isNepalLocalizedView\(this\.activeMapView\)\) return NEPAL_INTEL_SOURCES;/);
    assert.match(appSource, /feeds: this\.getCategoryFeedsForActiveView\(key, feeds\)/);
    assert.match(appSource, /const enabledIntelSources = this\.getIntelSourcesForActiveView\(\)/);
    assert.match(appSource, /private dedupeNepalNewsAcrossCategories\(\)/);
    assert.match(appSource, /this\.dedupeNepalNewsAcrossCategories\(\);/);
  });
});
