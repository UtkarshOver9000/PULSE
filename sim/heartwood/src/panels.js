// 2D drawings: the ring slice, the core sample (one run in slow motion) and the dust (1,000 runs).
import { rng } from './engine.js';

export const HEX = { pass: '#4ff0d2', risk: '#ffb627', fail: '#ff4a2a' };
const rgba = (hex, a) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; };
const MONO = '600 22px "JetBrains Mono", ui-monospace, monospace';

// ------------------------------------------------------------------ ring slice
// builds: [{verdict, margin, misses, flag}], upto = last build shown, hi = highlighted build
export function drawRings(cv, req, builds, upto, hi = upto, opts = {}) {
  const g = cv.getContext('2d'); const W = cv.width, C = W / 2;
  g.clearRect(0, 0, W, W);
  const shown = builds.slice(0, upto + 1);
  const raw = shown.map((b) => 6 + Math.max(0, b.margin) * 90);
  const pith = W * 0.045, maxR = W * 0.455;
  const scale = Math.min(1.6, (maxR - pith) / Math.max(1, raw.reduce((a, x) => a + x, 0)));
  const R = rng(req.id + 'wood');
  const wob = Array.from({ length: 7 }, () => [R() * 6.28, 0.6 + R() * 1.6]);
  const radiusAt = (r, a) => r * (1 + wob.reduce((s, [ph, k], i) => s + Math.sin(a * (i + 2) + ph) * 0.006 * k, 0));
  const ring = (r) => { g.beginPath(); for (let k = 0; k <= 180; k++) { const a = (k / 180) * Math.PI * 2, rr = radiusAt(r, a); k ? g.lineTo(C + Math.cos(a) * rr, C + Math.sin(a) * rr) : g.moveTo(C + Math.cos(a) * rr, C + Math.sin(a) * rr); } g.closePath(); };

  // soft disc behind
  const bg = g.createRadialGradient(C, C, 0, C, C, maxR + 30); bg.addColorStop(0, 'rgba(10,30,40,0.92)'); bg.addColorStop(0.9, 'rgba(6,18,28,0.9)'); bg.addColorStop(1, 'rgba(6,18,28,0)');
  g.fillStyle = bg; g.beginPath(); g.arc(C, C, maxR + 30, 0, 7); g.fill();

  let r = pith; const radii = [];
  shown.forEach((b, i) => { radii.push([r, r + raw[i] * scale]); r += raw[i] * scale; });
  for (let i = 0; i < shown.length; i++) {
    const [r0, r1] = radii[i], b = shown[i], col = HEX[b.verdict];
    const grd = g.createRadialGradient(C, C, r0, C, C, r1); grd.addColorStop(0, rgba(col, 0.05)); grd.addColorStop(1, rgba(col, b.verdict === 'pass' ? 0.32 : 0.5));
    g.save(); g.beginPath();
    for (let k = 0; k <= 180; k++) { const a = (k / 180) * Math.PI * 2, rr = radiusAt(r1, a); k ? g.lineTo(C + Math.cos(a) * rr, C + Math.sin(a) * rr) : g.moveTo(C + Math.cos(a) * rr, C + Math.sin(a) * rr); }
    g.closePath();
    for (let k = 0; k <= 180; k++) { const a = (k / 180) * Math.PI * 2, rr = radiusAt(r0, a); k ? g.lineTo(C + Math.cos(a) * rr, C + Math.sin(a) * rr) : g.moveTo(C + Math.cos(a) * rr, C + Math.sin(a) * rr); }
    g.closePath();
    if (b.verdict === 'fail') { g.fillStyle = 'rgba(60,12,6,0.9)'; g.fill('evenodd'); }
    g.fillStyle = grd; g.fill('evenodd'); g.restore();
    g.strokeStyle = rgba(col, 0.12); g.lineWidth = 1;
    const lines = Math.max(1, Math.floor((r1 - r0) / 7));
    for (let k = 1; k < lines; k++) { ring(r0 + ((r1 - r0) * k) / lines); g.stroke(); }
    ring(r1); g.strokeStyle = rgba(col, 0.95); g.lineWidth = b.verdict === 'pass' ? 2.2 : 3.6; g.stroke();
    if (b.flag && b.verdict !== 'fail') { // early warning mark: a small amber notch at the top
      const a = -Math.PI / 2; g.fillStyle = HEX.risk; g.beginPath();
      g.moveTo(C + Math.cos(a - 0.05) * r0, C + Math.sin(a - 0.05) * r0); g.lineTo(C + Math.cos(a) * (r1 + 14), C + Math.sin(a) * (r1 + 14)); g.lineTo(C + Math.cos(a + 0.05) * r0, C + Math.sin(a + 0.05) * r0); g.fill();
    }
    if (b.verdict === 'fail') { // fire scar: a burnt wedge cut into this ring
      const a0 = 0.35 + i * 0.07, a1 = a0 + 0.55 + Math.min(0.8, (b.misses || 1) * 0.05);
      g.beginPath(); g.arc(C, C, r1 + 2, a0, a1); g.arc(C, C, Math.max(pith, r0 - 6), a1, a0, true); g.closePath();
      g.fillStyle = 'rgba(5,2,2,0.96)'; g.fill(); g.strokeStyle = 'rgba(255,90,40,0.95)'; g.lineWidth = 3; g.shadowColor = '#ff4a2a'; g.shadowBlur = 18; g.stroke(); g.shadowBlur = 0;
    }
  }
  // pith
  const pg = g.createRadialGradient(C, C, 0, C, C, pith); pg.addColorStop(0, 'rgba(255,255,255,0.95)'); pg.addColorStop(1, rgba(HEX[shown[0]?.verdict || 'pass'], 0.4));
  g.fillStyle = pg; g.beginPath(); g.arc(C, C, pith * 0.8, 0, 7); g.fill();
  // highlight ring for the selected build
  if (hi != null && radii[hi]) {
    const [r0, r1] = radii[hi]; g.save(); g.shadowColor = '#fff'; g.shadowBlur = 24;
    ring(r1); g.strokeStyle = 'rgba(255,255,255,0.95)'; g.lineWidth = 3; g.stroke(); ring(r0); g.lineWidth = 1.5; g.stroke(); g.restore();
  }
  // bark
  ring(r + 10); g.strokeStyle = 'rgba(160,220,230,0.25)'; g.lineWidth = 6; g.stroke();
  // build numbers along a ray (on bigger drawings)
  if (opts.labels) {
    g.font = MONO; g.textAlign = 'center'; g.textBaseline = 'middle';
    const a = Math.PI * 0.78;
    radii.forEach(([r0, r1], i) => { const rm = (r0 + r1) / 2; if (r1 - r0 < 18 && i % 2 && i !== hi) return;
      g.fillStyle = i === hi ? '#fff' : 'rgba(220,240,245,0.75)'; g.fillText(String(i + 1), C + Math.cos(a) * rm, C + Math.sin(a) * rm); });
  }
}

// ------------------------------------------------------------------ sparkline of safety margin across builds
export function drawSpark(cv, builds, hi, extra = []) {
  const g = cv.getContext('2d'); const dpr = Math.min(2, devicePixelRatio || 1);
  const w = cv.clientWidth || 300, h = cv.clientHeight || 70; cv.width = w * dpr; cv.height = h * dpr; g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, h);
  const all = [...builds, ...extra]; const n = all.length; const pad = 8;
  const x = (i) => pad + (i * (w - pad * 2)) / Math.max(1, n - 1);
  const y = (m) => h - 14 - Math.max(0, Math.min(0.6, m)) / 0.6 * (h - 24);
  // at-risk zone (margin under 20 %)
  g.fillStyle = 'rgba(255,182,39,0.08)'; g.fillRect(pad, y(0.2), w - pad * 2, y(0) - y(0.2));
  g.strokeStyle = 'rgba(255,182,39,0.35)'; g.setLineDash([3, 4]); g.beginPath(); g.moveTo(pad, y(0.2)); g.lineTo(w - pad, y(0.2)); g.stroke(); g.setLineDash([]);
  g.strokeStyle = 'rgba(255,74,42,0.5)'; g.beginPath(); g.moveTo(pad, y(0)); g.lineTo(w - pad, y(0)); g.stroke();
  g.strokeStyle = 'rgba(200,235,240,0.55)'; g.lineWidth = 1.5; g.beginPath(); all.forEach((b, i) => (i ? g.lineTo(x(i), y(b.margin)) : g.moveTo(x(i), y(b.margin)))); g.stroke();
  all.forEach((b, i) => { g.fillStyle = HEX[b.verdict]; g.beginPath(); g.arc(x(i), y(b.margin), i === hi ? 4.5 : 2.6, 0, 7); g.fill();
    if (i === hi) { g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.stroke(); } if (i >= builds.length) { g.strokeStyle = '#fff'; g.setLineDash([2, 2]); g.beginPath(); g.arc(x(i), y(b.margin), 7, 0, 7); g.stroke(); g.setLineDash([]); } });
  g.font = '500 10px Inter, system-ui'; g.fillStyle = 'rgba(200,225,235,0.55)'; g.textAlign = 'left';
  g.fillText('safety margin per build', pad, 10); g.textAlign = 'right'; g.fillText('limit', w - pad, y(0) - 3);
}

// ------------------------------------------------------------------ core sample: one run, slowed down
// lanes: [{label, total, stages:[[name, ms, isDrift]], verdict}]
export function drawCore(cv, req, lanes, t) {
  const g = cv.getContext('2d'); const dpr = Math.min(2, devicePixelRatio || 1);
  const w = cv.clientWidth, h = cv.clientHeight; if (cv.width !== w * dpr) { cv.width = w * dpr; cv.height = h * dpr; }
  g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
  const L = 150, Rr = w - 40, top = 34, gap = 14, laneH = Math.min(64, (h - top - 34) / lanes.length - gap);
  const max = req.limit * 1.18; const X = (ms) => L + (ms / max) * (Rr - L);
  // time axis
  g.font = '500 11px "JetBrains Mono", monospace'; g.fillStyle = 'rgba(190,220,230,0.6)'; g.textAlign = 'center';
  const step = niceStep(max / 6);
  for (let v = 0; v <= max; v += step) { g.fillText(`${fmt(v)} ms`, X(v), top - 14); g.fillStyle = 'rgba(190,220,230,0.08)'; g.fillRect(X(v), top - 6, 1, lanes.length * (laneH + gap)); g.fillStyle = 'rgba(190,220,230,0.6)'; }
  // deadline
  const dx = X(req.limit);
  g.fillStyle = 'rgba(255,74,42,0.08)'; g.fillRect(dx, top - 6, Rr - dx + 30, lanes.length * (laneH + gap));
  g.strokeStyle = '#ff4a2a'; g.lineWidth = 2; g.setLineDash([6, 5]); g.beginPath(); g.moveTo(dx, top - 8); g.lineTo(dx, top + lanes.length * (laneH + gap) - gap + 6); g.stroke(); g.setLineDash([]);
  g.fillStyle = '#ff8a6a'; g.font = '600 12px Inter, system-ui'; g.fillText(`deadline ${fmt(req.limit)} ms`, dx, top + lanes.length * (laneH + gap) - gap + 22);
  lanes.forEach((ln, li) => {
    const y = top + li * (laneH + gap);
    g.textAlign = 'right'; g.fillStyle = '#e6f6f8'; g.font = '600 13px Inter, system-ui'; g.fillText(ln.label, L - 16, y + 24);
    g.fillStyle = HEX[ln.verdict]; g.font = '600 13px "JetBrains Mono", monospace'; g.fillText(`${fmt(ln.total)} ms`, L - 16, y + 44);
    let at = 0; const prog = Math.min(ln.total, t * max); // pulse position in ms
    ln.stages.forEach(([name, ms, drift], si) => {
      const x0 = X(at), x1 = X(at + ms); const lit = prog >= at;
      g.fillStyle = drift && ln.extra > 0.01 ? 'rgba(255,182,39,0.22)' : 'rgba(79,240,210,0.13)';
      roundRect(g, x0 + 1, y + 8, Math.max(2, x1 - x0 - 2), laneH - 16, 7); g.fill();
      g.strokeStyle = lit ? (drift && ln.extra > 0.01 ? '#ffb627' : '#4ff0d2') : 'rgba(120,180,190,0.35)'; g.lineWidth = lit ? 1.6 : 1; g.stroke();
      if (x1 - x0 > 60) { g.textAlign = 'center'; g.fillStyle = 'rgba(230,246,248,0.9)'; g.font = '500 11.5px Inter, system-ui'; g.fillText(name, (x0 + x1) / 2, y + laneH / 2 + 4); }
      at += ms;
    });
    // the pulse travelling through the chain
    const px = X(prog); const done = prog >= ln.total - 1e-6;
    const grd = g.createRadialGradient(px, y + laneH / 2, 0, px, y + laneH / 2, 26);
    const pc = done ? HEX[ln.verdict] : '#ffffff';
    grd.addColorStop(0, pc); grd.addColorStop(0.3, rgba(done ? HEX[ln.verdict] : '#bff8ff', 0.5)); grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd; g.beginPath(); g.arc(px, y + laneH / 2, 26, 0, 7); g.fill();
    g.strokeStyle = rgba(pc, 0.7); g.lineWidth = 2; g.beginPath(); g.moveTo(X(0), y + laneH / 2); g.lineTo(px, y + laneH / 2); g.stroke();
  });
}

// ------------------------------------------------------------------ dust: 1,000 runs fall into a histogram
export function drawDust(cv, req, runs, t, est) {
  const g = cv.getContext('2d'); const dpr = Math.min(2, devicePixelRatio || 1);
  const w = cv.clientWidth, h = cv.clientHeight; if (cv.width !== w * dpr) { cv.width = w * dpr; cv.height = h * dpr; }
  g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
  const L = 40, Rr = w - 30, B = h - 40, T = 20;
  let lo = Infinity, hi = req.limit * 1.12; for (const x of runs) { lo = Math.min(lo, x); hi = Math.max(hi, x * 1.02); }
  lo = Math.max(0, lo * 0.94);
  const bins = 90, X = (v) => L + ((v - lo) / (hi - lo)) * (Rr - L);
  const counts = new Array(bins).fill(0); const binOf = (v) => Math.min(bins - 1, Math.floor(((v - lo) / (hi - lo)) * bins));
  for (const v of runs) counts[binOf(v)]++;
  const peak = Math.max(...counts); const cell = Math.max(1.6, Math.min(5, (B - T) / peak));
  const bw = (Rr - L) / bins;
  // limit
  const lx = X(req.limit); g.fillStyle = 'rgba(255,74,42,0.07)'; g.fillRect(lx, T, Rr - lx, B - T);
  g.strokeStyle = '#ff4a2a'; g.setLineDash([6, 5]); g.lineWidth = 2; g.beginPath(); g.moveTo(lx, T - 4); g.lineTo(lx, B); g.stroke(); g.setLineDash([]);
  g.fillStyle = '#ff8a6a'; g.font = '600 12px Inter, system-ui'; g.textAlign = 'center'; g.fillText(`deadline ${fmt(req.limit)} ms`, lx, T - 8);
  // tail curve from the extreme-value fit (scaled to the histogram)
  if (est && t > 0.85) {
    g.strokeStyle = `rgba(255,182,39,${Math.min(1, (t - 0.85) * 6)})`; g.lineWidth = 2; g.beginPath();
    for (let k = 0; k <= 200; k++) { const v = lo + (k / 200) * (hi - lo); const z = (v - est.mu) / est.beta; const pdf = Math.exp(-(z + Math.exp(-z))) / est.beta;
      const y = B - pdf * runs.length * ((hi - lo) / bins) * cell; /* curve fitted on the 200-run test, scaled to 1,000 */ k ? g.lineTo(X(v), Math.max(T, y)) : g.moveTo(X(v), Math.max(T, y)); }
    g.stroke();
  }
  // falling dust
  const filled = new Array(bins).fill(0);
  const n = runs.length;
  for (let i = 0; i < n; i++) {
    const v = runs[i]; const b = binOf(v);
    const start = (i / n) * 0.75; const k = Math.max(0, Math.min(1, (t - start) / 0.18));
    if (k <= 0) continue;
    const stack = filled[b]++;
    const xf = L + b * bw + bw / 2 + Math.sin(i * 12.9) * bw * 0.25;
    const yEnd = B - stack * cell - cell / 2; const y = T - 10 + (yEnd - T + 10) * (k * k);
    const over = v > req.limit;
    g.fillStyle = over ? '#ff4a2a' : v > req.limit * 0.8 ? '#ffb627' : '#4ff0d2';
    g.globalAlpha = 0.35 + 0.65 * k; g.beginPath(); g.arc(xf, y, over ? 3.2 : 1.6, 0, 7); g.fill();
    if (over && k >= 1) { g.globalAlpha = 0.5; g.strokeStyle = '#ff4a2a'; g.beginPath(); g.arc(xf, y, 8, 0, 7); g.stroke(); }
  }
  g.globalAlpha = 1;
  // axis
  g.strokeStyle = 'rgba(190,220,230,0.3)'; g.beginPath(); g.moveTo(L, B + 1); g.lineTo(Rr, B + 1); g.stroke();
  g.font = '500 11px "JetBrains Mono", monospace'; g.fillStyle = 'rgba(190,220,230,0.65)'; g.textAlign = 'center';
  const st = niceStep((hi - lo) / 7); for (let v = Math.ceil(lo / st) * st; v <= hi; v += st) g.fillText(`${fmt(v)}`, X(v), B + 18);
  g.fillText('worst latency of each run (ms)', (L + Rr) / 2, B + 34);
}

function roundRect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
function niceStep(x) { const p = 10 ** Math.floor(Math.log10(x)); const m = x / p; return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p; }
export function fmt(v) { if (v === 0) return '0'; return v >= 10 ? v.toFixed(0) : v >= 1 ? v.toFixed(1) : v.toFixed(2); }
