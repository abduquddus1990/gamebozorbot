// "Bu qaysi davlat?" uchun ma'lumot: Natural Earth (world-atlas, ochiq) va flag-icons (MIT) dan geo.json + public/flags yasaydi.
// npm pack world-atlas@2 flag-icons@7 → ochib, yo'llarni argument qilib bering.
// node build.mjs <data.ts> <countries-50m.json> <countries-110m.json> <flagsDir> <outGeoJson> <outFlagsDir>
import { readFileSync, writeFileSync, copyFileSync, mkdirSync } from 'node:fs';
const [dataTs, f50, f110, flagsDir, outGeo, outFlags] = process.argv.slice(2);
const rows = [...readFileSync(dataTs, 'utf8').matchAll(/\['([a-z]{2})', (\d+), /g)].map((m) => ({ code: m[1], num: +m[2] }));
console.log('davlatlar:', rows.length);

function decode(topo) {
  const { scale, translate } = topo.transform;
  const arcs = topo.arcs.map((a) => { let x = 0, y = 0; return a.map(([dx, dy]) => { x += dx; y += dy; return [x * scale[0] + translate[0], y * scale[1] + translate[1]]; }); });
  const ring = (idx) => { const out = []; for (const i of idx) { const a = i >= 0 ? arcs[i] : arcs[~i].slice().reverse(); out.push(...(out.length ? a.slice(1) : a)); } return out; };
  const feats = new Map();
  for (const g of topo.objects.countries.geometries) {
    const polys = g.type === 'Polygon' ? [g.arcs] : g.type === 'MultiPolygon' ? g.arcs : [];
    feats.set(+g.id, [...(feats.get(+g.id) ?? []), ...polys.map((p) => p.map(ring))]);
  }
  return feats;
}
const area = (r) => { let s = 0; for (let i = 0; i < r.length; i++) { const [x1, y1] = r[i], [x2, y2] = r[(i + 1) % r.length]; s += x1 * y2 - x2 * y1; } return s / 2; };
const centroid = (r) => { let x = 0, y = 0; for (const p of r) { x += p[0]; y += p[1]; } return [x / r.length, y / r.length]; };
function dp(pts, eps) {
  if (pts.length > 4) { const m = pts.length >> 1; return [...dp1(pts.slice(0, m + 1), eps).slice(0, -1), ...dp1(pts.slice(m), eps)]; }
  return pts;
}
function dp1(pts, eps) {
  if (pts.length < 4) return pts;
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const st = [[0, pts.length - 1]];
  while (st.length) { const [a, b] = st.pop(); let md = 0, mi = -1; const [ax, ay] = pts[a], [bx, by] = pts[b]; const L = Math.hypot(bx - ax, by - ay) || 1;
    for (let i = a + 1; i < b; i++) { const d = Math.abs((bx - ax) * (ay - pts[i][1]) - (ax - pts[i][0]) * (by - ay)) / L; if (d > md) { md = d; mi = i; } }
    if (md > eps) { keep[mi] = 1; st.push([a, mi], [mi, b]); } }
  return pts.filter((_, i) => keep[i]);
}
const WIDE = { id: 30, ph: 30, my: 30, jp: 20, nz: 20, gr: 12, hr: 12, dk: 8, gb: 12, it: 12, cl: 30, ca: 30, no: 10, ec: 8, ru: 60 };
const f50m = decode(JSON.parse(readFileSync(f50, 'utf8')));
const shapes = {};
for (const { code, num } of rows) {
  let polys = f50m.get(num);
  if (!polys) { console.log('YO‘Q 50m:', code, num); continue; }
  if (code === 'ru' || code === 'nz' || code === 'us') polys = polys.map((p) => p.map((r) => r.map(([x, y]) => [x < -100 && code !== 'us' ? x + 360 : x, y])));
  const outer = polys.map((p) => ({ p, a: Math.abs(area(p[0])), c: centroid(p[0]) })).sort((a, b) => b.a - a.a);
  const big = outer[0];
  const maxD = WIDE[code] ?? 10;
  const kept = outer.filter((o) => o.a >= big.a * (code === "ca" ? 0.02 : 0.004) && Math.hypot(o.c[0] - big.c[0], o.c[1] - big.c[1]) <= maxD);
  const lat0 = big.c[1] * Math.PI / 180;
  const proj = ([x, y]) => [x * Math.cos(lat0), -y];
  const rings = kept.map((o) => o.p[0].map(proj));
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const r of rings) for (const [x, y] of r) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  const s = 92 / Math.max(x1 - x0, y1 - y0);
  const ox = (100 - (x1 - x0) * s) / 2, oy = (100 - (y1 - y0) * s) / 2;
  let d = '';
  for (const r of rings) {
    const pts = dp(r.map(([x, y]) => [(x - x0) * s + ox, (y - y0) * s + oy]), 0.4);
    if (pts.length < 4 || Math.abs(area(pts)) < 1.2) continue;
    d += 'M' + pts.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L') + 'Z';
  }
  shapes[code] = d;
}
// dunyo (110m): lon/lat ×5 butun son, tekis massiv
const byNum = Object.fromEntries(rows.map((r) => [r.num, r.code]));
const f110m = decode(JSON.parse(readFileSync(f110, 'utf8')));
const world = [];
for (const [num, polys] of f110m) {
  if (num === 10) continue; // Antarktida
  const rs = polys.map((p) => { const q = dp(p[0], 0.25); return q.flatMap(([x, y]) => [Math.round(x * 5), Math.round(y * 5)]); }).filter((r) => r.length >= 8);
  world.push([byNum[num] ?? '', rs]);
}
const missing110 = rows.filter((r) => !f110m.has(r.num)).map((r) => r.code);
console.log('110m da yo‘q:', missing110.join(','));
writeFileSync(outGeo, JSON.stringify({ shapes, world }));
mkdirSync(outFlags, { recursive: true });
for (const { code } of rows) copyFileSync(`${flagsDir}/${code}.svg`, `${outFlags}/${code}.svg`);
console.log('silhouette o‘lchami:', JSON.stringify(shapes).length, 'world:', JSON.stringify(world).length);
