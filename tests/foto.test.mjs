import assert from 'node:assert/strict';
import test from 'node:test';
import { cropSize, cropTransform, detectBanknote, insetQuad, isCropQuad, moveCorner, rotateQuad, warpCrop } from '../src/lib/crop.ts';
import { decodeBackup, encodeBackup } from '../src/lib/backup.ts';
import { matchesNote, seriesKey } from '../src/lib/model.ts';

const q = [[64, 80], [338, 54], [356, 205], [89, 232]];
const p = (x, y) => ({ x, y });
function fixture(outlines, background = [59, 68, 82], ink = [217, 195, 140], textured = false) {
  const width = 420, height = 300;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const inside = outlines.some(quad => quad.every(([a, b], i) => {
      const [c, d] = quad[(i + 1) % 4]; return (c - a) * (y - b) - (d - b) * (x - a) > 0;
    }));
    const ripple = textured ? Math.round(Math.sin(x * .48 + y * .32) * 13 + Math.sin(y * .75) * 8) : 0;
    const mark = inside && x > 140 && x < 272 && y > 104 && y < 180 && Math.sin((x + y) * .2) > .6;
    const i = (y * width + x) * 4;
    for (let c = 0; c < 3; c++) data[i + c] = (inside ? ink[c] : background[c]) + ripple - (mark ? 75 : 0);
    data[i + 3] = 255;
  }
  return { width, height, data };
}
function expectCorners(img, outline, tolerance = 6) {
  const quad = detectBanknote(img);
  assert.ok(quad, 'ein Zuschnitt wurde vorgeschlagen');
  const error = Math.min(...outline.map((_, shift) => Math.max(...quad.map(({ x, y }, i) => {
    const [xx, yy] = outline[(i + shift) % 4];
    return Math.hypot(x * img.width - xx, y * img.height - yy);
  }))));
  assert.ok(error < tolerance, `maximaler Eckfehler ${error.toFixed(2)} px`);
}

test('Scheinränder mit Rotation, Perspektive und Druckmuster', () => {
  expectCorners(fixture([q], undefined, undefined, true), q);
  const alt = [[169, 22], [302, 75], [220, 272], [101, 228]];
  expectCorners(fixture([alt]), alt);
  const taper = [[86, 33], [303, 62], [354, 216], [49, 237]];
  expectCorners(fixture([taper], [185, 113, 140], [110, 156, 140]), taper);
});

test('Kein Vorschlag bei einfarbigem Bild, abgeschnittenem Schein oder zwei gleich starken Scheinen', () => {
  assert.equal(detectBanknote(fixture([])), undefined);
  assert.equal(detectBanknote(fixture([[[-20, 70], [332, 70], [332, 218], [-20, 218]]])), undefined);
  assert.equal(detectBanknote(fixture([[[76, 20], [340, 20], [340, 123], [76, 123]],
    [[76, 172], [340, 172], [340, 275], [76, 275]]])), undefined);
});

test('Manuelle Griffe bleiben im Bild und können sich nicht kreuzen', () => {
  const manual = insetQuad();
  assert.equal(moveCorner(manual, 0, .99, .99), manual);
  assert.deepEqual(moveCorner(manual, 0, -1, .05)[0], p(0, .05));
  let turn = manual;
  for (let i = 0; i < 4; i++) { turn = rotateQuad(turn); assert.ok(isCropQuad(turn)); }
  turn.forEach((a, i) => assert.ok(Math.hypot(a.x - manual[i].x, a.y - manual[i].y) < 1e-10));
});

test('Perspektivkorrektur ordnet die Ecken richtig zu, begrenzt die Größe und lässt keine Löcher', () => {
  const q = [p(.1, .19), p(.74, .12), p(.87, .72), p(.16, .81)];
  const map = cropTransform(q);
  [[0, 0], [1, 0], [1, 1], [0, 1]].forEach(([u, v], i) => {
    const a = map(u, v); assert.ok(Math.hypot(q[i].x - a.x, q[i].y - a.y) < 1e-10);
  });
  assert.equal(cropSize(q, 4000, 2600, 1000).width, 1000);
  const source = { width: 10, height: 10, data: new Uint8ClampedArray(400) };
  for (let i = 0; i < 100; i++) source.data.set([(i % 10) * 20, Math.floor(i / 10) * 20, 115, 255], i * 4);
  const target = { width: 11, height: 6, data: new Uint8ClampedArray(11 * 6 * 4) };
  warpCrop(source, target, q);
  for (let i = 3; i < target.data.length; i += 4) assert.equal(target.data[i], 255);
  assert.ok(target.data[0] < target.data[10 * 4]);
  assert.ok(target.data[1] < target.data[11 * 5 * 4 + 1]);
});

test('Herkunft ist durchsuchbar, bleibt im JSON-Backup und ist für alte Backups optional', async () => {
  const labels = { country: 'Deutschland', currency: 'Euro', name: 'Europa-Serie' };
  const series = { ...labels, id: 'serie', key: seriesKey(labels), expected: ['5'] };
  const note = { id: 'schein', seriesId: 'serie', denomination: '5', originNote: 'Flohmarkt in Köln\nAugust 2025', widthMm: '120', heightMm: '65' };
  assert.ok(matchesNote(note, series, 'köln flohmarkt'));
  const roundtrip = async note => (await decodeBackup(JSON.parse(await (await encodeBackup({ series: [series], notes: [note], photos: [] })).text()))).notes[0];
  const result = await roundtrip(note);
  assert.equal(result.originNote, note.originNote);
  assert.equal(result.widthMm, '120');
  assert.equal((await roundtrip({ ...note, originNote: undefined })).originNote, undefined);
  await assert.rejects(roundtrip({ ...note, originNote: 'x'.repeat(2001) }), /Herkunft/);
});
