/* WebGL2 render engine: assembles sky, terrain, village, water, tornado, precipitation and post-processing. */
'use strict';
const Scene = (() => {
  let gl, cv, G = { uWindDir: [1, 0] }, P = {}, T = {}, F = {}, geo = {}, inst = {}, emptyVAO, W = 0, H = 0, frame = 0, ready = false, paused = false;
  const TIERS = [
    { name: _t('Eco', 'Éco'), scale: .62, cl: .22, steps: 24, msaa: 0, sh: 1024, grass: 16000, lod: 30, ter: [2, 1], cle: 2, forest: .4, torn: .28, rain: 3500, shEvery: 6 },
    { name: _t('Medium', 'Moyenne'), scale: .82, cl: .27, steps: 32, msaa: 2, sh: 1536, grass: 34000, lod: 55, ter: [2, 1], cle: 2, forest: .75, torn: .36, rain: 6000, shEvery: 4 },
    { name: _t('High', 'Haute'), scale: 1, cl: .36, steps: 44, msaa: 4, sh: 2048, grass: 60000, lod: 110, ter: [1, 1], cle: 1, forest: 1, torn: .45, rain: 10000, shEvery: 2 },
    { name: 'Ultra', scale: 1, cl: .5, steps: 64, msaa: 4, sh: 4096, grass: 90000, lod: 1e9, ter: [1, 1], cle: 1, forest: 1, torn: .62, rain: 14000, shEvery: 1 }];
  let step = null, hold = 0, aniso = null, sized = '', tier = 2, autoQ = true, dyn = 1, ema = 16, slow = 0, fast = 0, lastTier = 0;
  /* Current visual state (S), easing towards the target (D) */
  const BASE = { cover: .3, type: 0, dens: 1, base: 1500, top: 3700, dark: 0, cirrus: .3, rain: 0, snow: 0, hail: 0, fog: 0, wind: 3, windDir: 250, light: 0, wet: 0, snowCover: 0, dust: 0, heat: 0, temp: 15, leaf: 1, autumn: 0, dry: 0, aurora: 0, rainbow: 0, surge: 0, ice: 0, haze: 1, petals: 0, fire: 0, birds: 9, snowLine: 640, frost: 0, el: 30, ha: 0, mel: -20, mha: 0, phase: .5, sat: 1 };
  const S = { ...BASE }, D = { ...BASE }; let over = null;
  let time = 0, last = 0, flash = 0, blur = 0, blurT = 0, mx = 0, my = 0, cmx = 0, cmy = 0, shake = 0, softFlash = false, cloudOff = [0, 0], speedup = 1, fade = 0;
  const cam = { p: [0, 0, 0], VP: null, IVP: null, PVP: null, fwd: [0, 0, -1], right: [1, 0, 0] };
  const tor = { x: 0, z: -900, r: 16, s: 0, h: 600, touch: 0, vmax: 80 }, dis = { type: null, t: 0, ef: 3, loop: true, rest: 0, fired: {} };

  /* ---------- GL tools ---------- */
  function prog(vs, fs, name) {
    const c = (t, s) => { const h = gl.createShader(t); gl.shaderSource(h, t === gl.FRAGMENT_SHADER ? s.replace('#version 300 es', '#version 300 es\n#define FRAG') : s); gl.compileShader(h); return h; };
    const a = c(gl.VERTEX_SHADER, vs), b = c(gl.FRAGMENT_SHADER, fs), p = gl.createProgram(); gl.attachShader(p, a); gl.attachShader(p, b); gl.linkProgram(p); return { p, a, b, name, u: null };
  }
  function check(o) { if (!gl.getProgramParameter(o.p, gl.LINK_STATUS)) throw new Error('Shader ' + o.name + ' : ' + (gl.getShaderInfoLog(o.a) || '') + (gl.getShaderInfoLog(o.b) || '') + gl.getProgramInfoLog(o.p)); o.u = []; const n = gl.getProgramParameter(o.p, gl.ACTIVE_UNIFORMS); for (let i = 0; i < n; i++) { const f = gl.getActiveUniform(o.p, i); o.u.push({ n: f.name.replace('[0]', ''), t: f.type, l: gl.getUniformLocation(o.p, f.name) }); } }
  function use(o, x = {}) {
    gl.useProgram(o.p); let k = 0;
    for (const u of o.u) {
      const v = x[u.n] !== undefined ? x[u.n] : G[u.n]; if (v === undefined) { if (!o.w) { console.warn('missing uniform', o.name, u.n); o.w = 1; } continue; }
      switch (u.t) { case 5126: gl.uniform1f(u.l, v); break; case 35664: gl.uniform2fv(u.l, v); break; case 35665: gl.uniform3fv(u.l, v); break; case 35666: gl.uniform4fv(u.l, v); break; case 35676: gl.uniformMatrix4fv(u.l, false, v); break; case 5124: gl.uniform1i(u.l, v); break; default: gl.activeTexture(gl.TEXTURE0 + k); gl.bindTexture(u.t === 35679 ? gl.TEXTURE_3D : gl.TEXTURE_2D, v); gl.uniform1i(u.l, k++); }
    }
  }
  function tex(w, h, ifmt, fmt, type, filt = gl.LINEAR, wrap = gl.CLAMP_TO_EDGE) { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, ifmt, w, h, 0, fmt, type, null); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filt); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filt); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap); return t; }
  function target(w, h, depth) { w = Math.max(1, w | 0); h = Math.max(1, h | 0); const t = tex(w, h, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT), f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); let d = null; if (depth) { d = tex(w, h, gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, gl.NEAREST); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, d, 0); } gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | (depth ? gl.DEPTH_BUFFER_BIT : 0)); return { f, t, d, w, h }; }
  const kill = o => { if (!o) return; gl.deleteFramebuffer(o.f); if (o.t) gl.deleteTexture(o.t); if (o.d) gl.deleteTexture(o.d); if (o.rc) gl.deleteRenderbuffer(o.rc); if (o.rd) gl.deleteRenderbuffer(o.rd); };
  function vao(attrs, idx) { const v = gl.createVertexArray(); gl.bindVertexArray(v); for (const a of attrs) { gl.bindBuffer(gl.ARRAY_BUFFER, a.b); for (const [loc, n, off] of a.l) { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, n, gl.FLOAT, false, a.s * 4, off * 4); if (a.i) gl.vertexAttribDivisor(loc, 1); } } if (idx) gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idx); gl.bindVertexArray(null); return v; }
  const buf = (d, t = gl.ARRAY_BUFFER, u = gl.STATIC_DRAW) => { const b = gl.createBuffer(); gl.bindBuffer(t, b); gl.bufferData(t, d, u); return b; };
  const bind = o => { gl.bindFramebuffer(gl.FRAMEBUFFER, o ? o.f : null); gl.viewport(0, 0, o ? o.w : cv.width, o ? o.h : cv.height); };
  const quad = () => { gl.bindVertexArray(emptyVAO); gl.drawArrays(gl.TRIANGLES, 0, 3); };

  /* ---------- Setup ---------- */
  async function init(canvas, onProgress = () => { }) {
    cv = canvas; gl = cv.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    if (!gl) throw new Error(_t('WebGL2 unavailable', 'WebGL2 indisponible')); if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) throw new Error(_t('HDR rendering unavailable', 'Rendu HDR indisponible')); gl.getExtension('OES_texture_float_linear');
    const wait = () => new Promise(r => setTimeout(r, 0)); emptyVAO = gl.createVertexArray(); const g = GLSL, c = g.common;
    onProgress(.05, _t('Mixing the light', 'Compilation de la lumière')); await wait();
    P = { noise: prog(g.fsq, g.noise3, 'noise'), sky: prog(g.fsq, g.sky, 'sky'), cl: prog(g.fsq, g.clouds, 'clouds'), bg: prog(g.fsq, g.bg, 'bg'), ter: prog(g.terVS, g.terFS, 'ter'), grass: prog(g.grassVS, g.grassFS, 'grass'), obj: prog(g.objVS, g.objFS, 'obj'), sh: prog(g.objVS, g.objSh, 'sh'), wat: prog(g.watVS, g.watFS, 'wat'), torn: prog(g.fsq, g.torn, 'torn'), part: prog(g.partVS, g.partFS, 'part'), deb: prog(g.debVS, g.debFS, 'deb'), bolt: prog(g.boltVS, g.boltFS, 'bolt'), bird: prog(g.birdVS, g.birdFS, 'bird'), copy: prog(g.fsq, g.copy, 'copy'), bow: prog(g.fsq, g.bow, 'bow'), down: prog(g.fsq, g.down, 'down'), up: prog(g.fsq, g.up, 'up'), mask: prog(g.fsq, g.mask, 'mask'), rays: prog(g.fsq, g.rays, 'rays'), fin: prog(g.fsq, g.final, 'final') };
    /* The driver compiles in the background: use that time for the CPU work */
    onProgress(.12, _t('Raising the mountains', 'Soulèvement des montagnes')); await wait(); makeTerrain();
    onProgress(.26, _t('Building the village', 'Construction du village')); await wait(); makeObjects();
    onProgress(.38, _t('Planting the meadows', 'Plantation des prairies')); await wait(); makeGrass();
    const ps = Object.values(P), par = gl.getExtension('KHR_parallel_shader_compile');
    for (let i = 0; i < ps.length; i++) { if (par) while (!gl.getProgramParameter(ps[i].p, par.COMPLETION_STATUS_KHR)) await new Promise(r => setTimeout(r, 12)); check(ps[i]); onProgress(.45 + .4 * i / ps.length, _t('Mixing the light', 'Compilation de la lumière')); await wait(); }
    G.uZ = 0; onProgress(.88, _t('Forming the clouds', 'Formation des nuages')); await wait(); makeNoise();
    T.lut = target(224, 112); gl.bindTexture(gl.TEXTURE_2D, T.lut.t); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    cam.p = [0, World.height(0, 0) + 2.3, 0];
    addEventListener('pointermove', e => { mx = e.clientX / innerWidth * 2 - 1; my = e.clientY / innerHeight * 2 - 1; }, { passive: true });
    addEventListener('resize', () => resize()); resize(); ready = true; last = performance.now(); requestAnimationFrame(loop); onProgress(1, _t('Ready', 'Prêt'));
  }
  function makeNoise() {
    const n = 96; T.n3 = gl.createTexture(); gl.bindTexture(gl.TEXTURE_3D, T.n3); gl.texStorage3D(gl.TEXTURE_3D, 1, gl.RGBA8, n, n, n); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.REPEAT], [gl.TEXTURE_WRAP_R, gl.REPEAT]]) gl.texParameteri(gl.TEXTURE_3D, k, v);
    const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.viewport(0, 0, n, n); gl.disable(gl.DEPTH_TEST); for (let i = 0; i < n; i++) { gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, T.n3, 0, i); use(P.noise, { uSlice: (i + .5) / n }); quad(); if (i % 16 === 15) gl.flush(); } gl.deleteFramebuffer(f);
    /* 2D noise: r = soft cloud, g = second pattern, ba = slope (for fine relief) */
    const m = 256, h = new Float32Array(m * m), h2 = new Float32Array(m * m), d = new Uint8Array(m * m * 4); const fb = (x, y, o, s) => { let v = 0, a = .5, p = 5; for (let i = 0; i < o; i++) { v += Noise.n2(x * p + s, y * p + s, p) * a; a *= .53; p *= 2; } return v; };
    for (let y = 0; y < m; y++) for (let x = 0; x < m; x++) { h[y * m + x] = fb(x / m, y / m, 6, 0); h2[y * m + x] = fb(x / m + .37, y / m + .61, 5, 0); }
    for (let y = 0; y < m; y++) for (let x = 0; x < m; x++) { const i = y * m + x, dx = h[y * m + (x + 1) % m] - h[y * m + (x + m - 1) % m], dy = h[((y + 1) % m) * m + x] - h[((y + m - 1) % m) * m + x]; d[i * 4] = clamp(h[i] * .95 + .5) * 255; d[i * 4 + 1] = clamp(h2[i] * .95 + .5) * 255; d[i * 4 + 2] = clamp(-dx * 3.2 + .5) * 255; d[i * 4 + 3] = clamp(-dy * 3.2 + .5) * 255; }
    T.n2 = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, T.n2); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, m, m, 0, gl.RGBA, gl.UNSIGNED_BYTE, d); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT); const an = gl.getExtension('EXT_texture_filter_anisotropic'); aniso = an && (v => { gl.bindTexture(gl.TEXTURE_2D, T.n2); gl.texParameterf(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, v); });
    T.leaf = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, T.leaf); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, World.leafCanvas()); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameterf(gl.TEXTURE_2D, gl.TEXTURE_MAX_LOD, 5); if (an) gl.texParameterf(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, 4);
    G.uN3 = T.n3; G.uN2 = T.n2; G.uLeaf = T.leaf;
  }
  function makeTerrain() {
    const t = World.terrain(); geo.ter = { p: buf(t.P), n: buf(t.N), by: {} };
    const w = World.waterGrid(); geo.wat = { v: vao([{ b: buf(w.V), s: 2, l: [[0, 2, 0]] }], buf(w.I, gl.ELEMENT_ARRAY_BUFFER)), n: w.I.length };
  }
  /* Terrain at the level of detail of the current quality, built on first use */
  function terrainLod() {
    const [r, c] = TIERS[tier].ter, k = r * 10 + c, g = geo.ter; if (!g.by[k]) { const x = World.terrainIndex(r, c); g.by[k] = { v: vao([{ b: g.p, s: 3, l: [[0, 3, 0]] }, { b: g.n, s: 3, l: [[1, 3, 0]] }], buf(x.I, gl.ELEMENT_ARRAY_BUFFER)), at: x.at }; } return g.by[k];
  }
  const IL = [[3, 3, 0], [4, 4, 3], [5, 3, 7], [6, 3, 10], [7, 2, 13]];
  function makeObjects() {
    const m = World.meshes(), by = World.build(), fo = World.forest();
    const mk = (name, data, n, dynamic) => { const g = m[name], ib = buf(data, gl.ARRAY_BUFFER, dynamic ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW); const o = { v: vao([{ b: buf(g.V), s: 9, l: [[0, 3, 0], [1, 3, 3], [2, 3, 6]] }, { b: ib, s: 15, l: IL, i: true }], buf(g.I, gl.ELEMENT_ARRAY_BUFFER)), n: g.I.length, c: n, ib, data, name }, L = dynamic && m.lod[name];
      if (L) { const vb = buf(L.V), xb = buf(L.I, gl.ELEMENT_ARRAY_BUFFER), dist = Array.from({ length: n }, (_, i) => Math.hypot(data[i * 15], data[i * 15 + 2])); o.lod = { n: L.I.length, by: {}, get(lim) { let k = 0; while (k < n && dist[k] < lim) k++; const v = this.by[k] ||= { k, v: vao([{ b: vb, s: 9, l: [[0, 3, 0], [1, 3, 3], [2, 3, 6]] }, { b: ib, s: 15, l: IL.map(([a, b, c]) => [a, b, c + k * 15]), i: true }], xb) }; return v; } }; }
      return o; };
    for (const k in by) { const d = new Float32Array(by[k].length * 15); World.fill(by[k], d); if (m.lod[k]) { const near = new Map(by[k].map((o, i) => [o, Math.hypot(d[i * 15], d[i * 15 + 2])])); by[k] = [...by[k]].sort((a, b) => near.get(a) - near.get(b)); World.fill(by[k], d); } inst[k] = mk(k, d, by[k].length, true); inst[k].list = by[k]; }
    for (const k in fo) inst['f_' + k] = mk(k, new Float32Array(fo[k]), fo[k].length / 15, false);
    const bb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, bb); gl.bufferData(gl.ARRAY_BUFFER, 1400 * 8 * 4, gl.DYNAMIC_DRAW); geo.bolt = { b: bb, v: vao([{ b: bb, s: 8, l: [[0, 3, 0], [1, 3, 3], [2, 2, 6]], i: true }]), n: 0 };
  }
  function makeGrass() {
    const N = TIERS[tier].grass, a = new Float32Array(N * 6), r = rng(5); let k = 0;
    while (k < N) { const an = (r() * 2 - 1) * 50 * D2R, R = 2.2 + 58 * Math.pow(r(), .82), x = Math.sin(an) * R, z = -Math.cos(an) * R, d = -z, px = 4 + Math.sin(d * .028) * 9 + d * .16; if (Math.abs(x - px) < 1.9 && r() < .93) continue; const tf = Noise.fbm(x * .13, z * .13, 2); if (r() > .62 + tf) continue; a[k * 6] = x; a[k * 6 + 1] = World.height(x, z) - .03; a[k * 6 + 2] = z; a[k * 6 + 3] = (.20 + r() * .30) * (.85 + tf); a[k * 6 + 4] = tf; a[k * 6 + 5] = r(); k++; }
    geo.grass = { n: N, v: vao([{ b: buf(a), s: 6, l: [[0, 4, 0], [1, 2, 4]], i: true }]) };
  }

  /* ---------- Image buffers ---------- */
  function resize() {
    const q = TIERS[tier], dpr = Math.min(devicePixelRatio || 1, 1.5), cap = tier === 3 ? 2560 : 1920; let w = innerWidth * dpr, h = innerHeight * dpr; const k = Math.min(1, cap / w); w = Math.max(320, w * k | 0); h = Math.max(200, h * k | 0); const key = [w, h, tier, dyn].join(); if (key === sized) return; sized = key; if (aniso) aniso([2, 3, 8, 8][tier]); if (geo.grass.n < q.grass) makeGrass(); cv.width = w; cv.height = h;
    W = Math.round(w * q.scale * dyn); H = Math.round(h * q.scale * dyn); for (const o of [F.ms, F.a, F.b, F.c0, F.c1, F.t, F.r0, F.r1, F.sh, ...(F.dn || []), ...(F.up || [])]) kill(o); F = {};
    const max = Math.min(q.msaa, ...[...(gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES) || [0])].slice(0, 1), 8) || 0;
    F.a = target(W, H, true); F.b = target(W, H, true);
    if (max > 1) { const f = gl.createFramebuffer(), rc = gl.createRenderbuffer(), rd = gl.createRenderbuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.bindRenderbuffer(gl.RENDERBUFFER, rc); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, max, gl.RGBA16F, W, H); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, rc); gl.bindRenderbuffer(gl.RENDERBUFFER, rd); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, max, gl.DEPTH_COMPONENT24, W, H); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rd); if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE) F.ms = { f, rc, rd, w: W, h: H }; else kill({ f, rc, rd }); }
    F.c0 = target(w * q.cl, h * q.cl); F.c1 = target(w * q.cl, h * q.cl); F.t = target(w * q.torn, h * q.torn); F.r0 = target(w / 5, h / 5); F.r1 = target(w / 5, h / 5);
    F.dn = []; F.up = []; let a = W / 2, b = H / 2; for (let i = 0; i < 6; i++) { F.dn.push(target(a, b)); if (i < 5) F.up.push(target(a, b)); a /= 2; b /= 2; }
    const st = tex(q.sh, q.sh, gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL); const sf = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, sf); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, st, 0); gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE); F.sh = { f: sf, d: st, w: q.sh, h: q.sh }; G.uShad = st; frame = 0;
  }
  function setTier(t, auto = false) { autoQ = auto; step = null; hold = 0; if (t === tier && dyn === 1) return; tier = clamp(t, 0, 3); dyn = 1; resize(); Bus.emit('quality', { tier, auto: autoQ }); }
  function adapt(dt) {
    ema = lerp(ema, dt * 1000, .06); if (!autoQ || document.hidden || time - lastTier < 2.5) return;
    /* Aim for about 50 images a second with small resolution steps; below that, only give up detail when really slow */
    /* No faster after a step down? Then the browser itself limits the pace (battery saver, background): go back up and stop trying for a while */
    if (step) { const o = step; step = null; if (ema > o.ema * .9 && ema < 45) { tier = o.tier; dyn = o.dyn; hold = time + 90; slow = 0; lastTier = time; resize(); Bus.emit('quality', { tier, auto: true }); return; } } if (time < hold) return;
    const lim = tier > 1 || dyn > .76 && tier === 1 ? 21 : 33; if (ema > lim) slow += dt; else slow = Math.max(0, slow - dt * 2); if (ema < 17.6) fast += dt; else fast = 0;
    if (slow > 1.1) { slow = fast = 0; lastTier = time; step = { tier, dyn, ema }; if (dyn > .76) { dyn = dyn > .9 ? .86 : .75; resize(); } else if (tier > 0) { tier--; dyn = 1; resize(); Bus.emit('quality', { tier, auto: true }); } else if (dyn > .6) { dyn = .55; resize(); } ema = 17; }
  }

  /* ---------- Daylight ---------- */
  const AMB = [[-18, [.0105, .0145, .0275]], [-9, [.026, .035, .070]], [-4, [.075, .092, .17]], [0, [.17, .185, .285]], [6, [.29, .35, .52]], [15, [.40, .53, .80]], [40, [.50, .68, 1.0]]];
  const GREY = [[-18, .027], [-8, .052], [-3, .12], [2, .27], [10, .50], [25, .74], [50, .88]], EXPO = [[-18, 6.4], [-9, 3.6], [-3, 1.75], [3, 1.16], [12, 1.0], [40, .92]];
  const vis = (el, ha) => { const e = (el > 0 ? 3 + 16.5 * (1 - Math.exp(-el / 13)) : 3 + el * 1.4) * D2R, a = clamp(ha, -2.4, 2.4) * lerp(.035, .16, sstep(3, 24, el)) + .115; return [Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)]; };
  function light() {
    const el = S.el, over_ = sstep(.60, .97, S.cover), day = sstep(-1.8, 4, el), nt = 1 - sstep(-10, 0, el);
    const sv = vis(el, S.ha), sa = Math.atan2(sv[0], -sv[2]), st = [Math.sin(sa) * Math.cos(el * D2R), Math.sin(el * D2R), -Math.cos(sa) * Math.cos(el * D2R)], mv = vis(S.mel, S.mha), full = (.5 - .5 * Math.cos(S.phase * TAU)) * sstep(-3, 8, S.mel);
    const am = 1 / (Math.sin(Math.max(el, -.5) * D2R) + .15 * Math.pow(Math.max(el, -.5) + 3.885, -1.253)), Tn = [.0062 + .0024, .0145 + .0040, .0330 + .0046].map(b => Math.exp(-b * 6.4 * am * .92));
    let lc = mul3(Tn, 4.3 * day * Math.pow(1 - over_, 1.6) * (1 - S.dust * .8)), ld;
    { const a = clamp(S.ha, -2.4, 2.4) * .48 + .32, e = Math.max(Math.asin(sv[1]) / D2R * 1.9 + 4, 4) * D2R; ld = norm3([Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)]); }
    if (el < -2.5) { const a = Math.atan2(mv[0], -mv[2]) * 1.6 + .3, e = Math.max(Math.asin(clamp(mv[1], -1, 1)) / D2R * 2 + 8, 10) * D2R; ld = [Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)]; lc = mul3([.42, .56, .92], .085 * full * sstep(-2.5, -8, el) * Math.pow(1 - over_, 1.6)); }
    const gk = table(GREY, el) * (1 - .80 * S.dark) * (1 + .3 * full * nt), grey = [.88 * gk, .945 * gk, 1.03 * gk]; if (S.dark > .3 && day > .1) { const g = (S.dark - .3) * .5; grey[0] *= 1 - g * .22; grey[2] *= 1 - g * .10; }
    let amb = mul3(table(AMB, el), 1 + nt * full * 1.7); amb = mix3(amb, mul3(grey, .80), over_); amb = mul3(amb, 1 - S.dust * .35);
    const e2 = [sv[0], sv[1], sv[2]];
    Object.assign(G, { uSun: e2, uSunT: st, uSunV: sv, uMoonV: mv, uLight: ld, uLightCol: lc, uAmb: amb, uGrey: grey, uOver: over_, uNight: nt, uMoonI: full * nt * .010, uMie: (2.4e-6 + S.haze * 3.4e-6) * lerp(1, .40, sstep(5, 26, el)) + S.heat * 4e-6, uNightCol: mul3([.0021, .0033, .0072], nt), uStars: nt * (1 - over_ * .9), uMoonVis: sstep(-2, 2, S.mel) * sstep(.02, .10, .5 - .5 * Math.cos(S.phase * TAU)) * lerp(.55, 1.15, nt), uSunDisc: mul3(Tn, day * 1.0 * (1 - over_)), uPhase: S.phase, uExp: table(EXPO, el) * (1 + S.dark * .62) * (1 - S.fog * .16 - S.dust * .14), uLampOn: sstep(3, -4, el - S.dark * 6 - over_ * 2) });
    G.uHaze = 3.0e-5 * S.haze * (1 + S.rain * 2.2 + S.snow * 4 + S.heat * .8); G.uFog = 1.6e-2 * Math.pow(S.fog, 2.1) + S.rain * 3.0e-4 + S.snow * 1.05e-3 + S.dust * 5.5e-3; G.uFogH = lerp(46, 260, clamp(S.rain + S.snow + S.dust + S.fog * .3));
  }

  /* ---------- Lightning ---------- */
  const strikes = []; let nextStrike = 2, boltI = 0, boltGrow = 0, boltAge = 9;
  function strike(o = {}) {
    if (!ready) return;
    const near = o.near ?? Math.random() < .28, dist = o.dist || (near ? 420 + Math.random() * 700 : 1300 + Math.random() * 4200), a = o.az ?? (Math.random() * 2 - 1) * 26 * D2R, x = Math.sin(a) * dist, z = -Math.cos(a) * dist, cg = o.cg ?? Math.random() < .72;
    const n = 2 + (Math.random() * 3 | 0), pulses = []; let t = 0; for (let i = 0; i < n; i++) { pulses.push([t, (i ? .45 + Math.random() * .5 : 1)]); t += .07 + Math.random() * .13; }
    if (cg) buildBolt(x, z, dist); strikes.push({ t: 0, pulses, amp: (near ? 1.5 : .85) * (cg ? 1 : .8), cg, pos: [x, cg ? 1050 : S.base + 500, z] }); if (strikes.length > 3) strikes.shift(); if (cg) boltAge = 0; Bus.emit('thunder', { dist, cg, amp: near ? 1 : .6, pan: clamp(x / dist * 1.8, -1, 1) });
  }
  function buildBolt(x, z, dist) {
    const segs = [], y1 = Math.max(World.height(x, z), 0), y0 = S.base + 150; const path = (a, b, w, lv, o0) => {
      let pts = [a, b], j = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) * .17; const it = lv === 0 ? 7 : lv === 1 ? 5 : 4; for (let k = 0; k < it; k++) { const q = [pts[0]]; for (let i = 1; i < pts.length; i++) { const A = pts[i - 1], B = pts[i]; q.push([(A[0] + B[0]) / 2 + (Math.random() - .5) * j * 1.6, (A[1] + B[1]) / 2 + (Math.random() - .5) * j * .7, (A[2] + B[2]) / 2 + (Math.random() - .5) * j], B); } pts = q; j *= .54; }
      for (let i = 1; i < pts.length; i++) { const o = o0 + i / pts.length * (lv ? .3 : 1); if (segs.length < 1390) segs.push([...pts[i - 1], ...pts[i], w * (lv ? 1 - i / pts.length * .7 : 1), Math.min(o, 1)]); if (lv < 2 && Math.random() < (lv ? .05 : .085) && i > 4) { const p = pts[i], L = (p[1] - y1) * (.22 + Math.random() * .42), an = Math.random() * TAU; path(p, [p[0] + Math.cos(an) * L * .75, p[1] - L * (.55 + Math.random() * .5), p[2] + Math.sin(an) * L * .4], w * .42, lv + 1, o); } }
    }; path([x + (Math.random() - .5) * dist * .28, y0, z + (Math.random() - .5) * 200], [x, y1, z], 1, 0, 0);
    const d = new Float32Array(segs.length * 8); segs.forEach((s, i) => d.set(s, i * 8)); gl.bindBuffer(gl.ARRAY_BUFFER, geo.bolt.b); gl.bufferSubData(gl.ARRAY_BUFFER, 0, d); geo.bolt.n = segs.length;
  }
  function lightning(dt) {
    if (S.light > .2 && !paused) { nextStrike -= dt * S.light / 60; if (nextStrike <= 0) { strike(); nextStrike = .45 + Math.random() * 1.1; } }
    flash = 0; boltI = 0; let best = 0; for (const s of strikes) { s.t += dt; let f = 0; for (const [t, a] of s.pulses) if (s.t >= t) f = Math.max(f, a * Math.exp(-(s.t - t) * 13)); f *= s.amp; flash += f; if (f > best) { best = f; G.uFlashPos = s.pos; } } while (strikes.length && strikes[0].t > 1.6) strikes.shift();
    boltAge += dt; boltGrow = clamp(boltAge / .045); const cgs = strikes.filter(s => s.cg).pop(); if (cgs) boltI = clamp(cgs.pulses.reduce((m, [t, a]) => cgs.t >= t ? Math.max(m, a * Math.exp(-(cgs.t - t) * 9)) : m, 0) * 1.25, 0, 1.4); flash = Math.min(flash, 1.6) * (softFlash ? .22 : 1); if (softFlash) boltI *= .5;
  }

  /* ---------- Disasters: full cycle ---------- */
  const PATH = [[8, 330, -1150], [18, 250, -780], [26, 165, -400], [32, 84, -205], [38, 40, -140], [44, 4, -112], [49, -26, -72], [53, -58, -44], [58, -150, -28], [66, -420, -40]];
  function torPos(t) { const p = PATH; if (t <= p[0][0]) return [p[0][1], p[0][2]]; for (let i = 1; i < p.length; i++) if (t <= p[i][0]) { const u = (t - p[i - 1][0]) / (p[i][0] - p[i - 1][0]), g = k => p[clamp(k, 0, p.length - 1)], c = j => { const a = g(i - 2)[j], b = g(i - 1)[j], d = g(i)[j], e = g(i + 1)[j]; return .5 * (2 * b + (d - a) * u + (2 * a - 5 * b + 4 * d - e) * u * u + (3 * b - a - 3 * d + e) * u * u * u); }; return [c(1), c(2)]; } const l = p[p.length - 1]; return [l[1], l[2]]; }
  const PHASES = { tornado: [[0, 'warn'], [7, 'form'], [18, 'approach'], [31, 'hit'], [55, 'leave'], [66, 'calm'], [80, 'rebuild'], [92, 'rest']], hurricane: [[0, 'warn'], [8, 'hit'], [58, 'calm'], [72, 'rebuild'], [84, 'rest']] };
  function disaster(type, o = {}) {
    if (!ready) return;
    if (!type) { if (dis.type) { dis.type = null; over = null; World.rebuild(); Bus.emit('disaster', { type: null }); Bus.emit('ui-rebuild'); } return; }
    if (dis.type === type && !o.restart) { Object.assign(dis, o); return; } Object.assign(dis, { ef: 3, cat: 3, loop: true }, o, { type, t: 0, fired: {}, phase: '' }); World.rebuild(true); Bus.emit('disaster', { type });
  }
  function runDisaster(dt) {
    if (!dis.type) { tor.s = Math.max(0, tor.s - dt * .5); tor.touch = Math.min(tor.touch, tor.s); if (tor.s <= 0) tor.h = 600; over = null; return; }
    dis.t += dt; const t = dis.t, fire = (k, at, d) => { if (t >= at && !dis.fired[k]) { dis.fired[k] = 1; Bus.emit(k, d); } }; let ph = 'warn'; for (const [a, n] of PHASES[dis.type]) if (t >= a) ph = n; if (ph !== dis.phase) { dis.phase = ph; Bus.emit('phase', { type: dis.type, phase: ph, ef: dis.ef, cat: dis.cat }); }
    if (dis.type === 'tornado') {
      const e = dis.ef, [x, z] = torPos(t); tor.x = x; tor.z = z; tor.r = (9 + e * 4.2) * (1 - .55 * sstep(56, 66, t)); tor.vmax = 40 + e * 13; tor.h = t < 58 ? lerp(620, -60, sstep(7, 17, t)) : lerp(-60, 640, sstep(58, 68, t)); tor.touch = sstep(15, 19, t) * (1 - sstep(57, 62, t)); tor.s = sstep(5, 10, t) * (1 - sstep(62, 69, t));
      const bad = sstep(0, 7, t) * (1 - sstep(63, 72, t)), calm = sstep(64, 74, t);
      over = { cover: lerp(lerp(D.cover, .90, bad), .34, calm), type: lerp(D.type, .55, bad) * (1 - calm), dens: lerp(1, 1.5, bad), dark: Math.max(bad * .74, D.dark * (1 - calm)), base: lerp(1400, 1050, bad), rain: lerp(bad * (t < 30 ? .28 : .5), 0, calm), hail: t > 20 && t < 34 ? .6 * bad : 0, wind: lerp(6, 24, bad) * (1 - calm) + 3, light: bad * 26, fog: .05 * bad, snow: 0, wet: Math.max(D.wet, .3 + .5 * bad), rainbow: calm * (D.el > 0 ? 1 : 0), dust: 0, cirrus: .4, haze: 1.1, birds: calm > .8 ? 18 : 0 };
      const d = Math.hypot(tor.x - cam.p[0], tor.z - cam.p[2]); shake = Math.max(shake, tor.touch * sstep(260, 45, d) * (.5 + e * .13)); fire('ui-break', 47.5); fire('scatter', 62.2); fire('ui-rebuild', 80); if (t > 80) fire('rebuild', 80); if (t > 116) { if (dis.loop) { dis.t = 0; dis.fired = {}; } else disaster(null); }
    } else {
      const c = dis.cat, bad = sstep(0, 8, t) * (1 - sstep(56, 62, t)), eye = sstep(57, 64, t) * (1 - sstep(88, 94, t)); dis.gust = bad * (30 + c * 8.5) * (.80 + .32 * Math.max(0, Noise.n2(t * .55, 3)) + .14 * Math.sin(t * 2.1));
      over = { cover: lerp(lerp(D.cover, 1, bad), .36, eye), type: lerp(.8, 0, eye), dens: 1.4, dark: bad * .62, base: 900, top: lerp(3400, 5200, eye), rain: lerp(D.rain, 1, bad) * (1 - eye), wind: Math.max(3, dis.gust * .92), light: bad * 7, fog: bad * .13, snow: 0, wet: 1, surge: sstep(9, 38, t) * (1 - sstep(60, 72, t)) * (1.8 + c * .9), rainbow: 0, dust: 0, cirrus: .35, birds: eye > .8 ? 27 : 0 };
      shake = Math.max(shake, bad * (.12 + c * .05) * sstep(28, 70, dis.gust)); fire('ui-break', 34); fire('ui-rebuild', 72); if (t > 72) fire('rebuild', 72); if (t > 94) { if (dis.loop) { dis.t = 0; dis.fired = {}; } else disaster(null); }
    }
  }
  Bus.on('rebuild', () => World.rebuild()); Bus.on('scatter', () => World.scatter(G.uWindDir[0] * S.wind * .55, G.uWindDir[1] * S.wind * .55));
  function wind(x, y, z) {
    const wd = G.uWindDir; let V = dis.type === 'hurricane' ? (dis.gust || 0) * .76 * (.86 + .3 * Noise.n2(x * .03 + time * 1.4, z * .03)) : S.wind * .8, vx = wd[0] * V, vz = wd[1] * V, vy = dis.type === 'hurricane' ? V * .10 * (1 + Math.sin(time * 3 + x)) : 0;
    if (tor.s > .02 && tor.touch > .01) { const k = clamp(y / 560), cx = tor.x + k * k * 60, cz = tor.z - k * k * 50, dx = x - cx, dz = z - cz, r = Math.hypot(dx, dz) + .01, Rc = tor.r * (1 + y * .006), q = r < Rc ? .35 + .65 * r / Rc : Math.pow(Rc / r, .82), t = tor.vmax * tor.touch * q, i = -t * .52 * clamp(1.2 - y / 90, -.35, 1); vx += -dz / r * t + dx / r * i; vz += dx / r * t + dz / r * i; vy += tor.vmax * tor.touch * .82 * Math.exp(-Math.pow(r / (Rc * 1.7), 2)) * clamp(1.4 - y / 210, 0, 1); }
    return [vx, vy, vz];
  }

  /* ---------- Loop ---------- */
  function set(o, instant) { Object.assign(D, o); if (instant) Object.assign(S, D); }
  function update(dt) {
    runDisaster(dt); const k = 1 - Math.exp(-dt * (speedup > 1 ? 5 : 1.5));
    for (const n in D) { const t = over && over[n] !== undefined ? over[n] : D[n]; if (n === 'windDir') { let d = ((t - S[n] + 540) % 360) - 180; S[n] += d * k; } else if (n === 'ha' || n === 'mha') { let d = t - S[n]; if (Math.abs(d) > Math.PI) S[n] = t; else S[n] += d * Math.min(1, k * 3); } else if (n === 'phase') S[n] = t; else if (n === 'el' || n === 'mel') S[n] += (t - S[n]) * Math.min(1, k * 3); else S[n] += (t - S[n]) * k; }
    lightning(dt); const moved = World.step(dt, wind, S.surge, dis.type === 'hurricane' ? 1.1 : 5); if (moved) for (const n in inst) if (inst[n].list) { World.fill(inst[n].list, inst[n].data); gl.bindBuffer(gl.ARRAY_BUFFER, inst[n].ib); gl.bufferSubData(gl.ARRAY_BUFFER, 0, inst[n].data); }
    if (World.near.crash > .5) Bus.emit('crash', Math.min(World.near.crash, 8));
    blur = lerp(blur, blurT, 1 - Math.exp(-dt * 7)); shake *= Math.exp(-dt * 3); fade = Math.min(1, fade + dt * .8);
    const wa = (S.windDir + 180) * D2R, wd = [Math.sin(wa) * .85, -Math.cos(wa) * .45]; const wl = Math.hypot(...wd) || 1; G.uWindDir = [wd[0] / wl, wd[1] / wl]; const cs = (S.wind * 2.2 + 9) * dt * (speedup > 1 ? 26 : 1); cloudOff[0] -= G.uWindDir[0] * cs; cloudOff[1] -= G.uWindDir[1] * cs;
  }
  let aim = 0, drawn = 0;
  function camera(dt) {
    cmx = lerp(cmx, mx, 1 - Math.exp(-dt * 1.7)); cmy = lerp(cmy, my, 1 - Math.exp(-dt * 1.7)); const n = k => Noise.n2(time * 9 + k * 17, k * 5.3) * shake, asp = cv.width / cv.height, fov = asp < .8 ? 58 : asp < 1.2 ? 50 : 42;
    const nar = sstep(1.3, .7, asp), tw = tor.s * lerp(.22, .92, nar); aim = lerp(aim, lerp(nar * 7.5, clamp(Math.atan2(tor.x - cam.p[0], cam.p[2] - tor.z) / D2R, -24, 24), tw), 1 - Math.exp(-dt * 1.3)); const yaw = (aim + cmx * 2.6 + Math.sin(time * .05) * .7 + n(1) * 1.3) * D2R, pit = (5.2 - cmy * 1.0 + Math.sin(time * .07) * .25 + n(2) * 1.1) * D2R, roll = n(3) * .9 * D2R, p = [cam.p[0] + cmx * .5 + n(4) * .12, cam.p[1] - cmy * .15 + n(5) * .10, cam.p[2]];
    const f = [Math.sin(yaw) * Math.cos(pit), Math.sin(pit), -Math.cos(yaw) * Math.cos(pit)], V = M4.look(p, f, [Math.sin(roll), Math.cos(roll), 0]), Pm = M4.persp(fov * D2R, asp, .25, 16000); cam.VP = M4.mul(Pm, V); cam.yaw = yaw / D2R; cam.hw = Math.atan(Math.tan(fov / 2 * D2R) * asp) / D2R + 8; cam.IVP = M4.inv(cam.VP); cam.fwd = norm3([f[0], 0, f[2]]); cam.right = [V[0], V[4], V[8]]; G.uCam = p; G.uAsp = asp;
  }
  function objs(p, x, forest) {
    use(p, x); const lim = TIERS[tier].lod; for (const n in inst) { const o = inst[n], f = n[0] === 'f' && n[1] === '_'; if (f && !forest) continue; if (o.lod && lim < 1e9) { const g = o.lod.get(forest ? lim : 0); if (g.k) { gl.bindVertexArray(o.v); gl.drawElementsInstanced(gl.TRIANGLES, o.n, gl.UNSIGNED_INT, 0, g.k); } if (o.c > g.k) { gl.bindVertexArray(g.v); gl.drawElementsInstanced(gl.TRIANGLES, o.lod.n, gl.UNSIGNED_INT, 0, o.c - g.k); } continue; }
      gl.bindVertexArray(o.v); gl.drawElementsInstanced(gl.TRIANGLES, o.n, gl.UNSIGNED_INT, 0, f ? (o.c * TIERS[tier].forest | 0) : o.c); } }
  function loop(now) {
    requestAnimationFrame(loop); if (now - last < 10.5) return; /* 60 images a second are enough on 120 Hz screens */
    const raw = (now - last) / 1000; last = now; if (paused || document.hidden) return; const dt = clamp(raw, .001, .05);
    /* Behind the cards the scenery is fully blurred: 10 images a second look the same */
    if (blur > .97 && blurT > .97 && now - drawn < (dis.type ? 30 : 95)) { time += dt; update(dt); return; } drawn = now; time += dt; adapt(raw < .2 ? raw : .016); update(dt); render(dt);
  }
  function render(dt) {
    const q = TIERS[tier]; camera(dt); light();
    const season = seasonColors(); Object.assign(G, season, {
      uTime: time, uFrame: frame % 1024, uVP: cam.VP, uIVP: cam.IVP, uPVP: cam.PVP || cam.VP, uCloud: [S.base, S.top, S.type, S.dens], uCov: S.cover, uCloudOff: cloudOff, uFlash: flash, uWind: S.wind, uSnow: S.snowCover, uWet: S.wet, uDust: S.dust, uDustCol: [.84, .43, .17], uTemp: S.temp, uGust: 0, uTor: [tor.x, tor.z, tor.r, tor.s], uTorH: tor.h, uTouch: tor.touch, uDirt: S.snowCover > .4 ? [.5, .47, .45] : [.31, .25, .185], uCirrus: S.cirrus, uAurora: S.aurora * G.uNight, uLeafAmt: S.leaf, uSnowLine: S.snowLine, uWaterY: S.surge, uAutumn: S.autumn, uGrassH: 1, uIce: S.ice, uRainI: clamp(S.rain * 1.4), uSky: T.lut.t, uFlashPos: G.uFlashPos || [0, 1500, -2000]
    });
    gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.depthMask(true);
    const calm = frame > 4 && speedup <= 1; if (!calm || frame % 4 === 0) { bind(T.lut); use(P.sky); quad(); }
    /* Shadows */
    const c = [14, 6, -92], L = G.uLight, lv = M4.look([c[0] + L[0] * 260, c[1] + L[1] * 260, c[2] + L[2] * 260], [-L[0], -L[1], -L[2]], [0, 1, 0]);
    if (frame % q.shEvery === 0) { G.uShM = M4.mul(M4.ortho(135, 105, 20, 620), lv); bind(F.sh); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.clear(gl.DEPTH_BUFFER_BIT); if (G.uOver < .96 && !(G.uLightCol[0] + G.uLightCol[2] < .004)) { gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 3); objs(P.sh, { uVP: G.uShM }, false); gl.disable(gl.POLYGON_OFFSET_FILL); } gl.disable(gl.DEPTH_TEST); }
    /* Clouds */
    if (!calm || flash > .02 || frame % q.cle === 0) { const cw = F.c0, cr = F.c1; bind(cw); use(P.cl, { uHist: cr.t, uSteps: q.steps, uEye: 0, uBlend: frame < 3 ? 1 : flash > .02 ? .55 : speedup > 1 ? .3 : q.cle > 1 ? .16 : .085 }); quad(); F.c0 = cr; F.c1 = cw; G.uClTex = cw.t; cam.PVP = cam.VP; }
    /* Solid scenery */
    const ms = F.ms || F.a; bind(ms); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    objs(P.obj, null || {}, true); use(P.grass); gl.bindVertexArray(geo.grass.v); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 8, q.grass);
    { const t = terrainLod(), [a, n] = World.terrainRange(t.at, cam.yaw, cam.hw); use(P.ter); gl.bindVertexArray(t.v); gl.drawElements(gl.TRIANGLES, n, gl.UNSIGNED_INT, a * 4); }
    if (S.birds > .5 && S.el > -4) { use(P.bird, { uBirds: S.birds | 0 }); gl.bindVertexArray(emptyVAO); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, 27); }
    G.uZ = 1; use(P.bg); quad(); G.uZ = 0;
    const blit = (a, b, m) => { gl.bindFramebuffer(gl.READ_FRAMEBUFFER, a.f); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, b.f); gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, m, gl.NEAREST); };
    if (F.ms) { blit(F.ms, F.a, gl.COLOR_BUFFER_BIT); blit(F.ms, F.a, gl.DEPTH_BUFFER_BIT); } blit(F.a, F.b, gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); G.uDep = F.a.d; G.uCol = F.a.t; G.uRes = [W, H];
    /* Water */
    bind(F.b); use(P.wat); gl.bindVertexArray(geo.wat.v); gl.drawElements(gl.TRIANGLES, geo.wat.n, gl.UNSIGNED_INT, 0);
    gl.enable(gl.BLEND);
    if (S.rainbow > .01) { gl.disable(gl.DEPTH_TEST); gl.blendFunc(gl.ONE, gl.ONE); use(P.bow, { uBow: S.rainbow }); quad(); gl.enable(gl.DEPTH_TEST); }
    /* Tornado */
    if (tor.s > .003) { gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); bind(F.t); use(P.torn, { uTS: [44, 56, 80, 96][tier] }); quad(); bind(F.b); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.SRC_ALPHA); use(P.copy, { uT: F.t.t }); quad(); gl.enable(gl.DEPTH_TEST); }
    gl.depthMask(false);
    if (boltI > .01 && geo.bolt.n) { gl.blendFunc(gl.ONE, gl.ONE); use(P.bolt, { uGrow: boltGrow, uI: boltI }); gl.bindVertexArray(geo.bolt.v); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, geo.bolt.n); }
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    if (tor.touch > .02) { use(P.deb); gl.bindVertexArray(emptyVAO); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, 1500 + dis.ef * 700); }
    const part = (mode, n, box, sz, al) => { if (n < 1) return; use(P.part, { uMode: mode, uBox: box, uFwd: cam.fwd, uRight: cam.right, uSz: sz, uAlpha: al }); gl.bindVertexArray(emptyVAO); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n | 0); };
    part(0, q.rain * clamp(S.rain * 1.25), [44, 24, 36], 0, clamp(.45 + S.rain)); part(1, q.rain * .85 * clamp(S.snow * 1.2), [40, 20, 34], .021, .92); part(2, q.rain * .16 * S.hail, [32, 20, 28], 0, .95); part(3, 260 * S.petals, [60, 16, 46], .075, 1); part(4, 900 * clamp(S.dust * 1.4), [50, 14, 40], .5, .7); part(5, 150 * S.fire * G.uNight, [46, 7, 40], .055, 1);
    gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
    /* Rays and glow */
    const sp = M4.pt(cam.VP, [G.uCam[0] + G.uSun[0] * 9e3, G.uCam[1] + G.uSun[1] * 9e3, G.uCam[2] + G.uSun[2] * 9e3]), su = [sp[0] * .5 + .5, sp[1] * .5 + .5], sunUp = S.el > -2 ? 1 : 0; G.uSunP = su;
    if (sunUp) { bind(F.r0); use(P.mask, { uT: F.b.t }); quad(); bind(F.r1); use(P.rays, { uT: F.r0.t, uLen: .95 }); quad(); bind(F.r0); use(P.rays, { uT: F.r1.t, uLen: .16 }); quad(); }
    let src = F.b; for (let i = 0; i < F.dn.length; i++) { bind(F.dn[i]); use(P.down, { uT: src.t, uPx: [1 / src.w, 1 / src.h], uFirst: i ? 0 : 1 }); quad(); src = F.dn[i]; }
    for (let i = F.up.length - 1; i >= 0; i--) { bind(F.up[i]); use(P.up, { uT: src.t, uB: F.dn[i].t, uPx: [1 / src.w, 1 / src.h], uW: i > 2 ? .62 : .54 }); quad(); src = F.up[i]; }
    const day = sstep(-2, 5, S.el), warm = sstep(14, 0, S.el) * day; const cold = clamp((4 - S.temp) / 26), hot = clamp((S.temp - 24) / 18); const tint = [1 + warm * .05 + hot * .045 * day - cold * .035, 1 - S.dark * .0, 1 - hot * .05 * day + cold * .04]; if (tor.s > .1 && day > .3) { tint[0] *= .96; tint[1] *= 1 + .03 * tor.s; tint[2] *= .95; }
    bind(null); use(P.fin, { uT: F.b.t, uB: F.up[0].t, uB2: F.up[2].t, uRay: F.r0.t, uDrops: clamp(S.rain * 1.3 - .06) * (S.temp > 0 ? 1 : 0), uFrost: S.frost, uHeat: S.heat, uBlur: blur, uRayI: sunUp * (.30 + .5 * sstep(.1, .5, S.cover) + S.fog * .8 + warm * .35), uSunVis: sunUp * (1 - G.uOver) * (1 - S.dust * .72), uSat: S.sat * (1.05 - S.dark * .22 - G.uOver * .05), uGrain: .018 + G.uNight * .014, uDark: S.dark, uRainV: Math.max(clamp(S.rain * 1.2 - .1), clamp(S.snow * 1.3 - .35) * sstep(5, 15, S.wind) * 1.5, clamp(S.dust * 1.3 - .3) * .8) * (1 - blur), uBloom: .055 + S.fog * .15 + S.heat * .05 + G.uNight * .03, uRayCol: mul3(G.uSunDisc, 1.15), uTint: tint, uShake: [Noise.n2(time * 11, 2) * shake * .006, Noise.n2(time * 12, 9) * shake * .006], uFade: fade, uSmear: shake * .8, uSl: G.uWindDir[0] * Math.min(S.wind * .075, 4.4) }); quad(); frame++;
  }
  function seasonColors() {
    const a = S.autumn, d = S.dry, l = S.leaf; let A = [.055, .105, .024], B = [.135, .185, .048]; A = mix3(A, [.085, .095, .033], a * .7); B = mix3(B, [.21, .175, .066], a * .7); const w = 1 - l; A = mix3(A, [.095, .088, .045], w * .75); B = mix3(B, [.20, .165, .088], w * .75); A = mix3(A, [.17, .13, .055], d); B = mix3(B, [.36, .28, .125], d);
    return { uGrA: A, uGrB: B, uForest: mix3([.032, .062, .026], [.05, .052, .035], w * .6), uLeafTint: mix3([.135, .245, .055], [.62, .235, .042], a) };
  }
  function project(p) { const r = M4.pt(cam.VP, p); return [(r[0] * .5 + .5) * innerWidth, (.5 - r[1] * .5) * innerHeight, r[3]]; }
  return { init, set, S, D, disaster, strike, project, setTier, preTier(t, a) { tier = clamp(t, 0, 3); autoQ = a; }, tor, dis, TIERS, resize, tierNow: () => ({ tier, auto: autoQ, ms: ema, W, H }), get ready() { return ready; }, get flash() { return flash; }, get time() { return time; }, get shake() { return tor.s > 0 || dis.type ? shake : 0; }, set blur(v) { blurT = v; }, set soft(v) { softFlash = v; }, set speed(v) { speedup = v; }, set pause(v) { paused = v; if (!v) last = performance.now(); }, tick(n = 1, dt = .016) { for (let i = 0; i < n; i++) { time += dt; update(dt); } render(dt); gl.finish(); }, gl: () => gl, skip(t) { dis.t = t; }, reset() { frame = 0; } };
})();
