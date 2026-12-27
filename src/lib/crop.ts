// Geometrische Kantenerkennung, keine Identifizierung der Banknote.
export type Point = { x: number; y: number };
export type Quad = [Point, Point, Point, Point];
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const cross = (a: Point, b: Point, c: Point) => (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
const area = (q: Quad) => Math.abs(q.reduce((s, a, i) => {
  const b = q[(i + 1) % 4];
  return s + a.x * b.y - b.x * a.y;
}, 0)) / 2;

export function insetQuad(pad = 0.10): Quad {
  return [{ x: pad, y: pad }, { x: 1 - pad, y: pad }, { x: 1 - pad, y: 1 - pad }, { x: pad, y: 1 - pad }];
}
export function isCropQuad(q: Quad) {
  return q.every((p, i) => p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1 && cross(p, q[(i + 1) % 4], q[(i + 2) % 4]) > 0.00025)
    && area(q) > 0.001;
}
export function moveCorner(q: Quad, i: number, x: number, y: number): Quad {
  const next: Quad = [...q];
  next[i] = { x: clamp(x, 0, 1), y: clamp(y, 0, 1) };
  return isCropQuad(next) ? next : q;
}
export function rotateQuad(q: Quad): Quad {
  const turn = ({ x, y }: Point) => ({ x: 1 - y, y: x });
  return [turn(q[3]), turn(q[0]), turn(q[1]), turn(q[2])];
}
function ordered(q: Quad): Quad {
  if (cross(q[0], q[1], q[2]) < 0) q = [q[0], q[3], q[2], q[1]];
  const start = q.reduce((best, p, i) => p.x + p.y < q[best].x + q[best].y ? i : best, 0);
  return [q[start], q[(start + 1) % 4], q[(start + 2) % 4], q[(start + 3) % 4]];
}

// Rechteck -> Quellviereck. Bildpunkte werden invers abgetastet, damit keine Löcher entstehen.
export function cropTransform(q: Quad) {
  const [a, b, c, d] = q;
  const dx1 = b.x - c.x, dx2 = d.x - c.x, dx3 = a.x - b.x + c.x - d.x;
  const dy1 = b.y - c.y, dy2 = d.y - c.y, dy3 = a.y - b.y + c.y - d.y;
  const det = dx1 * dy2 - dx2 * dy1;
  if (!isCropQuad(q) || Math.abs(det) < 0.000001) throw new Error('Ziehe die vier Ecken so, dass sich die Kanten nicht kreuzen.');
  const g = (dx3 * dy2 - dx2 * dy3) / det, h = (dx1 * dy3 - dx3 * dy1) / det;
  const xx = b.x - a.x + g * b.x, xy = d.x - a.x + h * d.x;
  const yx = b.y - a.y + g * b.y, yy = d.y - a.y + h * d.y;
  return (u: number, v: number): Point => {
    const k = 1 + g * u + h * v;
    return { x: (xx * u + xy * v + a.x) / k, y: (yx * u + yy * v + a.y) / k };
  };
}
export function cropSize(q: Quad, sourceWidth: number, sourceHeight: number, maxEdge: number) {
  const p = q.map(({ x, y }) => ({ x: x * sourceWidth, y: y * sourceHeight }));
  // Ohne bekannte Originalmaße ist das Seitenverhältnis eine Annäherung.
  const w = (distance(p[0], p[1]) + distance(p[2], p[3])) / 2;
  const h = (distance(p[1], p[2]) + distance(p[3], p[0])) / 2;
  const s = Math.min(1, maxEdge / Math.max(w, h));
  return { width: Math.max(1, Math.round(w * s)), height: Math.max(1, Math.round(h * s)) };
}
export function warpCrop(source: ImageData, target: ImageData, q: Quad) {
  const project = cropTransform(q);
  const { width: sw, height: sh, data: input } = source;
  const { width, height, data: output } = target;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const p = project((x + 0.5) / width, (y + 0.5) / height);
    const sx = clamp(p.x * sw - 0.5, 0, sw - 1), sy = clamp(p.y * sh - 0.5, 0, sh - 1);
    const x0 = Math.floor(sx), y0 = Math.floor(sy);
    const fx = sx - x0, fy = sy - y0;
    const a = (y0 * sw + x0) * 4;
    const dx = x0 + 1 < sw ? 4 : 0, dy = y0 + 1 < sh ? sw * 4 : 0;
    const out = (y * width + x) * 4;
    for (let c = 0; c < 4; c++) {
      const i = a + c;
      output[out + c] = (input[i] * (1 - fx) + input[i + dx] * fx) * (1 - fy)
        + (input[i + dy] * (1 - fx) + input[i + dy + dx] * fx) * fy;
    }
  }
}

type Line = { angle: number; nx: number; ny: number; rho: number; votes: number };
const bins = 90;
const normals = Array.from({ length: bins }, (_, i) => ({ nx: Math.cos(Math.PI * i / bins), ny: Math.sin(Math.PI * i / bins) }));
const angleDistance = (a: number, b: number) => Math.min(Math.abs(a - b), bins - Math.abs(a - b));
function intersect(a: Pick<Line, 'nx' | 'ny' | 'rho'>, b: Pick<Line, 'nx' | 'ny' | 'rho'>): Point {
  const d = a.nx * b.ny - a.ny * b.nx;
  return { x: (a.rho * b.ny - a.ny * b.rho) / d, y: (a.nx * b.rho - a.rho * b.nx) / d };
}
function quadDelta(a: Quad, b: Quad) {
  return Math.min(...a.map((_, j) => a.reduce((s, p, i) => s + distance(p, b[(i + j) % 4]), 0) / 4));
}

// Wendet eine gradientengeführte Hough-Transformation nur auf ein kleines Vorschaubild an.
// Der längste Rand sollte ca. 420 px haben; bei schwachen/mehrdeutigen Kanten keine Vermutung.
export function detectBanknote({ data, width: w, height: h }: ImageData): Quad | undefined {
  if (Math.min(w, h) < 32 || Math.max(w, h) > 520) return undefined;
  const diagonal = Math.hypot(w, h), short = Math.min(w, h);
  const r = Math.ceil(diagonal / 2) + 7, stride = r * 2 + 1;
  const cx = (w - 1) / 2, cy = (h - 1) / 2;
  const blur = new Uint8ClampedArray(data.length), scan = new Uint8ClampedArray(data.length);
  // Glättet Treppenstufen, damit schräg liegende Kanten nicht in 0°-/45°-Segmente zerfallen.
  blur.set(data); scan.set(data);
  for (let y = 0; y < h; y++) for (let x = 1; x < w - 1; x++) for (let c = 0; c < 3; c++) {
    const i = (y * w + x) * 4 + c;
    blur[i] = (data[i - 4] + 2 * data[i] + data[i + 4]) / 4;
  }
  const row = 4 * w;
  for (let i = row; i < blur.length - row; i += 4) for (let c = 0; c < 3; c++) {
    const j = i + c;
    scan[j] = (blur[j - row] + 2 * blur[j] + blur[j + row]) / 4;
  }
  const strength = new Float32Array(w * h), direction = new Uint8Array(w * h);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x;
    let best = 0, gx = 0, gy = 0;
    for (let c = 0; c < 3; c++) {
      const p = i * 4 + c;
      const u = scan[p - row - 4], v = scan[p - row + 4], s = scan[p + row - 4], t = scan[p + row + 4];
      const dx = v + t - u - s + 2 * (scan[p + 4] - scan[p - 4]);
      const dy = s + t - u - v + 2 * (scan[p + row] - scan[p - row]);
      const m = dx * dx + dy * dy;
      if (m > best) { best = m; gx = dx; gy = dy; }
    }
    if (best < 48 * 48) continue;
    strength[i] = Math.sqrt(best) / 4;
    direction[i] = (Math.round(Math.atan2(gy, gx) * bins / Math.PI) + bins) % bins;
  }
  const acc = new Float32Array(bins * stride);
  for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) {
    const i = y * w + x, m = strength[i];
    if (m < 17) continue;
    const a = direction[i], { nx, ny } = normals[a];
    const step = Math.abs(nx) > 0.91 ? 1 : Math.abs(ny) > 0.91 ? w : Math.sign(nx) + w;
    if (m < strength[i - step] || m < strength[i + step]) continue;
    const weight = Math.min(4, m / 24);
    for (let delta = -6; delta <= 6; delta++) {
      const bin = (a + delta + bins) % bins, n = normals[bin];
      const j = bin * stride + r + Math.round(n.nx * (x - cx) + n.ny * (y - cy));
      acc[j] += weight * (7 - Math.abs(delta)) / 7;
    }
  }
  const peaks: Line[] = [];
  for (let a = 0; a < bins; a++) for (let j = 3; j < stride - 3; j++) {
    const i = a * stride + j;
    if (acc[i] < acc[i - 1] || acc[i] < acc[i + 1]) continue;
    const votes = acc[i] + 0.65 * (acc[i - 1] + acc[i + 1]);
    if (votes < Math.max(9, short * 0.09)) continue;
    peaks.push({ angle: a, rho: j - r, ...normals[a], votes });
  }
  const lines: Line[] = [];
  for (const p of peaks.sort((a, b) => b.votes - a.votes)) {
    const similar = (q: Line) => angleDistance(p.angle, q.angle) <= 3 && Math.abs(p.rho - (p.nx * q.nx + p.ny * q.ny >= 0 ? q.rho : -q.rho)) < 7;
    if (lines.some(similar) || lines.filter(q => angleDistance(p.angle, q.angle) <= 3).length >= 8) continue;
    lines.push(p);
    if (lines.length === 34) break;
  }
  const pairs: [Line, Line][] = [];
  for (let j = 0; j < lines.length; j++) for (let i = 0; i < j; i++) {
    const a = lines[i], b = lines[j];
    const sep = Math.abs(a.rho - (a.nx * b.nx + a.ny * b.ny >= 0 ? b.rho : -b.rho));
    if (angleDistance(a.angle, b.angle) <= 15 && sep > short * 0.105) pairs.push([a, b]);
  }
  const pixel = (x: number, y: number) => 4 * (clamp(Math.round(y), 0, h - 1) * w + clamp(Math.round(x), 0, w - 1));
  function support(start: Point, end: Point) {
    const len = distance(start, end), nx = (start.y - end.y) / len, ny = (end.x - start.x) / len;
    let count = 0, quality = 0, colored = 0;
    const segments = [0, 0, 0];
    for (let i = 0; i < 21; i++) {
      const t = 0.075 + i * 0.85 / 20, x = start.x + (end.x - start.x) * t, y = start.y + (end.y - start.y) * t;
      let best = 0, shift = 0;
      for (let d = -3; d <= 3; d++) {
        const xx = Math.round(x + d * nx), yy = Math.round(y + d * ny);
        if (xx <= 0 || xx >= w - 1 || yy <= 0 || yy >= h - 1) continue;
        const j = yy * w + xx;
        const n = normals[direction[j]];
        const aligned = Math.abs(nx * n.nx + ny * n.ny);
        const s = aligned > 0.87 ? strength[j] - 1.6 * Math.abs(d) : 0;
        if (s > best) { best = s; shift = d; }
      }
      if (best < 19) continue;
      count++; segments[Math.floor(i / 7)]++;
      quality += Math.min(1, best / 55);
      const a = pixel(x + (shift + 3.5) * nx, y + (shift + 3.5) * ny);
      const b = pixel(x + (shift - 3.5) * nx, y + (shift - 3.5) * ny);
      const contrast = Math.max(Math.abs(data[a] - data[b]), Math.abs(data[a + 1] - data[b + 1]), Math.abs(data[a + 2] - data[b + 2]));
      colored += Math.min(1, contrast / 58);
    }
    return count < 11 || segments.some(n => n < 2) ? 0 : (0.55 * count + 0.23 * quality + 0.22 * colored) / 21;
  }
  const candidates: { q: Quad; score: number }[] = [];
  for (let j = 0; j < pairs.length; j++) for (let i = 0; i < j; i++) {
    const [a, b] = pairs[i], [c, d] = pairs[j];
    if (Math.min(angleDistance(a.angle, c.angle), angleDistance(a.angle, d.angle), angleDistance(b.angle, c.angle), angleDistance(b.angle, d.angle)) < 18) continue;
    const q = ordered([intersect(a, c), intersect(b, c), intersect(b, d), intersect(a, d)].map(p => ({ x: p.x + cx, y: p.y + cy })) as Quad);
    if (q.some((p, k) => p.x < 1 || p.x > w - 2 || p.y < 1 || p.y > h - 2 || cross(p, q[(k + 1) % 4], q[(k + 2) % 4]) < 10)) continue;
    const coverage = area(q) / (w * h);
    if (coverage < 0.10 || coverage > 0.97) continue;
    const lengths = q.map((p, k) => distance(p, q[(k + 1) % 4]));
    if (Math.min(...lengths) < short * 0.12 || Math.min(lengths[0], lengths[2]) / Math.max(lengths[0], lengths[2]) < 0.45 || Math.min(lengths[1], lengths[3]) / Math.max(lengths[1], lengths[3]) < 0.45) continue;
    const aspect = Math.sqrt((lengths[0] * lengths[2]) / (lengths[1] * lengths[3]));
    if (aspect < 0.25 || aspect > 4) continue;
    const votes: number[] = [];
    for (let k = 0; k < 4; k++) {
      const s = support(q[k], q[(k + 1) % 4]);
      if (s < 0.49) break;
      votes.push(s);
    }
    if (votes.length !== 4) continue;
    const shape = Math.max(aspect, 1 / aspect);
    const score = 0.25 * Math.min(...votes) + 0.51 * votes.reduce((s, v) => s + v / 4, 0)
      + 0.22 * Math.sqrt(coverage) + 0.02 * Math.min(1, (shape - 1) / 0.5);
    if (score > 0.67) candidates.push({ q, score });
  }
  candidates.sort((a, b) => b.score - a.score);
  const best = candidates[0];
  if (!best || candidates.some(c => best.score - c.score < 0.035 && quadDelta(c.q, best.q) > 0.085 * short)) return undefined;
  // Richtet das Raster der Hough-Linien an den echten Kantenpixeln aus (besonders bei Schräglage).
  const fitSide = (a: Point, b: Point) => {
    const length = distance(a, b), nx = (a.y - b.y) / length, ny = (b.x - a.x) / length;
    const points: { t: number; d: number }[] = [];
    for (let i = 0; i < 31; i++) {
      const t = 0.07 + 0.86 * i / 30;
      const x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t;
      let max = 20, point: { t: number; d: number } | undefined;
      for (let delta = -5; delta <= 5; delta++) {
        const xx = Math.round(x + delta * nx), yy = Math.round(y + delta * ny);
        if (xx < 1 || xx >= w - 1 || yy < 1 || yy >= h - 1) continue;
        const idx = yy * w + xx, norm = normals[direction[idx]];
        if (Math.abs(nx * norm.nx + ny * norm.ny) < 0.94) continue;
        const d = (xx - x) * nx + (yy - y) * ny, weight = strength[idx] - 5 * Math.abs(d);
        if (weight > max) { max = weight; point = { t, d }; }
      }
      if (point) points.push(point);
    }
    function fit(samples: typeof points): [number, number] {
      const n = samples.length;
      if (n < 14) return [0, 0];
      let t = 0, d = 0, tt = 0, td = 0;
      for (const p of samples) { t += p.t; d += p.d; tt += p.t * p.t; td += p.t * p.d; }
      const det = n * tt - t * t;
      if (det < n * n * 0.012) return [0, 0];
      return [(tt * d - t * td) / det, (n * td - t * d) / det];
    }
    const [offset, drift] = fit(points);
    const [start, shift] = fit(points.filter(p => Math.abs(p.d - offset - drift * p.t) < 2.2));
    const a2 = { x: a.x + start * nx, y: a.y + start * ny };
    const b2 = { x: b.x + (start + shift) * nx, y: b.y + (start + shift) * ny };
    const x = (a2.y - b2.y) / length, y = (b2.x - a2.x) / length;
    return { nx: x, ny: y, rho: x * a2.x + y * a2.y };
  };
  const edges = best.q.map((a, i) => fitSide(a, best.q[(i + 1) % 4]));
  const refined = edges.map((b, i) => intersect(edges[(i + 3) % 4], b)) as Quad;
  const usable = refined.every((p, i) => p.x >= 0 && p.x < w && p.y >= 0 && p.y < h && distance(p, best.q[i]) <= 5
    && support(p, refined[(i + 1) % 4]) >= 0.48);
  const border = usable ? refined : best.q;
  return border.map(p => ({ x: (p.x + 0.5) / w, y: (p.y + 0.5) / h })) as Quad;
}
