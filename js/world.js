/* The world: terrain, trees, a village in separate pieces, and the physics that tears them away. */
'use strict';
const World = (() => {
  /* ---------- Terrain ---------- */
  const PROF = [[-80, 23], [0, 21], [28, 15.5], [72, 6.6], [185, 3.7], [235, 1.3], [264, -.7], [330, -7], [760, -8], [850, -1.2], [890, 1.4], [1050, 18], [1450, 58], [2600, 130], [6000, 260], [16000, 300]];
  function height(x, z) {
    const d = -z, R = Math.hypot(x, z), a = Math.atan2(x, -z);
    const dd = d + Noise.fbm(x * .0042 + 3.1, z * .0042, 3) * 95 * sstep(90, 260, d);
    let h = (table(PROF, dd - 14) + table(PROF, dd) * 2 + table(PROF, dd + 14)) * .25;
    h += Noise.fbm(x * .021, z * .021, 3) * 1.5 * sstep(6, 40, R) * (1 - sstep(60, 90, d) * (1 - sstep(190, 240, d)) * .75);
    /* Wooded hills on the sides */
    const s = Math.abs(x) - (.40 * Math.max(d, 0) + 100) - Noise.n2(x * .006, z * .006) * 60;
    if (s > 0) h += sstep(0, 330, s) * (42 + 34 * Noise.fbm(x * .0035 + 8, z * .0035, 4) * 2) * sstep(30, 260, R);
    if (R > 900) {
      const gap = 1 - .74 * Math.exp(-Math.pow((a - .13) / .20, 2));
      const m = Noise.ridged(x / 2350 + 1.7, z / 2350 + 4.2, 9);
      h += (m * 860 - 120) * sstep(1050, 4300, R) * gap + Noise.fbm(x * .0016, z * .0016, 4) * 90 * sstep(900, 1700, R);
    }
    return h;
  }
  function terrain() {
    const C = 460, R = 350, P = new Float32Array(C * R * 3), N = new Float32Array(C * R * 3), A = 62 * D2R;
    for (let r = 0; r < R; r++) { const rad = 1.3 * Math.pow(9500, r / (R - 1)); for (let c = 0; c < C; c++) { const a = lerp(-A, A, c / (C - 1)), x = Math.sin(a) * rad, z = -Math.cos(a) * rad, i = (r * C + c) * 3; P[i] = x; P[i + 1] = height(x, z); P[i + 2] = z; } }
    for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) {
      const g = (rr, cc) => (clamp(rr, 0, R - 1) * C + clamp(cc, 0, C - 1)) * 3, a = g(r, c - 1), b = g(r, c + 1), d = g(r - 1, c), e = g(r + 1, c), i = (r * C + c) * 3;
      const n = norm3(cross3([P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]], [P[e] - P[d], P[e + 1] - P[d + 1], P[e + 2] - P[d + 2]])); N[i] = n[0]; N[i + 1] = n[1]; N[i + 2] = n[2];
    }
    return { P, N };
  }
  /* Terrain triangles, sorted in 16 angular slices so that only the ones in view are drawn; sr, sc: row step near the camera and column step (1 = full detail) */
  const TA = 62, TS = 16;
  function terrainIndex(sr, sc) {
    const C = 460, R = 350, cols = [], rows = [], at = [0]; for (let c = 0; c < C - 1; c += sc) cols.push(c); cols.push(C - 1); for (let r = 0; r < R - 1; r += r < 200 ? sr : 1) rows.push(r); rows.push(R - 1);
    const n = cols.length - 1, I = new Uint32Array(n * (rows.length - 1) * 6); let k = 0;
    for (let s = 0; s < TS; s++) { const c0 = Math.round(n * s / TS), c1 = Math.round(n * (s + 1) / TS); for (let r = 0; r < rows.length - 1; r++) for (let c = c0; c < c1; c++) { const a = rows[r] * C + cols[c], b = rows[r] * C + cols[c + 1], d = rows[r + 1] * C + cols[c], e = rows[r + 1] * C + cols[c + 1]; I[k++] = a; I[k++] = b; I[k++] = d; I[k++] = b; I[k++] = e; I[k++] = d; } at.push(k); }
    return { I, at };
  }
  /* First index and count for a view centred on yaw, half width hw (degrees) */
  const terrainRange = (at, yaw, hw) => { const f = v => clamp((v + TA) / (2 * TA) * TS, 0, TS), a = Math.floor(f(yaw - hw)), b = Math.max(a + 1, Math.ceil(f(yaw + hw))); return [at[Math.min(a, TS - 1)], at[Math.min(b, TS)] - at[Math.min(a, TS - 1)]]; };
  function waterGrid() {
    const C = 170, R = 130, V = new Float32Array(C * R * 2), A = 60 * D2R;
    for (let r = 0; r < R; r++) { const rad = 90 * Math.pow(15, r / (R - 1)); for (let c = 0; c < C; c++) { const a = lerp(-A, A, c / (C - 1)); V[(r * C + c) * 2] = Math.sin(a) * rad; V[(r * C + c) * 2 + 1] = -Math.cos(a) * rad; } }
    const I = new Uint32Array((C - 1) * (R - 1) * 6); let k = 0;
    for (let r = 0; r < R - 1; r++) for (let c = 0; c < C - 1; c++) { const a = r * C + c; I[k++] = a; I[k++] = a + 1; I[k++] = a + C; I[k++] = a + 1; I[k++] = a + C + 1; I[k++] = a + C; }
    return { V, I };
  }

  /* ---------- Meshes ---------- */
  class Geo {
    constructor() { this.v = []; this.i = []; }
    vert(p, n, u = [0, 0, 0]) { this.v.push(p[0], p[1], p[2], n[0], n[1], n[2], u[0], u[1], u[2]); return this.v.length / 9 - 1; }
    quad(a, b, c, d, n, t = 0, uv) { n = n || norm3(cross3([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [d[0] - a[0], d[1] - a[1], d[2] - a[2]])); uv = uv || [[0, 0], [1, 0], [1, 1], [0, 1]]; const k = [a, b, c, d].map((p, i) => this.vert(p, Array.isArray(n[0]) ? n[i] : n, [uv[i][0], uv[i][1], t])); this.i.push(k[0], k[1], k[2], k[0], k[2], k[3]); }
    tri(a, b, c, t = 0) { const n = norm3(cross3([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]])); this.i.push(this.vert(a, n, [0, 0, t]), this.vert(b, n, [1, 0, t]), this.vert(c, n, [0, 1, t])); }
    box(c, s, t = 0, taper = 1) {
      const [x, y, z] = c, a = s[0] / 2, b = s[1] / 2, d = s[2] / 2, k = taper, p = (i, j, l) => [x + a * i * (j > 0 ? k : 1), y + b * j, z + d * l * (j > 0 ? k : 1)];
      this.quad(p(-1, -1, 1), p(1, -1, 1), p(1, 1, 1), p(-1, 1, 1), null, t); this.quad(p(1, -1, -1), p(-1, -1, -1), p(-1, 1, -1), p(1, 1, -1), null, t);
      this.quad(p(1, -1, 1), p(1, -1, -1), p(1, 1, -1), p(1, 1, 1), null, t); this.quad(p(-1, -1, -1), p(-1, -1, 1), p(-1, 1, 1), p(-1, 1, -1), null, t);
      this.quad(p(-1, 1, 1), p(1, 1, 1), p(1, 1, -1), p(-1, 1, -1), null, t); this.quad(p(-1, -1, -1), p(1, -1, -1), p(1, -1, 1), p(-1, -1, 1), null, t); return this;
    }
    tube(a, b, ra, rb, n = 6, t = 0, cap = false) {
      const d = norm3([b[0] - a[0], b[1] - a[1], b[2] - a[2]]), u = norm3(cross3(d, Math.abs(d[1]) > .9 ? [1, 0, 0] : [0, 1, 0])), w = cross3(d, u), k = [];
      for (let i = 0; i <= n; i++) { const g = i / n * TAU, c = Math.cos(g), s = Math.sin(g), q = [u[0] * c + w[0] * s, u[1] * c + w[1] * s, u[2] * c + w[2] * s]; k.push(this.vert([a[0] + q[0] * ra, a[1] + q[1] * ra, a[2] + q[2] * ra], q, [i / n, 0, t]), this.vert([b[0] + q[0] * rb, b[1] + q[1] * rb, b[2] + q[2] * rb], q, [i / n, 1, t])); }
      for (let i = 0; i < n; i++) this.i.push(k[i * 2], k[i * 2 + 2], k[i * 2 + 1], k[i * 2 + 1], k[i * 2 + 2], k[i * 2 + 3]);
      if (cap) for (const [e, r, s] of [[a, ra, -1], [b, rb, 1]]) { const m = this.vert(e, mul3(d, s), [0, 0, t]); const f = []; for (let i = 0; i <= n; i++) { const g = i / n * TAU, c = Math.cos(g) * r, q = Math.sin(g) * r; f.push(this.vert([e[0] + u[0] * c + w[0] * q, e[1] + u[1] * c + w[1] * q, e[2] + u[2] * c + w[2] * q], mul3(d, s), [0, 0, t])); } for (let i = 0; i < n; i++) this.i.push(m, f[i], f[i + 1]); }
      return this;
    }
    done() { return { V: new Float32Array(this.v), I: new Uint32Array(this.i) }; }
  }
  const UVL = [[.01, .01], [.49, .01], [.49, .99], [.01, .99]], UVN = [[.51, .01], [.99, .01], [.99, .99], [.51, .99]];
  /* mid: same tree seen from afar, without the twigs and with half as many, larger leaves */
  function deciduous(seed, low, mid) {
    const g = new Geo(), R = rng(seed), C = [0, 6.2, 0], rs = () => R() * 2 - 1; let lf = 0;
    const leaf = (p, s) => { if (mid) s *= 1.36; const u = norm3([rs(), rs() * .6, rs()]), w = norm3(cross3(u, [rs(), rs(), rs() + .01])), t = 1.001 + R() * .99; const n = norm3([p[0] - C[0], (p[1] - C[1]) * 1.1 + 1.2, p[2] - C[2]]); const q = (a, b) => [p[0] + (u[0] * a + w[0] * b) * s, p[1] + (u[1] * a + w[1] * b) * s, p[2] + (u[2] * a + w[2] * b) * s]; if (mid && ++lf % 2) return; g.quad(q(-1, -1), q(1, -1), q(1, 1), q(-1, 1), n, t, UVL); };
    function br(p, d, len, r, lv) {
      const mid = [p[0] + d[0] * len * .5 + rs() * len * .05, p[1] + d[1] * len * .5, p[2] + d[2] * len * .5 + rs() * len * .05], e = [p[0] + d[0] * len, p[1] + d[1] * len, p[2] + d[2] * len], sd = low ? 3 : lv < 1 ? 7 : lv < 2 ? 5 : 3;
      if (lv < (mid ? 3 : low ? 2 : 9)) { g.tube(p, mid, r, r * .84, sd); g.tube(mid, e, r * .84, r * .66, sd); }
      const last = low ? 2 : 4;
      if (lv >= last) { const n = low ? 3 : 2; for (let i = 0; i < n; i++) leaf([e[0] + rs() * (low ? 1.3 : .55), e[1] + rs() * (low ? 1.2 : .5), e[2] + rs() * (low ? 1.3 : .55)], (low ? 1.9 : .66) * (.8 + R() * .5)); return; }
      if (!low && lv === 3) leaf(e, .5);
      const n = lv === 0 ? 4 : R() < .35 ? 4 : 3, off = R() * TAU;
      for (let i = 0; i < n; i++) { const a = off + i / n * TAU + rs() * .4, sp = lv === 0 ? .55 + R() * .3 : .5 + R() * .4; const u = norm3(cross3(d, [.3, .1, 1])), w = cross3(d, u); const nd = norm3([d[0] * Math.cos(sp) + (u[0] * Math.cos(a) + w[0] * Math.sin(a)) * Math.sin(sp), d[1] * Math.cos(sp) + (u[1] * Math.cos(a) + w[1] * Math.sin(a)) * Math.sin(sp) + .16, d[2] * Math.cos(sp) + (u[2] * Math.cos(a) + w[2] * Math.sin(a)) * Math.sin(sp)]); br(e, nd, len * (.70 + R() * .16), r * .6, lv + 1); }
      if (lv === 0 && !low) br(e, norm3([rs() * .15, 1, rs() * .15]), len * .8, r * .66, 1);
    }
    br([0, -.3, 0], norm3([rs() * .06, 1, rs() * .06]), 2.7, .27, 0); return g.done();
  }
  function conifer(seed, low, mid) {
    const g = new Geo(), R = rng(seed), H = 12; g.tube([0, -.3, 0], [0, H * .97, 0], .24, .03, low ? 4 : 7);
    const W = low ? 7 : 29; for (let k = 0; k < W; k++) { const t = k / (W - 1), y = 1 + (H - 1.15) * Math.pow(t, .84), L = Math.pow(1 - t, .82) * 2.7 + .5, n = low ? 4 : Math.round(lerp(7, 4, t)), o = R() * TAU;
      for (let i = 0; i < n; i++) { const a = o + i / n * TAU + (R() - .5) * .5, l = L * (.82 + R() * .3) * (mid ? 1.06 : 1), c = Math.cos(a), s = Math.sin(a), dr = -.34 - .28 * (1 - t) + R() * .16, w = l * (low ? .85 : mid ? .78 : .5), y0 = y + (R() - .5) * .3; const P = (u, v) => [c * u * l - s * v * w, y0 + u * l * dr + Math.pow(u, 2) * l * .12 - Math.abs(v) * w * .22, s * u * l + c * v * w]; const nn = norm3([c * .75, .72, s * .75]); if (mid && (i + k) % 2) { R(); continue; } g.quad(P(0, -1), P(1, -1), P(1, 1), P(0, 1), nn, 1.001 + R() * .99, [[.51, .01], [.51, .99], [.99, .99], [.99, .01]].map((q, j) => [[.51, .01], [.51, .99], [.99, .99], [.99, .01]][j])); } }
    return g.done();
  }
  function meshes() {
    const m = {}; m.box = new Geo().box([0, 0, 0], [1, 1, 1]).done();
    { const g = new Geo(), a = [-.5, -.5], b = [.5, -.5], c = [0, .5]; const f = (p, z) => [p[0], p[1], z]; g.tri(f(a, .5), f(b, .5), f(c, .5)); g.tri(f(b, -.5), f(a, -.5), f(c, -.5)); g.quad(f(b, .5), f(b, -.5), f(c, -.5), f(c, .5)); g.quad(f(a, -.5), f(a, .5), f(c, .5), f(c, -.5)); g.quad(f(a, -.5), f(b, -.5), f(b, .5), f(a, .5)); m.prism = g.done(); }
    { const g = new Geo(), p = [[-.5, -.5, .5], [.5, -.5, .5], [.5, -.5, -.5], [-.5, -.5, -.5]], t = [0, .5, 0]; for (let i = 0; i < 4; i++) g.tri(p[i], p[(i + 1) % 4], t); m.pyr = g.done(); }
    m.cyl = new Geo().tube([0, -.5, 0], [0, .5, 0], .5, .5, 12, 0, true).done();
    { const g = new Geo(); g.box([0, .62, 0], [1.78, .55, 4.2], 0, .96); g.box([0, 1.12, -.25], [1.6, .52, 2.3], 2, .78); g.box([0, 1.39, -.25], [1.24, .05, 1.75], 0); g.box([.6, .68, 2.08], [.32, .16, .06], 0); for (const x of [-.82, .82]) for (const z of [-1.3, 1.32]) g.tube([x - .11, .34, z], [x + .11, .34, z], .34, .34, 12, 3, true); m.car = g.done(); }
    { const g = new Geo(), n = 8; const w = t => Math.sin(Math.pow(t, .62) * Math.PI) * .95 + .02; for (let i = 0; i < n; i++) { const a = i / n, b = (i + 1) / n, z0 = -3 + a * 6, z1 = -3 + b * 6, wa = w(1 - a), wb = w(1 - b); for (const s of [1, -1]) { const q = [[s * wa, .55, z0], [s * wb, .55, z1], [s * wb * .4, -.35, z1], [s * wa * .4, -.35, z0]]; s > 0 ? g.quad(q[3], q[2], q[1], q[0]) : g.quad(q[0], q[1], q[2], q[3]); } g.quad([-wa, .5, z0], [-wb, .5, z1], [wb, .5, z1], [wa, .5, z0], [0, 1, 0]); } g.tube([0, .3, .4], [0, 8.2, .4], .06, .04, 6, 1); g.quad([.04, 1.2, .3], [.45, 1.2, -2.8], [.06, 7.9, .25], [.05, 7.9, .3], [1, .1, .1], 2); g.quad([.04, 1, .6], [.35, .9, 2.8], [.05, 6.8, .5], [.04, 6.8, .5], [1, .1, .1], 2); m.boat = g.done(); }
    m.treeA = deciduous(11); m.treeB = deciduous(42); m.con = conifer(5); m.conL = conifer(9, true); m.decL = deciduous(77, true);
    m.lod = { treeA: deciduous(11, false, true), treeB: deciduous(42, false, true), con: conifer(5, false, true) }; return m;
  }
  /* Hand-drawn foliage: leaf cluster on the left, needle branch on the right */
  function leafCanvas() {
    const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const x = c.getContext('2d'), R = rng(3);
    for (let i = 0; i < 175; i++) { const a = R() * TAU, r = Math.sqrt(R()) * 205, px = 256 + Math.cos(a) * r, py = 256 + Math.sin(a) * r, s = 15 + R() * 17, g = (95 + R() * 150) | 0; x.save(); x.translate(px, py); x.rotate(R() * TAU); x.fillStyle = `rgb(${g},${g},${(g * .9) | 0})`; x.beginPath(); x.moveTo(-s, 0); x.quadraticCurveTo(-s * .1, -s * .85, s, 0); x.quadraticCurveTo(-s * .1, s * .85, -s, 0); x.fill(); x.strokeStyle = 'rgba(0,0,0,.18)'; x.lineWidth = 1.5; x.beginPath(); x.moveTo(-s, 0); x.lineTo(s, 0); x.stroke(); x.restore(); }
    x.save(); x.beginPath(); x.rect(512, 0, 512, 512); x.clip(); x.translate(512, 256);
    const nd = (px, py, a, l) => { const g = (105 + R() * 130) | 0; x.strokeStyle = `rgb(${g},${g},${g})`; x.lineWidth = 4.2; x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l); x.stroke(); };
    for (let i = 0; i < 22; i++) { const t = i / 22, px = 8 + t * 470, L = (1 - t * .82) * 215 * (.8 + R() * .3); for (const s of [1, -1]) { const a = s * (1.0 - t * .35); for (let k = 0; k < 24; k++) { const f = k / 24, qx = px + Math.cos(a) * L * f, qy = Math.sin(a) * L * f; nd(qx, qy, a + .75, 25); nd(qx, qy, a - .75, 25); } x.strokeStyle = 'rgb(70,60,52)'; x.lineWidth = 4; x.beginPath(); x.moveTo(px, 0); x.lineTo(px + Math.cos(a) * L, Math.sin(a) * L); x.stroke(); } }
    x.strokeStyle = 'rgb(70,58,48)'; x.lineWidth = 9; x.beginPath(); x.moveTo(0, 0); x.lineTo(480, 0); x.stroke(); x.restore(); return c;
  }

  /* ---------- Village ---------- */
  const pieces = [], byMesh = {}; const R = rng(2026);
  function add(mesh, p, q, s, c, mat, st, o = {}) { const e = { mesh, p: [...p], q: [...q], hp: [...p], hq: [...q], s, c, mat, st, rnd: R(), v: [0, 0, 0], w: [0, 0, 0], state: 0, r: o.r ?? Math.max(.08, Math.min(s[0], s[1], s[2]) * .5), k: o.k ?? 1, t: 0 }; pieces.push(e); (byMesh[mesh] ||= []).push(e); return e; }
  const shade = (c, a = .12) => { const k = 1 + (R() - .5) * 2 * a; return [c[0] * k, c[1] * k, c[2] * k]; };
  function house(cx, cz, rot, W, D, fl, o = {}) {
    const y0 = Math.max(height(cx, cz), height(cx + 3, cz), height(cx - 3, cz)) + .35, qy = Q.axis([0, 1, 0], rot), fh = 2.65;
    const wp = p => { const r = Q.rot(qy, p); return [cx + r[0], y0 + p[1], cz + r[2]]; };
    const put = (m, p, s, c, mat, st, q, e) => add(m, wp(p), q ? Q.mul(qy, q) : qy, s, c, mat, st, e);
    const stone = o.stone || [.40, .38, .35], wall = o.wall || [.72, .66, .56], wood = o.wood || [.30, .185, .105], roof = o.roof || [.30, .17, .13], sh = o.sh || [.10, .22, .20];
    put('box', [0, -1.1, 0], [W + .3, 2.3, D + .3], stone, 3, 1e9);
    for (let f = 0; f < fl; f++) {
      const y = .05 + f * fh + fh / 2, up = f > 0 && o.chalet, mat = up ? 1 : o.brick ? 3 : 0, col = up ? wood : wall;
      for (let side = 0; side < 4; side++) {
        const len = side % 2 ? D : W, n = Math.max(2, Math.round(len / 2.3)), pw = len / n, a = side * Math.PI / 2, qs = Q.axis([0, 1, 0], a), off = (side % 2 ? W : D) / 2;
        for (let i = 0; i < n; i++) {
          const l = -len / 2 + pw * (i + .5), at = (u, h, e) => { const r = Q.rot(qs, [u, 0, off + e]); return [r[0], h, r[2]]; };
          put('box', at(l, y, -.12), [pw, fh, .24], shade(col, .05), mat, 47 + R() * 17 - f * 4, qs);
          const door = side === 0 && f === 0 && i === (n >> 1);
          if (door) { put('box', at(l, y - .27, .04), [1.05, 2.1, .12], shade(wood), 1, 44 + R() * 8, qs); }
          else if (R() < .82) { const wh = 1.18; put('box', at(l, y + .12, .03), [.95, wh, .10], [1, 1, 1], 4, 40 + R() * 10, qs, { k: 1.2 }); for (const s of [-1, 1]) put('box', at(l + s * .70, y + .12, .05), [.42, wh + .06, .06], shade(sh), 1, 33 + R() * 9, qs, { k: 1.6 }); if (R() < .4 && f) put('box', at(l, y - .62, .18), [.95, .2, .24], shade([.45, .12, .10], .5), 8, 34 + R() * 6, qs, { k: 1.5 }); }
        }
      }
    }
    const top = .05 + fl * fh, pitch = o.pitch || .60, ov = .75, half = W / 2 + ov, sl = half / Math.cos(pitch), rh = W / 2 * Math.tan(pitch), nz = Math.max(3, Math.round(D / 2.2)), dz = (D + ov * 2) / nz, ns = 3;
    for (const s of [-1, 1]) put('prism', [0, top + rh / 2, s * (D / 2 - .13)], [W, rh, .24], shade(o.chalet ? wood : wall, .05), o.chalet ? 1 : 0, 43 + R() * 8);
    if (rh > 1.8) put('box', [0, top + rh * .36, D / 2 + .02], [.8, .9, .1], [1, 1, 1], 4, 40, null, { k: 1.2 });
    for (const s of [-1, 1]) { const qr = Q.axis([0, 0, 1], -s * pitch); for (let i = 0; i < nz; i++) for (let j = 0; j < ns; j++) { const u = (j + .5) / ns * sl, x = s * Math.cos(pitch) * u, y = top + rh + .12 - Math.sin(pitch) * u, z = -(D / 2 + ov) + dz * (i + .5); put('box', [x, y, z], [sl / ns + .03, .17, dz + .02], shade(roof, .07), o.slate ? 2 : 2, 31 + R() * 13, qr, { k: 1.35 }); } }
    put('box', [0, top + rh + .2, 0], [.34, .2, D + ov * 2], shade(roof, .05), 6, 40, null);
    put('box', [W * .24, top + rh * .8 + .35, -D * .2], [.75, rh * .7 + 1.1, .75], shade(stone), 3, 50 + R() * 8);
    if (o.chalet) { put('box', [0, .05 + fh, D / 2 + .55], [W * .96, .14, 1.1], shade(wood), 1, 42); for (let i = 0; i < 9; i++) put('box', [-W * .46 + i * W * .115, .55 + fh, D / 2 + 1.05], [.09, .9, .06], shade(wood), 1, 36 + R() * 6, null, { k: 1.6 }); put('box', [0, 1.02 + fh, D / 2 + 1.05], [W * .96, .1, .12], shade(wood), 1, 38); }
    return y0;
  }
  function build() {
    const cream = [.74, .67, .55], white = [.80, .78, .73], ochre = [.66, .47, .27], rose = [.68, .48, .40], slate = [.17, .18, .20], tile = [.36, .17, .11], brown = [.23, .145, .095];
    house(14, -92, .28, 8.4, 9.6, 2, { chalet: 1, wall: white, roof: brown, sh: [.32, .07, .06] });
    house(34, -112, -.22, 8, 8.8, 2, { wall: ochre, roof: tile, sh: [.09, .20, .26] });
    house(54, -96, -.5, 9.2, 8.4, 2, { chalet: 1, wall: cream, roof: brown, sh: [.08, .20, .12] });
    house(2, -126, .55, 7.6, 8.6, 1, { wall: cream, roof: tile, sh: [.13, .24, .33] });
    house(27, -146, .1, 8.6, 9, 2, { wall: rose, roof: slate, slate: 1, sh: [.72, .70, .64] });
    house(76, -128, -.7, 8.4, 10, 2, { chalet: 1, wall: white, roof: slate, slate: 1 });
    house(-19, -152, .8, 8, 8.4, 2, { wall: white, roof: tile, sh: [.32, .07, .06] });
    house(98, -158, -.4, 8.6, 9.4, 2, { wall: ochre, roof: brown, sh: [.09, .20, .12] });
    house(-46, -128, 1.0, 10.5, 13, 1, { wall: [.33, .10, .07], wood: [.33, .10, .07], chalet: 0, roof: slate, slate: 1, pitch: .8, sh: white });
    house(10, -176, -.15, 8, 8, 2, { chalet: 1, wall: cream, roof: brown });
    house(74, -184, .2, 8.2, 8.4, 1, { wall: rose, roof: tile });
    /* Church and steeple */
    { const x = 50, z = -153, y = house(x, z, -.12, 8.6, 15, 2, { wall: white, roof: slate, slate: 1, pitch: .85, sh: [.35, .33, .30] }); const q = Q.axis([0, 1, 0], -.12), tx = x - 1, tz = z + 9.6; for (let i = 0; i < 5; i++) for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const r = Q.rot(q, [a * 1.2, 0, b * 1.2]); add('box', [tx + r[0], y + 1.5 + i * 3, tz + r[2]], q, [2.4, 3, 2.4], shade(white, .05), 0, 58 + R() * 14); } for (let s = 0; s < 4; s++) { const qq = Q.mul(q, Q.axis([0, 1, 0], s * Math.PI / 2)), r = Q.rot(qq, [0, 0, 2.42]); add('box', [tx + r[0], y + 13, tz + r[2]], qq, [1.2, 2, .12], [1, 1, 1], 4, 44); } add('box', [tx, y + 15.2, tz], q, [5.4, .4, 5.4], shade(slate), 6, 56); add('pyr', [tx, y + 19.7, tz], q, [5, 8.8, 5], slate, 2, 52); add('box', [tx, y + 24.9, tz], q, [.12, 1.8, .12], [.5, .4, .15], 5, 46); add('box', [tx, y + 25.2, tz], q, [.8, .12, .12], [.5, .4, .15], 5, 46); }
    /* Fences, street lamps, poles */
    const path = d => 4 + Math.sin(d * .028) * 9 + d * .16, Id = [0, 0, 0, 1];
    for (const s of [-1, 1]) for (let i = 0; i < 24; i++) { const d = 22 + i * 3.1, d2 = d + 3.1, x = path(d) + s * 3.6, x2 = path(d2) + s * 3.6, y = height(x, -d), y2 = height(x2, -d2); add('box', [x, y + .5, -d], Id, [.14, 1.25, .14], shade([.33, .25, .17]), 1, 38 + R() * 12, { k: 1.3 }); const dx = x2 - x, dy = y2 - y, dz = -(d2 - d), L = Math.hypot(dx, dy, dz), ya = Math.atan2(dx, dz), pi = -Math.asin(dy / L), q = Q.mul(Q.axis([0, 1, 0], ya), Q.axis([1, 0, 0], pi)); for (const h of [.45, .88]) add('box', [(x + x2) / 2, (y + y2) / 2 + h, -(d + d2) / 2], q, [.07, .13, L], shade([.36, .27, .18]), 1, 34 + R() * 10, { k: 1.5 }); }
    for (const [d, s] of [[52, 1], [74, -1], [97, 1], [121, -1], [140, 1]]) { const x = path(d) + s * 4.6, y = height(x, -d); add('cyl', [x, y + 2.2, -d], Id, [.13, 4.6, .13], [.06, .065, .07], 5, 54 + R() * 8, { r: .15 }); add('box', [x - s * .45, y + 4.45, -d], Id, [1, .07, .07], [.06, .065, .07], 5, 50); add('box', [x - s * .9, y + 4.25, -d], Id, [.34, .34, .34], [.8, .8, .7], 7, 45, { k: 1.4 }); }
    /* Cars, hay bales, boats */
    for (const [x, z, a, c] of [[21, -80, .5, [.48, .04, .035]], [41, -98, 1.7, [.10, .17, .30]], [63, -112, .3, [.62, .62, .60]], [6, -110, 2.1, [.75, .74, .70]], [84, -142, 1.1, [.07, .20, .13]]]) add('car', [x, height(x, z), z], Q.axis([0, 1, 0], a), [1, 1, 1], c, 5, 46 + R() * 10, { r: .35, k: .75 });
    for (let i = 0; i < 11; i++) { const x = -34 - R() * 58, z = -48 - R() * 62, y = height(x, z); add('cyl', [x, y + .68, z], Q.mul(Q.axis([0, 1, 0], R() * 3), Q.axis([0, 0, 1], Math.PI / 2)), [1.45, 1.25, 1.45], shade([.62, .49, .24]), 8, 40 + R() * 10, { r: .7 }); }
    for (const [x, z, a, c] of [[70, -330, .8, [.75, .74, .7]], [-60, -390, 2.2, [.30, .08, .06]], [150, -470, 1.4, [.09, .16, .28]], [-10, -520, .3, [.75, .74, .7]], [28, -296, 2.7, [.10, .24, .20]]]) add('boat', [x, .05, z], Q.axis([0, 1, 0], a), [1, 1, 1], c, 13, 42 + R() * 8, { r: .3, k: .9 });
    /* Trees: a few in the foreground, then around the village */
    const tree = (m, x, z, s, st) => { const g = m === 'con' ? [.105, .165, .085] : [.80, .92, .66]; add(m, [x, height(x, z) - .1, z], Q.axis([0, 1, 0], R() * TAU), [s, s * (.92 + R() * .2), s], shade(g, .16), m === 'con' ? 12 : m === 'treeA' ? 10 : 11, st || 44 + R() * 20, { r: .45, k: .85 }); };
    tree('treeA', 21.5, -30, 1.02, 52); tree('con', -27, -46, 1.05, 52); tree('con', -34, -54, .82); tree('treeB', 33, -52, .95); tree('treeB', -22, -84, 1);
    const ok = (x, z) => pieces.every(p => p.mat !== 3 || p.s[0] < 5 || Math.hypot(p.hp[0] - x, p.hp[2] - z) > 9.5) && Math.abs(x - path(-z)) > 6;
    for (let n = 0, t = 0; n < 46 && t < 900; t++) { const x = -110 + R() * 260, z = -66 - R() * 170; if (height(x, z) < 1.2 || !ok(x, z)) continue; const f = R(); tree(f < .42 ? 'con' : f < .72 ? 'treeA' : 'treeB', x, z, .62 + R() * .5); n++; }
    return byMesh;
  }
  /* Distant forests (fixed scenery) */
  function forest() {
    const o = { conL: [], decL: [] }, r = rng(99);
    for (let t = 0; t < 26000 && o.conL.length + o.decL.length < 2300 * 15; t++) {
      const a = (r() * 2 - 1) * 48 * D2R, R0 = 175 + Math.pow(r(), 1.3) * 1750, x = Math.sin(a) * R0, z = -Math.cos(a) * R0; if (R0 < 260 && Math.abs(x) < 130) continue;
      const h = height(x, z); if (h < 1.6) continue; const cl = Noise.fbm(x * .007 + 40, z * .007, 3); if (cl < -.05 + r() * .22 - sstep(10, 60, h) * .16) continue;
      const c = Noise.n2(x * .01, z * .01) + r() * .7 > .02, s = (.75 + r() * .7) * (c ? 1.05 : .95), q = Q.axis([0, 1, 0], r() * TAU), g = c ? mul3([.095, .15, .08], .75 + r() * .5) : mul3([.40, .50, .36], .7 + r() * .5);
      (c ? o.conL : o.decL).push(x, h - .2, z, ...q, s, s * (.85 + r() * .35), s, ...g, c ? 12 : 10, r());
    } return o;
  }

  /* ---------- Debris physics ---------- */
  const near = { crash: 0 };
  /* wind(p) -> [vx,vy,vz]; returns true if something moved */
  function step(dt, wind, waterY, rate = 5) {
    let moved = false; near.crash = 0;
    for (const e of pieces) {
      if (e.state === 0) {
        if (e.st > 1e8) continue; const w = wind(e.p[0], e.p[1] + (e.mat > 9 ? 4 : 0), e.p[2]), s = Math.hypot(w[0], w[1], w[2]);
        if (s > e.st && Math.random() < dt * rate * (s / e.st)) { e.state = 1; e.t = 0; e.v = [w[0] * .12, 2 + Math.random() * 4, w[2] * .12]; e.w = [(Math.random() - .5) * 3, (Math.random() - .5) * 3, (Math.random() - .5) * 3]; near.crash += e.s[0] * e.s[1] > 1.5 ? 1 : .25; moved = true; }
      } else if (e.state === 1 || e.state === 2) {
        const w = wind(e.p[0], e.p[1], e.p[2]), s = Math.hypot(w[0], w[1], w[2]); if (e.state === 2) { if (s < e.st * .75) continue; e.state = 1; }
        moved = true; e.t += dt; const g = height(e.p[0], e.p[2]), ov = g < waterY, fl = Math.max(g, waterY - .15) + e.r * .8;
        const dr = 1.25 * e.k * clamp(s / 40, .12, 1.6); for (let i = 0; i < 3; i++) e.v[i] += (w[i] - e.v[i]) * Math.min(dr * dt, .5); e.v[1] -= 9.8 * dt * (e.p[1] > 230 ? 2.5 : 1);
        for (let i = 0; i < 3; i++) e.p[i] += e.v[i] * dt;
        const sp = Math.hypot(e.v[0], e.v[1], e.v[2]); for (let i = 0; i < 3; i++) { e.w[i] += (Math.random() - .5) * sp * dt * 1.6; e.w[i] *= 1 - dt * .5; e.w[i] = clamp(e.w[i], -9, 9); }
        const wl = Math.hypot(...e.w); if (wl > .01) { const dq = Q.axis([e.w[0] / wl, e.w[1] / wl, e.w[2] / wl], wl * dt); const n = Q.mul(dq, e.q), l = Math.hypot(...n); e.q = n.map(v => v / l); }
        if (e.p[1] < fl) { e.p[1] = fl; if (e.v[1] < -5) near.crash += .3; e.v[1] = Math.abs(e.v[1]) * (ov ? .05 : .25); e.v[0] *= .82; e.v[2] *= .82; e.w = e.w.map(v => v * .7); if (Math.hypot(...e.v) < 1.3 && s < e.st * .6) { e.state = 2; e.v = [0, 0, 0]; } }
        if (Math.abs(e.p[0]) > 900 || e.p[2] > 160 || e.p[2] < -1300) { if (Math.random() < .5) { e.p = [e.hp[0] + (Math.random() - .5) * 110, 90 + Math.random() * 110, e.hp[2] + (Math.random() - .5) * 90]; e.v = [(Math.random() - .5) * 14, -6, (Math.random() - .5) * 14]; } else { e.state = 2; e.p[1] = fl; } } /* half of it falls back as rubble rain on the village */
      } else if (e.state === 3) {
        moved = true; e.t += dt; const u = clamp((e.t - e.dl) / 1.5); if (u <= 0) continue; const k = u < .5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2; for (let i = 0; i < 3; i++) e.p[i] = lerp(e.fp[i], e.hp[i], k); e.p[1] += Math.sin(k * Math.PI) * e.arc; e.q = Q.nlerp(e.fq, e.hq, k); if (u >= 1) { e.state = 0; e.p = [...e.hp]; e.q = [...e.hq]; near.crash += .12; }
      }
    } return moved;
  }
  /* Rebuilding: every piece goes back to its place, from the foundations to the roof */
  function rebuild(fast) { for (const e of pieces) if (e.state) { const d = Math.hypot(e.p[0] - e.hp[0], e.p[2] - e.hp[2]); if (d > 260) { const a = Math.random() * TAU; e.p = [e.hp[0] + Math.cos(a) * 60, 30 + Math.random() * 40, e.hp[2] + Math.sin(a) * 60]; } e.fp = [...e.p]; e.fq = [...e.q]; e.state = 3; e.t = 0; e.arc = 4 + Math.min(d, 90) * .16; e.dl = fast ? 0 : clamp((e.hp[1] - 2) * .30, 0, 6.5) + Math.random() * 1.4; } }
  /* End of the tornado: part of what was sucked up falls from the sky and litters the village */
  function scatter(wx, wz) { for (const e of pieces) if ((e.state === 1 || e.state === 2) && Math.random() < .48) { const h = 45 + Math.random() * 120, f = h / 22; e.p = [e.hp[0] + (Math.random() - .5) * 60 - wx * f, h, e.hp[2] + (Math.random() - .5) * 44 - wz * f]; e.v = [(Math.random() - .5) * 10, -14, (Math.random() - .5) * 10]; e.w = [Math.random() * 6 - 3, Math.random() * 6 - 3, Math.random() * 6 - 3]; e.state = 1; } }
  const damage = () => { let n = 0, t = 0; for (const e of pieces) if (e.st < 1e8) { t++; if (e.state === 1 || e.state === 2) n++; } return n / t; };
  function fill(list, arr) { let k = 0; for (const e of list) { arr[k] = e.p[0]; arr[k + 1] = e.p[1]; arr[k + 2] = e.p[2]; arr[k + 3] = e.q[0]; arr[k + 4] = e.q[1]; arr[k + 5] = e.q[2]; arr[k + 6] = e.q[3]; arr[k + 7] = e.s[0]; arr[k + 8] = e.s[1]; arr[k + 9] = e.s[2]; arr[k + 10] = e.c[0]; arr[k + 11] = e.c[1]; arr[k + 12] = e.c[2]; arr[k + 13] = e.mat; arr[k + 14] = e.rnd; k += 15; } }
  return { height, terrain, terrainIndex, terrainRange, waterGrid, meshes, leafCanvas, build, forest, step, scatter, rebuild, damage, fill, pieces, near };
})();
