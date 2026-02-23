import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));

const appSource = readFileSync(resolve(__dirname, '../src/App.ts'), 'utf-8');
const mapSource = readFileSync(resolve(__dirname, '../src/components/Map.ts'), 'utf-8');
const deckSource = readFileSync(resolve(__dirname, '../src/components/DeckGLMap.ts'), 'utf-8');
const mapContainerSource = readFileSync(resolve(__dirname, '../src/components/MapContainer.ts'), 'utf-8');
const urlStateSource = readFileSync(resolve(__dirname, '../src/utils/urlState.ts'), 'utf-8');

describe('nepal localized view wiring', () => {
  it('includes nepal in all map view type unions', () => {
    assert.match(mapContainerSource, /export type MapView =[^\n]*'nepal'/);
    assert.match(mapSource, /export type MapView =[^\n]*'nepal'/);
    assert.match(deckSource, /export type DeckMapView =[^\n]*'nepal'/);
  });

  it('adds nepal to URL view parsing whitelist', () => {
    assert.match(urlStateSource, /const VIEW_VALUES: MapView\[\] = \[[^\]]*'nepal'[^\]]*\]/s);
  });

  it('adds nepal view presets for both map implementations', () => {
    assert.match(
      deckSource,
      /nepal:\s*\{\s*longitude:\s*84\.124,\s*latitude:\s*28\.3949,\s*zoom:\s*6\s*\}/
    );

    assert.match(
      mapSource,
      /nepal:\s*\{\s*zoom:\s*4\.2,\s*pan:\s*\{\s*x:\s*-270,\s*y:\s*48\s*\}\s*\}/
    );
  });

  it('adds nepal option to header and deck map selectors', () => {
    assert.match(appSource, /<option value="nepal">\$\{t\('components\.deckgl\.views\.nepal'\)\}<\/option>/);
    assert.match(deckSource, /<option value="nepal">\$\{t\('components\.deckgl\.views\.nepal'\)\}<\/option>/);
  });

  it('defines nepal view label in every locale bundle', () => {
    const localeDir = resolve(__dirname, '../src/locales');
    const localeFiles = readdirSync(localeDir).filter((name) => name.endsWith('.json'));

    for (const file of localeFiles) {
      const localeJson = JSON.parse(readFileSync(resolve(localeDir, file), 'utf-8'));
      const label = localeJson?.components?.deckgl?.views?.nepal;
      assert.equal(typeof label, 'string', `${file} is missing components.deckgl.views.nepal`);
      assert.notEqual(label.trim(), '', `${file} has empty components.deckgl.views.nepal`);
    }
  });
});
