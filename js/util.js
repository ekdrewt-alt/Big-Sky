/* Maths, noise and small shared tools (classic scripts: the app also opens with a double click). */
'use strict';
const TAU = Math.PI * 2, D2R = Math.PI / 180;
const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const mul3 = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const norm3 = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/* Interpolation in a table [[x, v], ...] where v is a number or a vec3 */
function table(tb, x) {
  if (x <= tb[0][0]) return tb[0][1];
  for (let i = 1; i < tb.length; i++) if (x <= tb[i][0]) {
    const t = (x - tb[i - 1][0]) / (tb[i][0] - tb[i - 1][0]), a = tb[i - 1][1], b = tb[i][1];
    return Array.isArray(a) ? mix3(a, b, t) : lerp(a, b, t);
  }
  return tb[tb.length - 1][1];
}

/* Reproducible pseudo-random generator */
function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/* 2D gradient noise; `per` makes the pattern tileable */
const Noise = (() => {
  const P = new Uint8Array(512), G = new Float32Array(512), r = rng(7);
  const p = [...Array(256).keys()];
  for (let i = 255; i > 0; i--) { const j = (r() * (i + 1)) | 0;[p[i], p[j]] = [p[j], p[i]]; }
  for (let i = 0; i < 512; i++) P[i] = p[i & 255];
  for (let i = 0; i < 256; i++) { const a = r() * TAU; G[i * 2] = Math.cos(a); G[i * 2 + 1] = Math.sin(a); }
  function n2(x, y, per = 256) {
    const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
    const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
    const w = k => ((k % per) + per) % per & 255;
    const x0 = w(xi), x1 = w(xi + 1), y0 = w(yi), y1 = w(yi + 1);
    const g = (a, b, dx, dy) => { const h = P[P[a] + b] * 2; return G[h] * dx + G[h + 1] * dy; };
    return lerp(lerp(g(x0, y0, fx, fy), g(x1, y0, fx - 1, fy), u), lerp(g(x0, y1, fx, fy - 1), g(x1, y1, fx - 1, fy - 1), u), v) * 1.5;
  }
  function fbm(x, y, o = 4) { let s = 0, a = .5; for (let i = 0; i < o; i++) { s += n2(x, y) * a; const t = x * 1.62 - y * 1.22; y = x * 1.22 + y * 1.62 + 13.7; x = t + 5.3; a *= .5; } return s; }
  function ridged(x, y, o = 8) {
    let s = 0, a = 1, w = 1;
    for (let i = 0; i < o; i++) {
      let n = 1 - Math.abs(n2(x, y)) * 1.55; n = n * n * w; w = clamp(n * 1.9); s += n * a; a *= .48;
      const t = x * 1.62 - y * 1.22; y = x * 1.22 + y * 1.62 + 9.1; x = t + 3.7;
    }
    return s;
  }
  return { n2, fbm, ridged };
})();

/* 4x4 matrices (columns) */
const M4 = {
  mul(a, b) { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; },
  persp(fy, asp, n, f) { const t = 1 / Math.tan(fy / 2), o = new Float32Array(16); o[0] = t / asp; o[5] = t; o[10] = (f + n) / (n - f); o[11] = -1; o[14] = 2 * f * n / (n - f); return o; },
  ortho(w, h, n, f) { const o = new Float32Array(16); o[0] = 1 / w; o[5] = 1 / h; o[10] = -2 / (f - n); o[14] = -(f + n) / (f - n); o[15] = 1; return o; },
  look(e, f, up) {
    const z = norm3([-f[0], -f[1], -f[2]]), x = norm3(cross3(up, z)), y = cross3(z, x);
    return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0,
    -(x[0] * e[0] + x[1] * e[1] + x[2] * e[2]), -(y[0] * e[0] + y[1] * e[1] + y[2] * e[2]), -(z[0] * e[0] + z[1] * e[1] + z[2] * e[2]), 1]);
  },
  inv(m) {
    const a = Array.from(m), n = 4, r = Array.from({ length: 4 }, (_, i) => [a[i], a[4 + i], a[8 + i], a[12 + i], ...[0, 1, 2, 3].map(j => i === j ? 1 : 0)]);
    for (let c = 0; c < n; c++) {
      let p = c; for (let i = c + 1; i < n; i++) if (Math.abs(r[i][c]) > Math.abs(r[p][c])) p = i;
      [r[c], r[p]] = [r[p], r[c]]; const d = r[c][c];
      for (let j = 0; j < 8; j++) r[c][j] /= d;
      for (let i = 0; i < n; i++) if (i !== c) { const f = r[i][c]; for (let j = 0; j < 8; j++) r[i][j] -= f * r[c][j]; }
    }
    const o = new Float32Array(16); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) o[j * 4 + i] = r[i][4 + j]; return o;
  },
  pt(m, p) { const w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15]; return [(m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12]) / w, (m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13]) / w, (m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]) / w, w]; }
};

/* Quaternions [x,y,z,w] */
const Q = {
  axis(ax, a) { const s = Math.sin(a / 2); return [ax[0] * s, ax[1] * s, ax[2] * s, Math.cos(a / 2)]; },
  mul(a, b) { return [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]]; },
  rot(q, v) { const c = cross3(q, v), t = [2 * c[0], 2 * c[1], 2 * c[2]], d = cross3(q, t); return [v[0] + q[3] * t[0] + d[0], v[1] + q[3] * t[1] + d[1], v[2] + q[3] * t[2] + d[2]]; },
  nlerp(a, b, t) { const s = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -1 : 1; const o = [0, 1, 2, 3].map(i => lerp(a[i], b[i] * s, t)); const l = Math.hypot(...o); return o.map(v => v / l); }
};

/* Astronomy: height and azimuth of the sun, position and phase of the moon */
const Astro = (() => {
  const days = ms => ms / 864e5 - 10957.5, E = 23.4397 * D2R;
  const ra = (l, b) => Math.atan2(Math.sin(l) * Math.cos(E) - Math.tan(b) * Math.sin(E), Math.cos(l));
  const dec = (l, b) => Math.asin(Math.sin(b) * Math.cos(E) + Math.cos(b) * Math.sin(E) * Math.sin(l));
  const sid = (d, lw) => (280.16 + 360.9856235 * d) * D2R - lw;
  const altaz = (H, phi, de) => ({ el: Math.asin(Math.sin(phi) * Math.sin(de) + Math.cos(phi) * Math.cos(de) * Math.cos(H)) / D2R, ha: H });
  function sunLon(d) { const M = (357.5291 + .98560028 * d) * D2R; return M + (1.9148 * Math.sin(M) + .02 * Math.sin(2 * M)) * D2R + 102.9372 * D2R + Math.PI; }
  const wrap = a => { a = (a + Math.PI) % TAU; return (a < 0 ? a + TAU : a) - Math.PI; };
  function sun(ms, lat, lon) { const d = days(ms), L = sunLon(d); const r = altaz(sid(d, -lon * D2R) - ra(L, 0), lat * D2R, dec(L, 0)); r.ha = wrap(r.ha); return r; }
  function moonLB(d) { const L = (218.316 + 13.176396 * d) * D2R, M = (134.963 + 13.064993 * d) * D2R, F = (93.272 + 13.22935 * d) * D2R; return [L + 6.289 * D2R * Math.sin(M), 5.128 * D2R * Math.sin(F)]; }
  function moon(ms, lat, lon) { const d = days(ms), [l, b] = moonLB(d); const r = altaz(sid(d, -lon * D2R) - ra(l, b), lat * D2R, dec(l, b)); r.ha = wrap(r.ha); return r; }
  /* 0 = new moon, 0.5 = full moon */
  function phase(ms) { const d = days(ms); const p = (moonLB(d)[0] - sunLon(d)) / TAU; return ((p % 1) + 1) % 1; }
  return { sun, moon, phase };
})();

const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const store = {
  get(k, d) { try { const v = localStorage.getItem('gc.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('gc.' + k, JSON.stringify(v)); } catch { } }
};
/* Small event bus between scene, sound and interface */
const Bus = { m: {}, on(e, f) { (this.m[e] ||= []).push(f); }, emit(e, d) { (this.m[e] || []).forEach(f => f(d)); } };
