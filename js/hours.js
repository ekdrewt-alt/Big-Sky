/* Hour editor of the fiction studio: the same 24 hours and the same measures as the forecast chart.
   P.oh = { hour index: { code, temp, pr, wind, gust, hum, uv, cloud, pres } }, index 0 being the current hour. Values are stored in °C, km/h, mm. */
'use strict';
const Hours = (() => {
  const PAGES = 7, HMS = 36e5;
  const RAIN = { 51: .3, 53: .8, 55: 1.6, 56: .5, 57: 1.5, 61: 1.2, 63: 4, 65: 10, 66: 1.2, 67: 5, 71: .6, 73: 1.6, 75: 3.5, 77: .4, 80: 1.2, 81: 4, 82: 13, 85: 1, 86: 3, 95: 9, 96: 10, 99: 16, 100: 14, 101: 28, 103: 5 };
  const wet = c => c in RAIN, snowy = c => (c > 70 && c < 78) || c === 85 || c === 86 || c === 103;
  const windIn = v => Units.w === 'mph' ? v * 1.609 : Units.w === 'm/s' ? v * 3.6 : Units.w === 'kn' ? v * 1.852 : v, tempIn = v => Units.t === 'C' ? v : (v - 32) / 1.8, same = v => v, whole = v => Math.round(v ?? 0);
  /* name, unit, lowest, highest, step, stored to shown, shown to stored */
  const MET = {
    temp: [_t('Temp.', 'Temp.'), () => '°' + Units.t, -90, 99, 1, fT, tempIn], pr: [_t('Rain', 'Pluie'), () => 'mm', 0, 150, .1, v => +(v || 0).toFixed(1), same], wind: [_t('Wind', 'Vent'), () => Units.w, 0, 400, 1, fW, windIn], gust: [_t('Gusts', 'Rafales'), () => Units.w, 0, 500, 1, fW, windIn],
    hum: [_t('Humidity', 'Humidité'), () => '%', 0, 100, 1, whole, same], uv: ['UV', () => 'UV', 0, 14, 1, whole, same], cloud: [_t('Clouds', 'Nuages'), () => '%', 0, 100, 1, whole, same], pres: [_t('Pressure', 'Pression'), () => 'hPa', 850, 1085, 1, whole, same]
  };
  let met = 'temp', page = 0;

  /* ---------- From the edits to the forecast ---------- */
  /* A weather type brings everything that goes with it: rain, clouds, visibility, wind */
  function weather(h, c, P, keepT) {
    if (h.code === c) return; const old = h.code, sn = snowy(c); h.code = c; h.pr = RAIN[c] || 0; h.sn = sn ? h.pr * .9 : 0; h.pp = wet(c) ? 95 : c === 3 ? 15 : 3; h.cloud = [5, 25, 50, 97][c] ?? (c === 80 || c === 81 ? 70 : c === 102 ? 40 : c === 45 || c === 48 ? 60 : 97);
    h.vis = c === 45 || c === 48 || c === 102 || c === 103 ? 300 : h.pr > 8 ? 4000 : wet(c) ? 9000 : 25000; const st = c >= 95 && c < 102; h.cape = st ? 2600 : 200; h.li = st ? -6 : 3; if (wet(c)) h.hum = Math.max(h.hum, 85); if (sn && !keepT && h.temp > 0) { h.feels -= h.temp; h.temp = 0; }
    if (old >= 95 && c < 95) { h.wind = Math.min(h.wind, 14); h.gust = Math.min(h.gust, 24); } const [w, g] = c === 100 ? [60, 105 + P.ef * 62] : c === 101 ? [[0, 135, 165, 192, 228, 268][P.cat], [0, 169, 206, 240, 285, 335][P.cat]] : c === 102 ? [55, 85] : c === 103 ? [60, 95] : st ? [30, 75] : [0, 0]; h.wind = Math.max(h.wind, w); h.gust = Math.max(h.gust, g);
  }
  function edit(h, o, P) {
    if (o.code != null) weather(h, o.code, P, o.temp != null);
    if (o.temp != null) { h.feels += o.temp - h.temp; h.temp = o.temp; }
    if (o.pr != null) { const v = o.pr; if (o.code == null) { if (v <= .05) { if (wet(h.code)) weather(h, 3, P, true); } else if (!wet(h.code) || h.code < 76) weather(h, h.temp < .5 ? (v < 1 ? 71 : v < 2.5 ? 73 : 75) : v < .5 ? 51 : v < 2.5 ? 61 : v < 8 ? 63 : 65, P, true); } h.pr = v; h.sn = snowy(h.code) ? v * .9 : 0; }
    if (o.cloud != null) { h.cloud = o.cloud; if (o.code == null && h.code < 4) h.code = o.cloud < 12 ? 0 : o.cloud < 34 ? 1 : o.cloud < 80 ? 2 : 3; }
    if (o.wind != null) { h.wind = o.wind; if (o.gust == null) h.gust = Math.max(h.gust, o.wind * 1.4); } if (o.gust != null) { h.gust = o.gust; h.wind = Math.min(h.wind, o.gust); }
    for (const k of ['hum', 'uv', 'pres']) if (o[k] != null) h[k] = o[k]; h.dew = h.temp - (100 - h.hum) / 5;
  }
  const dayOf = (m, h) => Math.floor((h.t - m.days[0].t) / 864e5);
  /* An edited day fills its own 24 hours */
  function fromDays(m, P) {
    let warm = false; for (const [k, o] of Object.entries(P.od)) {
      const d = m.days[k]; if (!d) continue; const L = m.hours.filter((h, i) => i && dayOf(m, h) === +k); if (!L.length) continue; if (o.code != null) for (const h of L) weather(h, o.code, P, o.min != null || o.max != null);
      if (o.min == null && o.max == null) continue; warm = true; const T = L.map(h => h.temp), a = +k ? Math.min(...T) : d.min, b = +k ? Math.max(...T) : d.max, lo = o.min ?? Math.min(a, o.max - 1), hi = Math.max(o.max ?? b, lo); for (const h of L) { const t = lo + clamp((h.temp - a) / Math.max(b - a, .5)) * (hi - lo); h.feels += t - h.temp; h.temp = t; }
    }
    /* Around midnight, an automatic day bends to meet an edited one, never the other way round */
    if (!warm) return; const own = k => P.od[k] && (P.od[k].min != null || P.od[k].max != null), H = m.hours, set = (q, t) => { q.feels += t - q.temp; q.temp = t; };
    for (let j = 5; j < H.length - 4; j++) { if (U(H[j].t).getUTCHours()) continue; const k = dayOf(m, H[j]); if (own(k) && !own(k - 1)) for (let i = 1; i < 4; i++) set(H[j - i], lerp(H[j].temp, H[j - 4].temp, i / 4)); else if (!own(k) && own(k - 1)) for (let i = 0; i < 3; i++) set(H[j + i], lerp(H[j - 1].temp, H[j + 3].temp, (i + 1) / 4)); }
  }
  /* Before the storms of the radar, then once more after them: an hour typed by hand has the last word */
  function apply(m, P, after) {
    if (!after) fromDays(m, P); for (const [i, o] of Object.entries(P.oh)) if (m.hours[i] && (!after || m.hours[i].storm)) edit(m.hours[i], o, P); if (P.oh[0] && (!after || m.now.storm)) edit(m.now, P.oh[0], P); if (!after) return;
    if ([0, 1, 2].some(i => P.oh[i] && (P.oh[i].code != null || P.oh[i].pr != null))) m.m15.forEach((q, j) => { const i = Math.floor((m.now.t - m.hours[0].t) / HMS + j / 4); q.pr = (i ? m.hours[i] : m.now).pr / 4; });
    /* The day cards follow their hours */
    const D = new Set(Object.keys(P.oh).filter(i => m.hours[i]).map(i => dayOf(m, m.hours[i]))); for (const k of Object.keys(P.od)) D.add(+k);
    for (const k of D) {
      const d = m.days[k]; if (!d) continue; const L = m.hours.filter(h => dayOf(m, h) === k), top = f => Math.max(...L.map(f)), sum = f => L.reduce((a, h) => a + f(h), 0), T = L.map(h => h.temp), n = {}; for (const h of L) n[h.code] = (n[h.code] || 0) + 1 + (h.code >= 95 ? 9 : 0);
      d.max = k ? Math.max(...T) : Math.max(d.max, ...T); d.min = k ? Math.min(...T) : Math.min(d.min, ...T); d.pr = sum(h => h.pr); d.sn = sum(h => h.sn || 0); d.pp = top(h => h.pp); d.wind = top(h => h.wind); d.gust = top(h => h.gust); if (k || L.some((h, i) => P.oh[i]?.code != null)) d.code = +Object.entries(n).sort((a, b) => b[1] - a[1])[0][0];
    }
  }

  /* ---------- The tab ---------- */
  const at = t => `${DAYS[U(t).getUTCDay()].slice(0, 3)}${DOT} ${hh(t)}`, when = (m, i) => i ? hh(m.hours[i].t) : _t('Now', 'Direct');
  const opts = (v, none) => (none ? `<option value="" selected>${none}</option>` : '') + Object.entries(WX).map(([k, x]) => `<option value="${k}" ${+k === v && !none ? 'selected' : ''}>${x[0]}</option>`).join('');
  const num = (h, i) => { const [n, u, a, b, s, f] = MET[met]; return `<input type="number" inputmode="${met === 'temp' ? 'text' : 'decimal'}" step="${s}" data-h="${i}" data-f="val" value="${h ? f(h[met]) : ''}" ${h ? '' : `placeholder="${u()}"`} aria-label="${n}, ${h ? i : _t('all 24 hours', 'les 24 heures')}">`; };
  function body(m, P) {
    const i0 = page * 24, H = m.hours.slice(i0, i0 + 24); let s = `<div class="hpg"><button class="ib sm" data-hp="-1" ${page ? '' : 'disabled'} aria-label="${_t('Previous 24 hours', '24 heures précédentes')}">${ui('back', 18)}</button><p><b>24 h</b><span>${page ? at(H[0].t) : _t('Now', 'Maintenant')} ${_t('to', 'à')} ${at(H[23].t + HMS)}</span></p><button class="ib sm flip" data-hp="1" ${page < PAGES - 1 ? '' : 'disabled'} aria-label="${_t('Next 24 hours', '24 heures suivantes')}">${ui('back', 18)}</button></div>`;
    s += `<div class="hmt" role="group" aria-label="${_t('Value to edit', 'Valeur à modifier')}">${Object.entries(MET).map(([k, x]) => `<button data-hm="${k}" aria-pressed="${k === met}">${x[0]}</button>`).join('')}</div>`;
    s += `<div class="ed hrs"><div class="r h"><span>${_t('Time', 'Heure')}</span><span>${_t('Weather', 'Temps')}</span><span>${MET[met][1]()}</span></div><div class="r all"><b>${_t('All 24 h', 'Les 24 h')}</b><select data-h="all" data-f="code" aria-label="${_t('Weather for all 24 hours', 'Temps des 24 heures')}">${opts(null, _t('Same weather…', 'Même temps…'))}</select>${num(null, 'all')}</div>`;
    s += H.map((h, j) => { const i = i0 + j, q = i ? h : m.now, w = when(m, i); return `<div class="r${P.oh[i] ? ' on' : ''}" data-r="${i}">${i <= 48 ? `<button class="tm" data-hs="${i}" title="${_t('See this hour', 'Voir cette heure')}">${w}</button>` : `<span class="tm">${w}</span>`}<select data-h="${i}" data-f="code" aria-label="${_t('Weather at', 'Temps à')} ${w}">${opts(q.code)}</select>${num(q, i).replace(/aria-label="[^"]*"/, `aria-label="${MET[met][0]}, ${w}"`)}</div>`; }).join('');
    return s + `</div><p class="note">${page < 2 ? _t('Tap a time to see its sky. Empty a box to go back to automatic.', 'Touchez une heure pour voir son ciel. Videz une case pour revenir à l’automatique.') : _t('Empty a box to go back to automatic.', 'Videz une case pour revenir à l’automatique.')}</p><div class="hrz"><button class="pill" data-hz="page">${_t('Reset these 24 h', 'Remettre ces 24 h')}</button><button class="pill" data-hz="all">${_t('Reset all hours', 'Remettre toutes les heures')}</button></div>`;
  }
  /* Rows follow the forecast without disturbing the box being typed in */
  function sync(m, P) { for (const r of $$('#studio .hrs [data-r]')) { const i = +r.dataset.r, h = i ? m.hours[i] : m.now, [s, n] = [$('select', r), $('input', r)]; r.classList.toggle('on', !!P.oh[i]); if (s !== document.activeElement || +s.value !== h.code) s.value = h.code; if (n !== document.activeElement) n.value = MET[met][5](h[met]); } }
  function put(P, i, k, v) {
    const o = { ...P.oh[i] }; if (v == null) delete o[k]; else { o[k] = v; if (k === 'code') { delete o.pr; delete o.cloud; } if (k === 'pr' && o.code != null && wet(o.code) !== v > .05) delete o.code; if (k === 'cloud' && o.code < 4) delete o.code; if (k === 'wind' && o.gust < v) delete o.gust; if (k === 'gust' && o.wind > v) delete o.wind; } if (Object.keys(o).length) P.oh[i] = o; else delete P.oh[i];
  }
  /* Returns true when the forecast has to be rebuilt */
  function input(P, i) {
    const d = i.dataset, code = d.f === 'code', M = MET[met]; if (code && i.value === '') return false; const v = i.value === '' ? null : code ? +i.value : clamp(M[6](+i.value), M[2], M[3]), all = d.h === 'all', k = code ? 'code' : met; if (all) for (let j = 0; j < 24; j++) put(P, page * 24 + j, k, v); else put(P, +d.h, k, v); return true;
  }
  const reset = (P, w) => { if (w === 'all') P.oh = {}; else for (let j = 0; j < 24; j++) delete P.oh[page * 24 + j]; };
  /* A general setting takes over from the edit of the current hour */
  const live = (P, k) => { const o = P.oh[0]; if (!o) return; if (['cloud', 'pr', 'light', 'hail', 'snow', 'fog', 'dust', 'rainbow'].includes(k)) for (const x of ['code', 'pr', 'cloud']) delete o[x]; else delete o[k]; if (!Object.keys(o).length) delete P.oh[0]; };
  return { apply, body, sync, input, reset, live, tempIn, turn: d => page = clamp(page + d, 0, PAGES - 1), pick: k => met = k, sky: o => !!o && ['code', 'pr', 'cloud'].some(k => o[k] != null) };
})();
