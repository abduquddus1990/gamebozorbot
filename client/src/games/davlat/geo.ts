/* Xarita yordamchilari: aylanuvchi globus (menyu) va dunyo xaritasida davlatni ko'rsatish. */
import geo from './geo.json';

type WorldRow = [string, number[][]];
const WORLD = geo.world as WorldRow[];
export const SHAPES = geo.shapes as Record<string, string>;

const LAND = ['#3ad07a', '#f2c14e', '#f78154', '#5aa9e6', '#b388eb', '#4ecdc4', '#ff8fab', '#a3d977'];

/** Ortografik globus: lon0 — markaz uzunligi, highlight — ajratilgan davlat. */
export function drawGlobe(c: CanvasRenderingContext2D, cx: number, cy: number, R: number, lon0: number, lat0: number, highlight: string): void {
  const l0 = (lon0 * Math.PI) / 180;
  const p0 = (lat0 * Math.PI) / 180;
  const sp0 = Math.sin(p0);
  const cp0 = Math.cos(p0);
  // okean
  const g = c.createRadialGradient(cx - R * 0.35, cy - R * 0.35, R * 0.1, cx, cy, R);
  g.addColorStop(0, '#5fc8ff');
  g.addColorStop(0.7, '#1f6fd1');
  g.addColorStop(1, '#0b2f73');
  c.fillStyle = g;
  c.beginPath();
  c.arc(cx, cy, R, 0, Math.PI * 2);
  c.fill();
  c.lineWidth = 0.6;
  c.strokeStyle = 'rgba(10,40,60,0.55)';
  WORLD.forEach(([code, rings], i) => {
    c.fillStyle = code === highlight ? '#ffd23f' : LAND[i % LAND.length];
    for (const r of rings) {
      let vis = 0;
      c.beginPath();
      for (let k = 0; k < r.length; k += 2) {
        const lam = (r[k] / 5) * (Math.PI / 180) - l0;
        const phi = (r[k + 1] / 5) * (Math.PI / 180);
        const cphi = Math.cos(phi);
        let x = cphi * Math.sin(lam);
        let y = cp0 * Math.sin(phi) - sp0 * cphi * Math.cos(lam);
        const cosc = sp0 * Math.sin(phi) + cp0 * cphi * Math.cos(lam);
        if (cosc < 0) {
          // orqa tomondagi nuqta — ufq chizig'iga bosamiz
          const m = Math.hypot(x, y) || 1;
          x /= m;
          y /= m;
        } else vis++;
        const px = cx + x * R;
        const py = cy - y * R;
        if (k) c.lineTo(px, py);
        else c.moveTo(px, py);
      }
      if (!vis) continue;
      c.closePath();
      c.fill();
      c.stroke();
    }
  });
  // yorug'lik va atmosfera
  const sh = c.createRadialGradient(cx - R * 0.4, cy - R * 0.45, 0, cx - R * 0.4, cy - R * 0.45, R * 1.1);
  sh.addColorStop(0, 'rgba(255,255,255,0.35)');
  sh.addColorStop(0.5, 'rgba(255,255,255,0)');
  sh.addColorStop(1, 'rgba(0,0,30,0.35)');
  c.fillStyle = sh;
  c.beginPath();
  c.arc(cx, cy, R, 0, Math.PI * 2);
  c.fill();
  c.strokeStyle = 'rgba(140,210,255,0.6)';
  c.lineWidth = 2;
  c.stroke();
}

let worldSvgCache = '';
const centers = new Map<string, [number, number]>();

/** Dunyo xaritasi (ekvirektangulyar) SVG: x = lon+180, y = 85−lat. */
export function worldSvg(): string {
  if (worldSvgCache) return worldSvgCache;
  const parts: string[] = [];
  for (const [code, rings] of WORLD) {
    let d = '';
    let best = 0;
    for (const r of rings) {
      let x0 = 1e9;
      let x1 = -1e9;
      let y0 = 1e9;
      let y1 = -1e9;
      d += 'M';
      for (let k = 0; k < r.length; k += 2) {
        const x = r[k] / 5 + 180;
        const y = 85 - r[k + 1] / 5;
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y);
        d += `${x.toFixed(1)} ${y.toFixed(1)}${k + 2 < r.length ? 'L' : ''}`;
      }
      d += 'Z';
      const a = (x1 - x0) * (y1 - y0);
      if (code && a > best) {
        best = a;
        centers.set(code, [(x0 + x1) / 2, (y0 + y1) / 2]);
      }
    }
    parts.push(`<path ${code ? `data-c="${code}"` : ''} d="${d}"/>`);
  }
  worldSvgCache = `<svg class="dv-world" viewBox="0 0 360 145" preserveAspectRatio="xMidYMid meet">${parts.join('')}<circle class="dv-pin" r="6" cx="-20" cy="-20"/><circle class="dv-dot" r="2" cx="-20" cy="-20"/></svg>`;
  return worldSvgCache;
}

export function centerOf(code: string): [number, number] {
  if (!worldSvgCache) worldSvg();
  return centers.get(code) ?? [180, 70];
}

export const flagUrl = (code: string): string => `${import.meta.env.BASE_URL}flags/${code}.svg`;
