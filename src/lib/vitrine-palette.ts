export type NoteTone = { hue: number; saturation: number };

// Find a representative ink colour, not the average of the paper and the ink.
export function noteTone(pixels: ArrayLike<number>): NoteTone | undefined {
  const buckets = Array.from({ length: 12 }, () => ({ weight: 0, support: 0, x: 0, y: 0, saturation: 0 }));
  for (let i = 0; i + 3 < pixels.length; i += 4) {
    const r = pixels[i] / 255, g = pixels[i + 1] / 255, b = pixels[i + 2] / 255;
    const hi = Math.max(r, g, b), lo = Math.min(r, g, b), chroma = hi - lo;
    const light = (hi + lo) / 2;
    if (pixels[i + 3] < 128 || light < .14 || light > .91 || chroma < .065) continue;
    const saturation = chroma / (1 - Math.abs(2 * light - 1));
    const wheel = hi === r ? (g - b) / chroma : hi === g ? (b - r) / chroma + 2 : (r - g) / chroma + 4;
    const hue = (wheel * 60 + 360) % 360;
    const ink = chroma * (.55 + saturation * .45);
    // Pale highlights and paper casts are weaker evidence than midtone ink.
    // Keep a floor so a light but consistently coloured note can still set the tone.
    const midtone = Math.max(0, Math.min(1, (.85 - light) / .35));
    const weight = ink * (.15 + .85 * midtone);
    const angle = hue * Math.PI / 180;
    const bucket = buckets[Math.round(hue / 30) % buckets.length];
    bucket.weight += weight;
    bucket.support += ink;
    bucket.x += Math.cos(angle) * weight;
    bucket.y += Math.sin(angle) * weight;
    bucket.saturation += saturation * weight;
  }
  // Sum neighbours so inks straddling a bucket boundary are not penalised.
  const candidates = buckets.map((bucket, i) => {
    const left = buckets[(i + 11) % 12], right = buckets[(i + 1) % 12];
    return { weight: bucket.weight + .6 * (left.weight + right.weight),
      support: bucket.support + .6 * (left.support + right.support), x: bucket.x + .6 * (left.x + right.x),
      y: bucket.y + .6 * (left.y + right.y), saturation: bucket.saturation + .6 * (left.saturation + right.saturation) };
  });
  const best = candidates.reduce((winner, item) => item.weight > winner.weight ? item : winner);
  if (best.support < Math.max(.1, (pixels.length / 4) * .008)) return undefined;
  return { hue: Math.round((Math.atan2(best.y, best.x) * 180 / Math.PI + 360) % 360) % 360,
    saturation: Math.round(Math.min(66, Math.max(32, 28 + 55 * best.saturation / best.weight))) };
}
