import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));

const appSource = readFileSync(resolve(__dirname, '../src/App.ts'), 'utf-8');
const focusSource = readFileSync(resolve(__dirname, '../src/services/focus-localization.ts'), 'utf-8');
const gdeltPanelSource = readFileSync(resolve(__dirname, '../src/components/GdeltIntelPanel.ts'), 'utf-8');
const ciiPanelSource = readFileSync(resolve(__dirname, '../src/components/CIIPanel.ts'), 'utf-8');
const riskPanelSource = readFileSync(resolve(__dirname, '../src/components/StrategicRiskPanel.ts'), 'utf-8');
const countriesSource = readFileSync(resolve(__dirname, '../src/config/countries.ts'), 'utf-8');
const ciiServiceSource = readFileSync(resolve(__dirname, '../src/services/country-instability.ts'), 'utf-8');
const crossModuleSource = readFileSync(resolve(__dirname, '../src/services/cross-module-integration.ts'), 'utf-8');
const feedsSource = readFileSync(resolve(__dirname, '../src/config/feeds.ts'), 'utf-8');
const predictionSource = readFileSync(resolve(__dirname, '../src/services/prediction/index.ts'), 'utf-8');
const entitiesSource = readFileSync(resolve(__dirname, '../src/config/entities.ts'), 'utf-8');
const geoSource = readFileSync(resolve(__dirname, '../src/config/geo.ts'), 'utf-8');
const geoHubSource = readFileSync(resolve(__dirname, '../src/services/geo-hub-index.ts'), 'utf-8');
const serverSharedSource = readFileSync(resolve(__dirname, '../server/worldmonitor/intelligence/v1/_shared.ts'), 'utf-8');
const serverRiskSource = readFileSync(resolve(__dirname, '../server/worldmonitor/intelligence/v1/get-risk-scores.ts'), 'utf-8');

describe('Nepal localization wiring', () => {
  it('adds a reusable focus-localization service', () => {
    assert.match(focusSource, /export function isNepalLocalizedView/);
    assert.match(focusSource, /export function localizeNewsForView/);
    assert.match(focusSource, /export function localizeClustersForView/);
    assert.match(focusSource, /export function localizeGdeltArticlesForView/);
    assert.match(focusSource, /'kathmandu'/);
  });

  it('wires focus localization into App news and panel state flow', () => {
    assert.match(appSource, /private activeMapView: MapView/);
    assert.match(appSource, /private applyLocalizationForMapView\(view: MapView/);
    assert.match(appSource, /localizeNewsForView\(/);
    assert.match(appSource, /localizeClustersForView\(/);
    assert.match(appSource, /setCountryFocus\(focusCountry\)/);
    assert.match(appSource, /setMapView\(view\)/);
    assert.match(appSource, /fetchCountryMarkets\('Nepal'\)/);
  });

  it('makes GDELT panel view-aware and localized', () => {
    assert.match(gdeltPanelSource, /private mapView: FocusMapView = 'global'/);
    assert.match(gdeltPanelSource, /public setMapView\(view: FocusMapView\)/);
    assert.match(gdeltPanelSource, /localizeGdeltArticlesForView/);
    assert.match(gdeltPanelSource, /AND \(Nepal OR Kathmandu OR Pokhara OR "South Asia" OR Himalaya OR India OR Bhutan\)/);
    assert.match(gdeltPanelSource, /if \(this\.mapView === 'nepal' && data\.articles\.length === 0\)/);
  });

  it('adds country focus hooks to CII and strategic risk panels', () => {
    assert.match(ciiPanelSource, /private focusCountryCode: string \| null = null/);
    assert.match(ciiPanelSource, /public setCountryFocus\(countryCode: string \| null\)/);
    assert.match(riskPanelSource, /private focusCountryCode: string \| null = null/);
    assert.match(riskPanelSource, /public setCountryFocus\(countryCode: string \| null\)/);
  });

  it('adds Nepal to country instability registries and South Asia grouping', () => {
    assert.match(countriesSource, /NP:\s*'Nepal'/);
    assert.match(ciiServiceSource, /NP:\s*\['nepal', 'kathmandu', 'pokhara', 'nepali'\]/);
    assert.match(ciiServiceSource, /NPL:\s*'NP'/);
    assert.match(ciiServiceSource, /'South Asia':\s*\['PK', 'IN', 'NP'\]/);
    assert.match(ciiServiceSource, /NP:\s*\[26,\s*31\.8,\s*80,\s*89\]/);
    assert.match(crossModuleSource, /south_asia:\s*\['IN', 'NP', 'PK', 'MM'\]/);
    assert.match(serverSharedSource, /NP:\s*'Nepal'/);
    assert.match(serverRiskSource, /NP:\s*18/);
    assert.match(serverRiskSource, /NP:\s*1\.1/);
  });

  it('adds Nepal-focused feed sources for stronger localization', () => {
    assert.match(feedsSource, /'Kathmandu Post':\s*3/);
    assert.match(feedsSource, /'Nepal National News':\s*3/);
    assert.match(feedsSource, /'Nepal Monitor':\s*3/);
    assert.match(feedsSource, /'Nepal Security Monitor':\s*3/);
    assert.match(feedsSource, /\{ name: 'Kathmandu Post', url:/);
    assert.match(feedsSource, /\{ name: 'Nepal National News', url:/);
    assert.match(feedsSource, /\{ name: 'Nepal Monitor', url:/);
    assert.match(feedsSource, /\{ name: 'Nepal Security Monitor', url:/);
  });

  it('adds Nepal mapping for prediction-market filtering', () => {
    assert.match(predictionSource, /'Nepal':\s*\['asia', 'geopolitics', 'world', 'elections'\]/);
    assert.match(predictionSource, /'nepal':\s*\['nepali', 'kathmandu', 'himalaya'\]/);
  });

  it('adds Nepal hotspots and entity references for extraction/local inference', () => {
    assert.match(entitiesSource, /id:\s*'NP'/);
    assert.match(entitiesSource, /name:\s*'Nepal'/);
    assert.match(geoSource, /id:\s*'kathmandu'/);
    assert.match(geoHubSource, /id:\s*'kathmandu'/);
  });
});
