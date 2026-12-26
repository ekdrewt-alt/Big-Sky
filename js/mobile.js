/* Bridge to the Android app. In a browser, "Natif" does not exist and nothing changes. */
'use strict';
if (window.Natif) {
  const R = document.documentElement; R.classList.add('apk');
  window.marges = (t, b) => { R.style.setProperty('--st', t + 'px'); R.style.setProperty('--sb', b + 'px'); };
  marges(...Natif.marges().split(',').map(Number));
  /* Reading the forecast aloud uses the phone's own voice */
  Object.defineProperty(window, 'SpeechSynthesisUtterance', { configurable: true, writable: true, value: class { constructor(t) { this.text = t; } } });
  Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { get speaking() { return Natif.parle(); }, speak: u => Natif.dire(u.text, u.lang || LOC), cancel: () => Natif.taire(), getVoices: () => [] } });
  /* Back button: closes whatever is open, otherwise lets the app go to the background */
  window.retour = () => {
    const B = document.body.classList;
    if (Radar.full) { const m = $('#rmenu'), s = $('.rside'); if (m && !m.hidden) m.hidden = true; else if (innerWidth <= 900 && s?.classList.contains('up')) s.classList.remove('up'); else Radar.close(); return true; }
    if (B.contains('cine')) { $('#bUn').click(); return true; } if (!$('#settings').hidden) { $('#settings').hidden = true; return true; }
    if (App.mode === 'fict' && innerWidth <= 1100 && !B.contains('fold')) { App.fold(true); return true; } return false;
  };
}
/* Back after a while: refresh the weather right away */
document.addEventListener('visibilitychange', () => { if (!document.hidden && App.mode === 'reel' && App.real && Date.now() - App.real.at > 6e5) App.load(App.want, true); });
