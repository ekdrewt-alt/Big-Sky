/* Language layer. French devices see "Grand Ciel" in French; every other language sees "Big Sky" in English.
   In the code, _t('English', 'French') picks the text once, when it is evaluated. */
'use strict';
const LANG = (() => { let c = null; try { c = JSON.parse(localStorage.getItem('gc.lang')); } catch { } if (c === 'en' || c === 'fr') return c; return /^fr\b/i.test(navigator.language || 'en') ? 'fr' : 'en'; })();
const FR = LANG === 'fr', _t = (en, fr) => FR ? fr : en, BRAND = _t('Big Sky', 'Grand Ciel');
/* Region habits: 12-hour clock, °F, mph */
const LOC = FR ? 'fr-FR' : /^en\b/i.test(navigator.language || '') ? navigator.language : 'en-GB', REG = (/[-_]([A-Z]{2})\b/i.exec(navigator.language || '') || [])[1]?.toUpperCase() || '';
const H12 = !FR && (() => { try { return !!new Intl.DateTimeFormat(LOC, { hour: 'numeric' }).resolvedOptions().hour12; } catch { return false; } })();
const tm = (h, m) => { const M = String(m).padStart(2, '0'); return H12 ? `${h % 12 || 12}:${M} ${h < 12 ? 'AM' : 'PM'}` : String(h).padStart(2, '0') + ':' + M; };
const th = h => FR ? String(h).padStart(2, '0') + ' h' : H12 ? `${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}` : String(h).padStart(2, '0') + ':00';
/* Small typographic differences: "50 %" and "50%", "Vent : 20" and "Wind: 20", "lun." and "Mon", Ouest and West */
const PC = _t('%', ' %'), COL = _t(': ', ' : '), DOT = _t('', '.'), OW = _t('W', 'O');
/* Lower case inside a sentence, except for English day names */
const low = s => !FR && /^(Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day/.test(s) ? s : s.toLowerCase();
/* The page itself is written in English; data-fr holds the French text, data-fra the French labels */
const page = () => {
  document.documentElement.lang = LANG; if (!FR) return; document.title = 'Grand Ciel météo';
  for (const e of document.querySelectorAll('[data-fr]')) { e.textContent = e.dataset.fr; e.removeAttribute('data-fr'); }
  for (const e of document.querySelectorAll('[data-fra]')) { for (const a of ['title', 'placeholder', 'aria-label', 'content']) if (e.hasAttribute(a)) e.setAttribute(a, e.dataset.fra); e.removeAttribute('data-fra'); }
};
/* City names on the map: the list is in French, only the ones that differ are here */
const CITY_EN = Object.fromEntries('Dunkerque=Dunkirk|Bruxelles=Brussels|Anvers=Antwerp|Gand=Ghent|Ostende=Ostend|Courtrai=Kortrijk|Louvain=Leuven|La Haye=The Hague|Groningue=Groningen|Hambourg=Hamburg|Francfort=Frankfurt|Brême=Bremen|Hanovre=Hanover|Dresde=Dresden|Nuremberg=Nuremberg|Aix-la-Chapelle=Aachen|Cassel=Kassel|Sarrebruck=Saarbrücken|Trèves=Trier|Fribourg-en-Brisgau=Freiburg|Augsbourg=Augsburg|Ratisbonne=Regensburg|Magdebourg=Magdeburg|Genève=Geneva|Berne=Bern|Bâle=Basel|Gênes=Genoa|Bologne=Bologna|Venise=Venice|Vérone=Verona|Trente=Trento|Pise=Pisa|Pérouse=Perugia|Ancône=Ancona|Reggio de Calabre=Reggio Calabria|Palerme=Palermo|Catane=Catania|Barcelone=Barcelona|Séville=Seville|Saragosse=Zaragoza|Saint-Sébastien=San Sebastián|Pampelune=Pamplona|Gérone=Girona|Tarragone=Tarragona|Murcie=Murcia|Grenade=Granada|Cordoue=Córdoba|Cadix=Cádiz|Tolède=Toledo|Salamanque=Salamanca|La Corogne=A Coruña|Lisbonne=Lisbon|Londres=London|Édimbourg=Edinburgh|Douvres=Dover|Copenhague=Copenhagen|Göteborg=Gothenburg|Varsovie=Warsaw|Cracovie=Kraków|Vienne=Vienna|Salzbourg=Salzburg|Bucarest=Bucharest|Athènes=Athens|Thessalonique=Thessaloniki|Héraklion=Heraklion|Kiev=Kyiv|Moscou=Moscow|Saint-Pétersbourg=Saint Petersburg|Sotchi=Sochi|Iekaterinbourg=Yekaterinburg|Novossibirsk=Novosibirsk|Tanger=Tangier|Fès=Fez|Alger=Algiers|Le Caire=Cairo|Alexandrie=Alexandria|Assouan=Aswan|Addis-Abeba=Addis Ababa|Le Cap=Cape Town|Port-Louis=Port Louis|Beyrouth=Beirut|Dubaï=Dubai|Riyad=Riyadh|Djeddah=Jeddah|Bagdad=Baghdad|Téhéran=Tehran|Bombay=Mumbai|Calcutta=Kolkata|Dacca=Dhaka|Hanoï=Hanoi|Hô-Chi-Minh-Ville=Ho Chi Minh City|Singapour=Singapore|Manille=Manila|Pékin=Beijing|Canton=Guangzhou|Séoul=Seoul|Adélaïde=Adelaide|Philadelphie=Philadelphia|Détroit=Detroit|La Nouvelle-Orléans=New Orleans|Québec=Quebec City|Montréal=Montreal|Mexico=Mexico City|La Havane=Havana|Saint-Domingue=Santo Domingo|Panama=Panama City|Bogota=Bogotá|Guatemala=Guatemala City|Brasilia=Brasília|Asuncion=Asunción'.split('|').map(x => x.split('=')));
const cityName = (n, cc) => FR ? n : cc === 'FR' ? (n === 'Dunkerque' ? 'Dunkirk' : n) : n === 'Valence' ? 'Valencia' : CITY_EN[n] || n;
