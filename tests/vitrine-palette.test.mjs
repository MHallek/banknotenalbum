import test from 'node:test';
import assert from 'node:assert/strict';
import { noteTone } from '../src/lib/vitrine-palette.ts';
import { readFile } from 'node:fs/promises';

const pixels = (...sets) => new Uint8ClampedArray(sets.flatMap(([count, ...rgba]) => Array.from({length: count}, () => rgba).flat()));

test('Vitrine: light paper and neutral ink do not overpower the blue ink', () => {
  const tone = noteTone(pixels([360,245,246,244,255],[60,43,123,169,255],[90,28,28,28,255]));
  assert.ok(tone?.hue >= 190 && tone?.hue <= 210);
  assert.ok(tone?.saturation >= 32 && tone?.saturation <= 66);
});
test('Vitrine: hues straddling 0° still produce red', () => {
  const tone = noteTone(pixels([100,190,85,103,255],[100,190,104,85,255]));
  assert.ok(tone && (tone.hue <= 12 || tone.hue >= 348));
});
test('Vitrine: grey, transparent or nearly absent inks use fallback', () => {
  assert.equal(noteTone(pixels([1000,155,155,155,255],[400,255,0,0,0],[1,0,160,210,255])),undefined);
  assert.equal(noteTone([]), undefined);
});
test('Atlas: hover overlay does not transform or intercept input', async () => {
  const css = await readFile(new URL('../src/components/Atlas.css', import.meta.url), 'utf8');
  const hover = css.match(/\.atlas-hover-shape\s*\{([^}]+)\}/)?.[1];
  assert.ok(hover?.includes('pointer-events:none'));
  assert.doesNotMatch(hover, /transform|animation/);
});
