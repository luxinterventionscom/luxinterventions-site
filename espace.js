// Espace locataire : page personnelle, en lecture seule (+ signaler un problème).
// Le lien contient l'identifiant et la clé (#id.clé) ; la clé ne quitte jamais le téléphone.
import { emojiInit } from '/ares/emoji.js';
import '/ares/reqmark.js';
import { binPlan } from '/ares/binplan.js';
import { openJson, sealJson, openBytes, sealForOwner, codeHash, unwrapWithCode, b64u, unb64u } from '/ares/espace-crypto.js';
import { chatResolve, chatOpen, editable, tick, newMsgId } from '/ares/chatops.js';
import { trInit, trButton } from '/ares/chattr.js';

import { pushStatus, pushEnable, pushRefresh, setBadge } from '/ares/push-client.js';
import { infoBox } from '/ares/nbien.js';
import { pullRefreshInit } from '/ares/pull-refresh.js';
import { themeInit, themeBtn, themeAccent } from '/ares/theme.js';
// adresse nouvelle /centrallocataires.html (ou l'ancienne /espace.html des apps déjà installées) : chacune son service worker
const SWSCOPE = location.pathname.startsWith('/centrallocataires') ? '/centrallocataires' : '/espace';
themeInit();
const API = document.querySelector('meta[name="esp-api"]').content.replace(/\/$/, '');
// Accès : lien direct (#id.clé) ou code personnel saisi une fois ; mémorisé sur ce téléphone
const ACC = 'espAccess';
let [id, key] = (location.hash.slice(1).match(/^([0-9a-f]{32})\.([A-Za-z0-9_-]{40,})$/) || []).slice(1);
if (id) { try { localStorage.setItem(ACC, id + '.' + key); } catch {} history.replaceState(null, '', location.pathname); }
else { try { [id, key] = ((localStorage.getItem(ACC) || '').match(/^([0-9a-f]{32})\.([A-Za-z0-9_-]{40,})$/) || []).slice(1); } catch {} }
let installEvt = null;
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; if (!/INPUT|TEXTAREA|SELECT/.test((document.activeElement || {}).tagName || "")) render(); });
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('/espace-sw.js', { scope: SWSCOPE }).catch(() => {});

// Nouvelle version publiée : l'app installée reste ouverte en mémoire (iPhone) — au retour dans l'app on compare
// le service worker ; s'il a changé et que personne n'écrit, on recharge (sinon au prochain retour)
let swSeen = '';
const swCheck = async () => {
  try {
    const v = (await (await fetch('/espace-sw.js', { cache: 'no-store' })).text()).match(/CACHE = '([^']+)'/)?.[1] || '';
    if (!swSeen) { swSeen = v; return; }
    if (v && v !== swSeen && !(document.activeElement && document.activeElement.matches('input, textarea, select'))) location.reload();
  } catch { /* hors ligne */ }
};
swCheck();
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') swCheck(); });
const app = document.getElementById('app');

// Annexes comprises avec le logement, type de maison, fil avec le gestionnaire (personne seule)
// Messages privés 🔒, modifier / supprimer (15 min), accusés de lecture
const CX = {
  fr: { priv: 'Privé — seulement pour la centrale', tag: '🔒 privé', edited: 'modifié', menu: 'Options du message', edit: '✏️ Modifier', mkPriv: 'Rendre privé', mkPub: '👥 Rendre public', del: '🗑️ Supprimer', delQ: 'Supprimer ce message ?', editing: '✏️ Vous modifiez votre message', cancel: 'Annuler', late: 'Plus possible : 15 minutes sont passées.', ticks: '✓ envoyé · ✓✓ arrivé à la centrale · ✓✓ bleu : lu par la centrale' },
  it: { priv: 'Privato — solo per la centrale', tag: '🔒 privato', edited: 'modificato', menu: 'Opzioni del messaggio', edit: '✏️ Modifica', mkPriv: 'Rendi privato', mkPub: '👥 Rendi pubblico', del: '🗑️ Elimina', delQ: 'Eliminare questo messaggio?', editing: '✏️ Stai modificando il tuo messaggio', cancel: 'Annulla', late: 'Non più possibile: sono passati 15 minuti.', ticks: '✓ inviato · ✓✓ arrivato alla centrale · ✓✓ blu: letto dalla centrale' },
  de: { priv: 'Privat — nur für die Zentrale', tag: '🔒 privat', edited: 'bearbeitet', menu: 'Nachrichtenoptionen', edit: '✏️ Bearbeiten', mkPriv: 'Privat machen', mkPub: '👥 Öffentlich machen', del: '🗑️ Löschen', delQ: 'Diese Nachricht löschen?', editing: '✏️ Sie bearbeiten Ihre Nachricht', cancel: 'Abbrechen', late: 'Nicht mehr möglich: 15 Minuten sind vorbei.', ticks: '✓ gesendet · ✓✓ bei der Zentrale angekommen · ✓✓ blau: von der Zentrale gelesen' },
  pt: { priv: 'Privado — só para a central', tag: '🔒 privado', edited: 'editado', menu: 'Opções da mensagem', edit: '✏️ Editar', mkPriv: 'Tornar privado', mkPub: '👥 Tornar público', del: '🗑️ Apagar', delQ: 'Apagar esta mensagem?', editing: '✏️ Está a editar a sua mensagem', cancel: 'Cancelar', late: 'Já não é possível: passaram 15 minutos.', ticks: '✓ enviada · ✓✓ chegou à central · ✓✓ azul: lida pela central' },
  en: { priv: 'Private — only for the office', tag: '🔒 private', edited: 'edited', menu: 'Message options', edit: '✏️ Edit', mkPriv: 'Make private', mkPub: '👥 Make public', del: '🗑️ Delete', delQ: 'Delete this message?', editing: '✏️ You are editing your message', cancel: 'Cancel', late: 'No longer possible: 15 minutes have passed.', ticks: '✓ sent · ✓✓ reached the office · ✓✓ blue: read by the office' },
  es: { priv: 'Privado — solo para la central', tag: '🔒 privado', edited: 'editado', menu: 'Opciones del mensaje', edit: '✏️ Editar', mkPriv: 'Hacer privado', mkPub: '👥 Hacer público', del: '🗑️ Eliminar', delQ: '¿Eliminar este mensaje?', editing: '✏️ Estás editando tu mensaje', cancel: 'Cancelar', late: 'Ya no es posible: han pasado 15 minutos.', ticks: '✓ enviado · ✓✓ llegó a la central · ✓✓ azul: leído por la central' },
};
const cx = () => CX[lang] || CX.fr;
// ✋ main rouge « stop » : message seulement pour la centrale
const HAND = (sz = 16) => `<svg class="hand" viewBox="0 0 24 24" width="${sz}" height="${sz}" aria-hidden="true"><g fill="#dc2626"><rect x="6.2" y="10.5" width="12.8" height="11.5" rx="5.2"/><rect x="6.2" y="5" width="2.9" height="10" rx="1.45"/><rect x="9.5" y="2.4" width="2.9" height="11" rx="1.45"/><rect x="12.8" y="2.9" width="2.9" height="11" rx="1.45"/><rect x="16.1" y="5.4" width="2.9" height="10" rx="1.45"/><rect x="2.6" y="10.6" width="2.9" height="8" rx="1.45" transform="rotate(-38 4 14.6)"/></g></svg>`;
const AX = {
  fr: { wx: { pl: 'lecteur officiel', t: 'Météo', r: 'Radio', now: 'Maintenant', change: 'Changer de radio', ph: 'Collez le lien de votre radio (site ou flux audio)', save: 'Enregistrer', back: 'Revenir à', on: 'en écoute', site: 'Ouvrir le site de la radio', none: 'Météo indisponible pour le moment.', ext: 'Cette radio s’ouvre sur son site.' }, newMsg: (n) => n > 1 ? n + ' nouveaux messages' : '1 nouveau message', surf: 'Surface', inc: 'Compris', house: 'Maison', cave: '🍷 Cave', mans: { hab: '🏠 Mansarde habitable', non: '🏠 Grenier (rangement)' }, garage: { semi: '🚗 Garage au sous-sol', ext: '🚗 Garage extérieur', box: '🚗 Box' }, parking: '🅿️ Place de parking', jardin: '🌿 Jardin', balcon: '🌇 Balcon / terrasse', maison: { isolee: 'individuelle', jumelee: 'jumelée', rangee: 'mitoyenne' }, solo: 'Messages avec votre gestionnaire', soloHint: 'Écrivez ici à votre gestionnaire : il vous répond dans l’app.' },
  it: { wx: { pl: 'lettore ufficiale', t: 'Meteo', r: 'Radio', now: 'Adesso', change: 'Cambia radio', ph: 'Incolla il link della tua radio (sito o flusso audio)', save: 'Salva', back: 'Torna a', on: 'in ascolto', site: 'Apri il sito della radio', none: 'Meteo non disponibile al momento.', ext: 'Questa radio si apre sul suo sito.' }, newMsg: (n) => n > 1 ? n + ' messaggi nuovi' : '1 messaggio nuovo', surf: 'Superficie', inc: 'Compreso', house: 'Casa', cave: '🍷 Cantina', mans: { hab: '🏠 Mansarda abitabile', non: '🏠 Soffitta (deposito)' }, garage: { semi: '🚗 Garage nel seminterrato', ext: '🚗 Garage esterno', box: '🚗 Box' }, parking: '🅿️ Posto auto', jardin: '🌿 Giardino', balcon: '🌇 Balcone / terrazza', maison: { isolee: 'indipendente', jumelee: 'bifamiliare', rangee: 'a schiera' }, solo: 'Messaggi con il tuo gestore', soloHint: 'Scrivi qui al tuo gestore: ti risponde nell’app.' },
  de: { wx: { pl: 'offizieller Player', t: 'Wetter', r: 'Radio', now: 'Jetzt', change: 'Radio wechseln', ph: 'Link Ihres Radios einfügen (Website oder Audiostream)', save: 'Speichern', back: 'Zurück zu', on: 'läuft', site: 'Website des Radios öffnen', none: 'Wetter derzeit nicht verfügbar.', ext: 'Dieses Radio öffnet sich auf seiner Website.' }, newMsg: (n) => n > 1 ? n + ' neue Nachrichten' : '1 neue Nachricht', surf: 'Fläche', inc: 'Inklusive', house: 'Haus', cave: '🍷 Keller', mans: { hab: '🏠 Bewohnbares Dachzimmer', non: '🏠 Dachboden (Abstellraum)' }, garage: { semi: '🚗 Garage im Untergeschoss', ext: '🚗 Außengarage', box: '🚗 Box' }, parking: '🅿️ Stellplatz', jardin: '🌿 Garten', balcon: '🌇 Balkon / Terrasse', maison: { isolee: 'freistehend', jumelee: 'Doppelhaushälfte', rangee: 'Reihenhaus' }, solo: 'Nachrichten mit Ihrer Verwaltung', soloHint: 'Schreiben Sie hier Ihrer Verwaltung: Sie antwortet in der App.' },
  pt: { wx: { pl: 'leitor oficial', t: 'Meteorologia', r: 'Rádio', now: 'Agora', change: 'Mudar de rádio', ph: 'Cole o link da sua rádio (site ou fluxo áudio)', save: 'Guardar', back: 'Voltar a', on: 'a tocar', site: 'Abrir o site da rádio', none: 'Meteorologia indisponível de momento.', ext: 'Esta rádio abre no seu site.' }, newMsg: (n) => n > 1 ? n + ' mensagens novas' : '1 mensagem nova', surf: 'Área', inc: 'Incluído', house: 'Casa', cave: '🍷 Arrecadação / cave', mans: { hab: '🏠 Águas-furtadas habitáveis', non: '🏠 Sótão (arrumação)' }, garage: { semi: '🚗 Garagem na cave', ext: '🚗 Garagem exterior', box: '🚗 Box' }, parking: '🅿️ Lugar de estacionamento', jardin: '🌿 Jardim', balcon: '🌇 Varanda / terraço', maison: { isolee: 'isolada', jumelee: 'geminada', rangee: 'em banda' }, solo: 'Mensagens com o seu gestor', soloHint: 'Escreva aqui ao seu gestor: ele responde na app.' },
  en: { wx: { pl: 'official player', t: 'Weather', r: 'Radio', now: 'Now', change: 'Change radio', ph: 'Paste your radio link (website or audio stream)', save: 'Save', back: 'Back to', on: 'playing', site: 'Open the radio website', none: 'Weather not available right now.', ext: 'This radio opens on its website.' }, newMsg: (n) => n > 1 ? n + ' new messages' : '1 new message', surf: 'Floor area', inc: 'Included', house: 'House', cave: '🍷 Cellar', mans: { hab: '🏠 Habitable attic room', non: '🏠 Loft (storage)' }, garage: { semi: '🚗 Basement garage', ext: '🚗 Outdoor garage', box: '🚗 Lock-up' }, parking: '🅿️ Parking space', jardin: '🌿 Garden', balcon: '🌇 Balcony / terrace', maison: { isolee: 'detached', jumelee: 'semi-detached', rangee: 'terraced' }, solo: 'Messages with your manager', soloHint: 'Write to your manager here: they reply in the app.' },
  es: { wx: { pl: 'reproductor oficial', t: 'Tiempo', r: 'Radio', now: 'Ahora', change: 'Cambiar de radio', ph: 'Pega el enlace de tu radio (web o flujo de audio)', save: 'Guardar', back: 'Volver a', on: 'sonando', site: 'Abrir la web de la radio', none: 'Tiempo no disponible por ahora.', ext: 'Esta radio se abre en su web.' }, newMsg: (n) => n > 1 ? n + ' mensajes nuevos' : '1 mensaje nuevo', surf: 'Superficie', inc: 'Incluido', house: 'Casa', cave: '🍷 Trastero', mans: { hab: '🏠 Buhardilla habitable', non: '🏠 Desván (almacén)' }, garage: { semi: '🚗 Garaje en el sótano', ext: '🚗 Garaje exterior', box: '🚗 Box' }, parking: '🅿️ Plaza de aparcamiento', jardin: '🌿 Jardín', balcon: '🌇 Balcón / terraza', maison: { isolee: 'independiente', jumelee: 'pareada', rangee: 'adosada' }, solo: 'Mensajes con tu administrador', soloHint: 'Escribe aquí a tu administrador: te responde en la app.' },
};
// ── Météo (7 jours, Open-Meteo : gratuit, sans clé, sans cookie) et radio ──
const WX_ICON = (c) => (c === 0 ? '☀️' : c <= 2 ? '🌤️' : c === 3 ? '☁️' : c <= 48 ? '🌫️' : c <= 57 ? '🌦️' : c <= 67 ? '🌧️' : c <= 77 ? '❄️' : c <= 82 ? '🌧️' : c <= 86 ? '🌨️' : '⛈️');
let wx = null, wxLoading = false;
const wxPlace = (d) => String(d.ville || '').replace(/^\s*(L-)?\d{4,5}\s*/i, '').trim() || 'Luxembourg';
// capitales des langues de l'app (le locataire choisit ; sinon la commune de son logement)
const WX_CITIES = { lu: ['🇱🇺', 'Luxembourg', 49.61, 6.13], fr: ['🇫🇷', 'Paris', 48.86, 2.35], de: ['🇩🇪', 'Berlin', 52.52, 13.41], gb: ['🇬🇧', 'London', 51.51, -0.13], it: ['🇮🇹', 'Roma', 41.9, 12.5], pt: ['🇵🇹', 'Lisboa', 38.72, -9.14], es: ['🇪🇸', 'Madrid', 40.42, -3.7] };
const wxCity = () => { try { const c = localStorage.getItem('espWxCity'); return WX_CITIES[c] ? c : ''; } catch { return ''; } };
async function wxLoad(d) {
  if (wxLoading) return;
  const city = WX_CITIES[wxCity()];
  const place = city ? city[1] : wxPlace(d), k = 'espWx:' + (city ? 'c:' : '') + place;
  try { const c = JSON.parse(localStorage.getItem(k) || 'null'); if (c && Date.now() - c.at < 3600e3) { wx = c; return wxPaint(); } } catch { /* stockage indisponible */ }
  wxLoading = true;
  try {
    const g = city ? { results: [{ name: city[1], latitude: city[2], longitude: city[3] }] } : await (await fetch('https://geocoding-api.open-meteo.com/v1/search?count=1&language=fr&name=' + encodeURIComponent(place))).json();
    const p = (g.results || [])[0] || { latitude: 49.61, longitude: 6.13, name: 'Luxembourg' };
    const f = await (await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${p.latitude}&longitude=${p.longitude}&current=temperature_2m,weather_code&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&forecast_days=7&timezone=auto`)).json();
    wx = { at: Date.now(), name: p.name, now: f.current, days: f.daily };
    try { localStorage.setItem(k, JSON.stringify(wx)); } catch { /* stockage plein */ }
  } catch { wx = { err: 1 }; }
  wxLoading = false;
  wxPaint();
}
function wxHtml() {
  const w = (AX[lang] || AX.fr).wx;
  if (!wx) return '<p class="meta" style="margin:0">…</p>';
  if (wx.err || !wx.days) return `<p class="meta" style="margin:0">${esc(w.none)}</p>`;
  const dd = wx.days;
  const cur = wxCity(), home = data ? wxPlace(data) : 'Luxembourg';
  const sel = `<select class="wx-city" data-wx-city="1" aria-label="${esc(w.t)}"><option value="">🏠 ${esc(home)}</option>${Object.entries(WX_CITIES).filter(([k, c]) => !(k === 'lu' && /^luxembourg$/i.test(home)) || cur === k).map(([k, c]) => `<option value="${k}"${cur === k ? ' selected' : ''}>${c[0]} ${esc(c[1])}</option>`).join('')}</select>`;
  return `<div class="wx-now"><span class="wx-big" title="${esc(w.now)}">${WX_ICON(wx.now.weather_code)} ${Math.round(wx.now.temperature_2m)}°</span>${sel}</div>
    <div class="wx-days">${dd.time.map((t, i) => `<div class="wx-d${i === 0 ? ' today' : ''}"><small>${esc(new Date(t + 'T12:00:00').toLocaleDateString(T().loc, { weekday: 'short' }).replace('.', '').slice(0, 3))}</small><span>${WX_ICON(dd.weather_code[i])}</span><b>${Math.round(dd.temperature_2m_max[i])}°</b><small>${Math.round(dd.temperature_2m_min[i])}°</small>${dd.precipitation_probability_max && dd.precipitation_probability_max[i] >= 40 ? `<small class="wx-rain">💧${dd.precipitation_probability_max[i]}%</small>` : ''}</div>`).join('')}</div>`;
}
function wxPaint() {
  const b = document.getElementById('wxBox'); if (b) b.innerHTML = wxHtml();
  const sm = document.getElementById('wxSum'); if (sm) sm.innerHTML = wxSumHtml();
}
// radio : celle du gestionnaire par défaut ; le locataire peut coller la sienne (gardée sur son téléphone)
const RADIO_DEF = { nom: 'Seven Radio', url: 'https://sevenradio.lu/?proradio-popup=1' };
const radioDef = () => (data && data.radio && data.radio.url ? data.radio : RADIO_DEF);
const radioMine = () => { try { return JSON.parse(localStorage.getItem('espRadio') || 'null'); } catch { return null; } };
const radioNow = () => radioMine() || radioDef();
const radioHost = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return u; } };
const isStream = (u) => /\.(mp3|aac|ogg|opus|m4a)(\?|$)|\/(stream|live|listen|radio)[^/]*$|;stream|icecast|shoutcast|radioking|infomaniak|zeno\.fm|streamtheworld|ice\d*\./i.test(u);
let radioEl = null;
function radioPlaying() { return radioEl && !radioEl.paused && radioEl.dataset.u === radioNow().url; }
function radioToggle() {
  const r = radioNow();
  // lien d'un site / lecteur web (ex. lecteur « popup » de la radio) : petite fenêtre du lecteur officiel
  if (!isStream(r.url)) { window.open(r.url, 'radio', /popup/i.test(r.url) ? 'popup,width=420,height=640' : ''); return; }
  if (!radioEl) { radioEl = document.createElement('audio'); radioEl.preload = 'none'; document.body.appendChild(radioEl); radioEl.addEventListener('play', radioPaint); radioEl.addEventListener('pause', radioPaint); radioEl.addEventListener('error', () => { radioPaint(); window.open(radioNow().url, '_blank', 'noopener'); }); }
  if (radioPlaying()) { radioEl.pause(); return; }
  if (radioEl.dataset.u !== r.url) { radioEl.src = r.url; radioEl.dataset.u = r.url; }
  radioEl.play().catch(() => {});
}
function radioHtml() {
  const w = (AX[lang] || AX.fr).wx, r = radioNow(), mine = radioMine(), def = radioDef(), on = radioPlaying();
  return `<div class="radio-row"><button class="radio-play${on ? ' on' : ''}" data-radio-play="1" aria-label="▶">${on ? '⏸' : '▶'}</button>
      <span class="grow"><b>📻 ${esc(r.nom || radioHost(r.url))}</b><br><span class="meta">${esc(radioHost(r.url))}${on ? ' · <span class="ok">● ' + esc(w.on) + '</span>' : isStream(r.url) ? '' : ' · ' + esc(/popup/i.test(r.url) ? w.pl : w.ext)}</span></span></div>
    <details class="more"><summary>${esc(w.change)}</summary>
      <div class="radio-form"><input id="radioUrl" type="url" inputmode="url" placeholder="${esc(w.ph)}" value="${esc(mine ? mine.url : '')}"><button class="btn sm" data-radio-save="1">${esc(w.save)}</button></div>
      ${mine ? `<button class="btn sm sec" style="margin-top:8px" data-radio-reset="1">📻 ${esc(w.back)} ${esc(def.nom || radioHost(def.url))}</button>` : ''}</details>`;
}
function radioPaint() {
  const b = document.getElementById('radioBox'); if (b) { const op = b.querySelector('details.more[open]'); b.innerHTML = radioHtml(); if (op) b.querySelector('details.more').open = true; }
  const sm = document.getElementById('wxSum'); if (sm) sm.innerHTML = wxSumHtml();
}
const wxSumHtml = () => `${wx && wx.now ? `${WX_ICON(wx.now.weather_code)} ${Math.round(wx.now.temperature_2m)}° · ` : ''}📻 ${esc(radioNow().nom || radioHost(radioNow().url))}${radioPlaying() ? ' ▶' : ''}`;
const axList = (d, a) => Object.entries(d.annex || {}).filter(([, v]) => v).map(([k, v]) => { const n = typeof a[k] === 'object' ? a[k][v] || '' : a[k] || ''; const m = (d.annexM2 || {})[k]; return n && m ? `${n} ${m} m²` : n; }).filter(Boolean);
const L = {
  fr: {
    ins: {"iosS": ["Dans la barre de Safari tout en bas de l’écran (pas dans cette page), touchez Partager {S}. Sur iPhone récent (iOS 26), touchez d’abord les trois points ⋯ en bas à droite, puis « Partager ». Pas de barre ? Faites défiler la page un peu vers le haut.", "Dans la liste qui s’ouvre, descendez et touchez « Sur l’écran d’accueil » ➕.", "Touchez « Ajouter » en haut à droite : l’icône Locataires apparaît sur votre écran."], "iosC": ["Touchez l’icône Partager {S} en haut à droite, dans la barre d’adresse.", "Touchez « Ajouter à l’écran d’accueil », puis « Ajouter »."], "and": ["Touchez le menu ⋮ en haut à droite de Chrome.", "Touchez « Installer l’application » ou « Ajouter à l’écran d’accueil », puis « Installer »."], "app": "Vous êtes dans le navigateur d’une autre app (Facebook, Instagram…). Ouvrez d’abord ce lien dans Safari ou Chrome : menu ⋯ → « Ouvrir dans le navigateur ».", "tip": "« Sur l’écran d’accueil » n’apparaît pas ? Tout en bas de la liste, touchez « Modifier les actions » et ajoutez-le. En navigation privée, ouvrez un onglet normal.", "copy": "Copier le lien"},
    g: {"sub": "puis ouvrez l’app en touchant l’icône Locataires", "i1": "Tout en bas de l’écran, dans la barre de Safari, touchez les trois points ⋯ (ou directement l’icône Partager).", "i2": "Touchez « Partager ».", "i3": "Faites défiler et touchez « Sur l’écran d’accueil ».", "i4": "Touchez « Ajouter » en haut à droite.", "done": "C’est fait ! Pour aller dans l’app, touchez l’icône Locataires sur votre écran.", "a1": "En haut à droite de Chrome, touchez les trois points ⋮.", "a2": "Touchez « Installer l’application » (ou « Ajouter à l’écran d’accueil »).", "a3": "Touchez « Installer ».", "safari": "Sur iPhone, ouvrez cette page avec Safari."},
    ui: {"share": "Partager", "a2hs": "Sur l’écran d’accueil", "add": "Ajouter", "cancel": "Annuler", "fav": "Ajouter aux favoris", "find": "Rechercher dans la page", "newTab": "Nouvel onglet", "hist": "Historique", "ainstall": "Installer l’application", "ainstallBtn": "Installer"},
    hr: {"gate": "Avant d’utiliser l’app, lisez le règlement de la maison et acceptez-le. C’est obligatoire, une seule fois (et à nouveau si le règlement change).", "changed": "Le règlement a changé : merci de le relire et de l’accepter à nouveau.", "R": ["Calme : pas de bruit entre 22 h et 7 h, ni le dimanche et les jours fériés ; musique et appels à volume modéré.", "Propreté : cuisine, salle de bain et parties communes propres après chaque utilisation ; vaisselle lavée et rangée le jour même.", "Évacuations : pas de cheveux, restes de nourriture, huile ou lingettes dans les éviers, douches et WC.", "Déchets : trier selon les consignes et sortir les poubelles le bon jour (voir « Collectes des déchets »).", "Tabac : il est interdit de fumer ou de vapoter à l’intérieur.", "Visiteurs : pas d’hébergement d’une autre personne ni de sous-location sans accord écrit du gestionnaire.", "Sécurité : fermer la porte d’entrée, ne jamais donner clés ou codes, ne rien laisser dans les couloirs, pas de chauffage d’appoint ni de bouteille de gaz.", "Énergie : fermer les fenêtres quand le chauffage est allumé, éteindre lumières et appareils inutiles.", "Problèmes : signaler tout de suite un dégât ou une panne, depuis l’app.", "Respect : pas d’insultes, de menaces ni de discriminations. Les messages de la maison sont lus par le gestionnaire, qui peut intervenir."], "rulesT": "Règlement de la maison", "rulesExtra": "Règles propres à votre immeuble", "rulesAccept": "✓ J’ai lu et j’accepte le règlement", "rulesOk": "Règlement accepté le", "board": "Messages de la maison", "boardHint": "Mini-chat entre les habitants de votre logement. Le gestionnaire lit aussi les messages pour éviter les conflits : restez courtois.", "boardPh": "Votre message…", "boardEmpty": "Aucun message pour le moment. Écrivez le premier !", "boardFirst": "Pour écrire, acceptez d’abord le règlement de la maison.", "mgr": "Gestionnaire", "refresh": "↻ Actualiser", "rgpd2": "Si les messages de la maison sont activés, ce que vous y écrivez est visible par les autres habitants de votre logement et par votre gestionnaire (prévention des conflits, intérêt légitime) ; ces messages sont chiffrés et effacés automatiquement après 90 jours. Votre acceptation du règlement est enregistrée avec sa date."},
    rc: { btn: '📄 Imprimer récap. loyers payés', title: 'Récapitulatif des loyers payés', cols: ['Mois', 'Loyer', 'Payé', 'Date du paiement'], total: 'Total', partial: 'paiement partiel', paidN: (n) => `${n} mois payé${n > 1 ? 's' : ''}`,
      text: (s, n, a, f, to) => `Je soussigné(e), ${s}, ${QUAL('fr')}, déclare avoir reçu de ${n} les sommes détaillées ci-dessus, soit un total de ${a}, au titre des loyers de ${f} à ${to}, et lui en donne quittance.` },
    more: (n) => `Voir les ${n} suivantes`,
    bn: { meObj: 'toi', insteadMe: (w, c) => `🙋 Tu l’as fait à la place de ${w} : ${c}`, forgotMsg: (n, c) => `⚠️ Tour oublié : ${n} (${c})`, insteadMsg: (n, w, c) => `🙋 ${n} l’a fait à la place de ${w} : ${c}`, instead: '🙋 Je l’ai fait à sa place', catch: 'rattrapage', board: '🏆 Classement de l’année', owe: (n) => `🔁 ${n} à rattraper`, you: 'C’est ton tour', tonight: 'Ce soir', morning: 'Ce matin', done: '✅ Fait', cant: '🔁 Je ne peux pas', take: '🙋 Je le fais', me: 'toi', turn: 'tour de', doneBy: 'fait par',
      doneMsg: (n, c) => `✅ ${n} a sorti : ${c}`, cantMsg: (n, c) => `🔁 ${n} ne peut pas sortir : ${c} — qui le fait ?`, takeMsg: (n, c) => `🙋 ${n} s’en occupe : ${c}`, ask: (n, c) => `${n} ne peut pas (${c}). Tu peux le faire ?` },
    ed: {"t": "État des lieux", "hint": "Les photos de votre logement à votre arrivée, pièce par pièce (touchez pour agrandir).", "none": "pas encore de photo", "rooms": {"sdb": "🛁 Salle de bain", "cuisine": "🍳 Cuisine", "chambre": "🛏️ Chambre", "cave": "📦 Cave", "buanderie": "🧺 Buanderie", "parking": "🚗 Parking"}, "out": "🚪 À mon départ : mes photos de sortie", "outHint": "Le jour de votre départ, prenez une photo de chaque pièce et envoyez-les : nous les comparons avec celles de votre arrivée.", "cam": "📷 Photo", "gal": "🖼️ Galerie", "send": "Envoyer mes photos de sortie", "sent": "✓ envoyée le", "ok": "Merci ! Vos photos de sortie sont envoyées.", "pick": "Prenez au moins une photo.", "map": "🗺️ Ouvrir dans Google Maps", "mapHint": "Itinéraire, taxi : montrez cette adresse au chauffeur."},
    ad: {"back": "📣 Publicité", "t": "Bons plans du quartier", "hint": "Nos partenaires près de chez vous. Touchez une annonce : la carte s’affiche en haut.", "see": "🗺️ Voir sur la carte", "route": "🧭 Itinéraire", "home": "🏠 Mon logement", "call": "📞 Appeler", "web": "🌐 Site web", "cats": {"journal": "📰 Journal / magazine", "musique": "🎵 Musique", "resto": "🍕 Pizzeria / restaurant", "bar": "🍺 Bar / pub", "horeca": "☕ Café / snack", "bricolage": "🔨 Bricolage / jardinage", "meubles": "🛋️ Meubles / décoration", "courses": "🛒 Supermarché", "proxi": "🏪 Commerce de proximité", "bureau": "🏢 Bureaux", "social": "📱 Réseaux sociaux", "services": "🧰 Services", "autre": "📌 Autre"}, "lbl": "Publicité", "mapT": "Carte", "mapShow": "👆 Toucher pour afficher la carte (Google Maps)"},
    nt: {"t": "🔔 Notifications", "hint": "Recevez un avis et le numéro sur l’icône quand il y a un message ou du nouveau.", "on": "🔔 Activer les notifications", "ok": "✓ Notifications activées sur ce téléphone", "install": "iPhone : installez d’abord l’app sur l’écran d’accueil, ouvrez-la depuis l’icône, puis activez ici les notifications.", "denied": "Les notifications sont bloquées : réactivez-les dans les réglages du téléphone (Notifications → cette app).", "err": "Impossible d’activer les notifications sur ce téléphone."},
    men: {"today": "Aujourd’hui, la femme de ménage passe", "at": "arrivée prévue à", "q": "Êtes-vous satisfait du ménage ?", "crit": "Critère", "opts": ["😞 Insuffisant", "😐 Suffisant", "🙂 Bien", "⭐ Excellent"], "thanks": "Merci pour votre avis !", "dl": "⬇️ Télécharger mon contrat", "tomorrow": "Demain, la femme de ménage passe", "noToday": "Aujourd’hui, la femme de ménage ne passe pas", "noTomorrow": "Demain, la femme de ménage ne passe pas", "noWhy": "Problème technique ou absence : le passage sera reprogrammé."},
    mt: {"offL": "Ne passe pas", "t": "Maintenance", "today": "Aujourd’hui", "tomorrow": "Demain", "off": "ne passe pas (problème technique ou absence)", "none": "Aucun passage prévu dans les 7 prochains jours.", "rate": "Le ménage d’aujourd’hui", "m": {"menage": "🧹 F. de ménage", "homme": "🧰 H. à tout faire", "menuisier": "🔨 Menuisier", "electricien": "⚡ Électricien", "plombier": "🔧 Plombier", "chauffagiste": "🔥 Chauffagiste", "macon": "🧱 Maçon", "peintre": "🖌️ Peintre", "serrurier": "🔑 Serrurier", "jardinier": "🌿 Jardinier", "autre": "🛠️ Ouvrier"}},
    dk: { t: '🔑 Ma clé digitale', on: 'Actif', until: 'valable jusqu’au', noEnd: 'sans date de fin', left: (n) => (n <= 0 ? 'dernier jour' : n === 1 ? 'encore 1 jour' : `encore ${n} jours`) },
    cr: {"t": "INFO DÉCHETS", "eve": "La veille au soir", "day": "Le jour même, tôt le matin", "after": "après {h} h", "before": "avant {h} h", "lieux": {"rue": "sur le trottoir", "soussol": "au sous-sol (local poubelles)", "garage": "au garage", "autre": "voir la remarque"}, "today": "Aujourd’hui", "tomorrow": "Demain"},
    loc: 'fr-LU', door: 'Code de ma porte', since: 'depuis le', app: 'App des locataires', welcome: 'Vos loyers, quittances, documents et collectes — et signaler un problème, depuis votre téléphone.', code: 'Votre code d’accès personnel', codePh: 'ex. K7PM2-QXA4H', enter: 'Entrer', noCode: 'Pas de code ? Demandez-le à votre gestionnaire.', badCode: 'Code inconnu. Vérifiez-le ou demandez un nouveau code.', install: "Installer l’icône sur mon téléphone", iosHow: 'iPhone : touchez Partager puis « Sur l’écran d’accueil ».', andHow: 'Android : menu ⋮ puis « Installer l’application ».', logout: 'Se déconnecter de ce téléphone', title: 'Mon espace locataire', hello: 'Bonjour', avis: 'Avis de l’immeuble', pay: 'Mes loyers', restNow: 'Impayé à ce jour', upcoming: 'à venir', allPaid: 'Tout est payé à ce jour ✓',
    docs: 'Mon dossier', dossierHint: 'Documents et preuves que nous avons enregistrés pour vous (touchez 👁 pour voir). Une erreur ou un document manquant ? Dites-le-nous.', errBtn: '⚠️ Signaler une erreur', recv: 'reçue le', proof: 'Preuve', modes: { especes: 'en main propre', virement: 'par virement', cheque: 'par chèque', garantie: 'garantie bancaire', autre: '' }, dt: { bail: 'Contrat de bail', identite: 'Pièce d’identité', cns: 'Carte CNS', caution: 'Preuve de la caution', loyer: 'Preuve de paiement du loyer', assurance: 'Assurance habitation', revenus: 'Revenus', titre: 'Titre de séjour', autre: 'Document' }, coll: 'Collectes des déchets', putOut: 'sortir', truck: 'passage du camion le', calAdd: '📅 Ajouter les collectes à mon calendrier', signal: 'Signaler un problème', what: 'Quel problème ?', whatPh: 'ex. Fuite sous l’évier de la cuisine depuis ce matin', type: 'Type', types: { rep: '🔧 Réparation / panne', menage: '🧹 Propreté / nettoyage', dossier: '📄 Erreur dans mon dossier / mes paiements', autre: '📌 Autre' },
    photos: 'Photos (3 maximum)', tel: 'Téléphone pour vous joindre (facultatif)', dispo: 'Quand êtes-vous disponible ? (facultatif)', send: 'Envoyer', sent: 'Merci, votre message a été envoyé. Vous verrez ici quand il sera pris en charge.', mine: 'Mes signalements',
    acc: '✅ Un technicien a accepté', st: { afaire: 'Reçu', planifie: 'Planifié', fait: 'Terminé' }, lights: ['Prochainement', 'Demain', 'Aujourd’hui — urgent'], legend: 'Légende',
    months: ['Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Juin', 'Juil', 'Aoû', 'Sep', 'Oct', 'Nov', 'Déc'], monthsFull: ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'],
    off: 'Cet espace n’est plus actif. Contactez votre gestionnaire.', bad: 'Lien incomplet. Ouvrez le lien exactement comme vous l’avez reçu.', personal: 'Ce lien est personnel : ne le partagez pas.', updated: 'Mis à jour le',
    rgpdT: 'Protection de vos données (RGPD)',
    rgpd: (s) => `Cet espace est géré par ${s.nom}${s.adresse ? ', ' + s.adresse + ' ' + s.ville : ''}, votre bailleur${ROLE() === 'sous' ? ' (locataire principal)' : ''}. Il affiche uniquement vos propres informations de location (loyers, contrat, documents partagés) pour vous permettre de les consulter ; base légale : l'exécution de votre contrat de location. Vos données sont chiffrées : la clé se trouve seulement dans votre lien personnel, ni l'hébergeur technique ni personne d'autre ne peut les lire. Les messages que vous envoyez ne sont lisibles que par votre gestionnaire et servent uniquement à traiter votre demande. L'espace est désactivé à la fin de votre location ; les données de location sont conservées la durée du bail plus 10 ans (obligations comptables). Vous pouvez demander l'accès, la rectification ou l'effacement de vos données${s.email ? ' à ' + s.email : ' à votre gestionnaire'}, et introduire une réclamation auprès de la CNPD (cnpd.public.lu). Aucun cookie publicitaire, aucun suivi.`,
    quitTitle: 'Quittance de loyer', quitPart: 'Reçu de paiement partiel', landlord: 'Locataire principal (bailleur)', tenant: 'Sous-locataire', period: (m, y) => `Période : ${m} ${y}`,
    quitText: (s, n, a, m, y) => `Je soussigné(e), ${s}, ${QUAL('fr')}, déclare avoir reçu de ${n} la somme de ${a} au titre du loyer de ${m} ${y}, et lui en donne quittance.`, print: 'Imprimer / enregistrer en PDF', close: 'Fermer',
  },
  it: {
    ins: {"iosS": ["Nella barra di Safari in fondo allo schermo (non in questa pagina) tocca Condividi {S}. Su iPhone recenti (iOS 26) tocca prima i tre puntini ⋯ in basso a destra, poi « Condividi ». Non vedi la barra? Scorri un po’ la pagina verso l’alto.", "Nell’elenco che si apre scorri in basso e tocca « Aggiungi alla schermata Home » ➕.", "Tocca « Aggiungi » in alto a destra: l’icona Locataires compare sul tuo schermo."], "iosC": ["Tocca l’icona Condividi {S} in alto a destra, nella barra dell’indirizzo.", "Tocca « Aggiungi alla schermata Home », poi « Aggiungi »."], "and": ["Tocca il menu ⋮ in alto a destra di Chrome.", "Tocca « Installa app » o « Aggiungi a schermata Home », poi « Installa »."], "app": "Sei nel browser di un’altra app (Facebook, Instagram…). Apri prima questo link in Safari o Chrome: menu ⋯ → « Apri nel browser ».", "tip": "Non trovi « Aggiungi alla schermata Home »? In fondo all’elenco tocca « Modifica azioni » e aggiungilo. In navigazione privata apri una scheda normale.", "copy": "Copia il link"},
    g: {"sub": "poi apri l’app toccando l’icona Locataires", "i1": "In fondo allo schermo, nella barra di Safari, tocca i tre puntini ⋯ (o direttamente l’icona Condividi).", "i2": "Tocca « Condividi ».", "i3": "Scorri e tocca « Aggiungi alla schermata Home ».", "i4": "Tocca « Aggiungi » in alto a destra.", "done": "Fatto! Per entrare nell’app tocca l’icona Locataires sul tuo schermo.", "a1": "In alto a destra di Chrome tocca i tre puntini ⋮.", "a2": "Tocca « Installa app » (o « Aggiungi a schermata Home »).", "a3": "Tocca « Installa ».", "safari": "Su iPhone apri questa pagina con Safari."},
    ui: {"share": "Condividi", "a2hs": "Aggiungi alla schermata Home", "add": "Aggiungi", "cancel": "Annulla", "fav": "Aggiungi ai preferiti", "find": "Trova nella pagina", "newTab": "Nuova scheda", "hist": "Cronologia", "ainstall": "Installa app", "ainstallBtn": "Installa"},
    hr: {"gate": "Prima di usare l’app, leggi il regolamento della casa e accettalo. È obbligatorio, una volta sola (e di nuovo se il regolamento cambia).", "changed": "Il regolamento è cambiato: rileggilo e accettalo di nuovo.", "R": ["Silenzio: niente rumori tra le 22 e le 7, né la domenica e i festivi; musica e telefonate a volume moderato.", "Pulizia: cucina, bagno e spazi comuni puliti dopo ogni uso; piatti lavati e riposti in giornata.", "Scarichi: niente capelli, avanzi di cibo, olio o salviette in lavandini, docce e WC.", "Rifiuti: fare la differenziata e portare fuori i bidoni il giorno giusto (vedi « Raccolta rifiuti »).", "Fumo: è vietato fumare o svapare all’interno.", "Ospiti: non si può ospitare un’altra persona né subaffittare senza accordo scritto del gestore.", "Sicurezza: chiudere il portone, non dare mai chiavi o codici, non lasciare nulla nei corridoi, niente stufette né bombole di gas.", "Energia: chiudere le finestre con il riscaldamento acceso, spegnere luci e apparecchi inutili.", "Problemi: segnalare subito ogni danno o guasto dall’app.", "Rispetto: niente insulti, minacce o discriminazioni. I messaggi della casa sono letti dal gestore, che può intervenire."], "rulesT": "Regolamento della casa", "rulesExtra": "Regole particolari del tuo stabile", "rulesAccept": "✓ Ho letto e accetto il regolamento", "rulesOk": "Regolamento accettato il", "board": "Bacheca della casa", "boardHint": "Mini-chat tra gli abitanti del tuo alloggio. Anche il gestore legge i messaggi per evitare litigi: resta cortese.", "boardPh": "Il tuo messaggio…", "boardEmpty": "Ancora nessun messaggio. Scrivi il primo!", "boardFirst": "Per scrivere, accetta prima il regolamento della casa.", "mgr": "Gestore", "refresh": "↻ Aggiorna", "rgpd2": "Se la bacheca della casa è attiva, ciò che vi scrivi è visibile agli altri abitanti del tuo alloggio e al gestore (prevenzione dei conflitti, interesse legittimo); i messaggi sono cifrati e cancellati automaticamente dopo 90 giorni. L’accettazione del regolamento viene registrata con la data."},
    rc: { btn: '📄 Stampa riepilogo affitti pagati', title: 'Riepilogo degli affitti pagati', cols: ['Mese', 'Affitto', 'Pagato', 'Data del pagamento'], total: 'Totale', partial: 'pagamento parziale', paidN: (n) => `${n} mes${n > 1 ? 'i' : 'e'} pagat${n > 1 ? 'i' : 'o'}`,
      text: (s, n, a, f, to) => `Il/la sottoscritto/a, ${s}, ${QUAL('it')}, dichiara di aver ricevuto da ${n} le somme dettagliate sopra, per un totale di ${a}, a titolo di affitto da ${f} a ${to}, e ne rilascia quietanza.` },
    more: (n) => `Vedi le altre ${n}`,
    bn: { meObj: 'te', insteadMe: (w, c) => `🙋 L’hai fatto tu al posto di ${w}: ${c}`, forgotMsg: (n, c) => `⚠️ Turno dimenticato: ${n} (${c})`, insteadMsg: (n, w, c) => `🙋 ${n} l’ha fatto al posto di ${w}: ${c}`, instead: '🙋 L’ho fatto io al suo posto', catch: 'recupero', board: '🏆 Classifica dell’anno', owe: (n) => `🔁 ${n} da recuperare`, you: 'Tocca a te', tonight: 'Stasera', morning: 'Stamattina', done: '✅ Fatto', cant: '🔁 Non posso', take: '🙋 Lo faccio io', me: 'tu', turn: 'turno di', doneBy: 'fatto da',
      doneMsg: (n, c) => `✅ ${n} ha messo fuori: ${c}`, cantMsg: (n, c) => `🔁 ${n} non può mettere fuori: ${c} — chi lo fa?`, takeMsg: (n, c) => `🙋 ${n} se ne occupa: ${c}`, ask: (n, c) => `${n} non può (${c}). Puoi farlo tu?` },
    ed: {"t": "Stato dei luoghi", "hint": "Le foto del tuo alloggio al tuo arrivo, stanza per stanza (tocca per ingrandire).", "none": "ancora nessuna foto", "rooms": {"sdb": "🛁 Bagno", "cuisine": "🍳 Cucina", "chambre": "🛏️ Camera", "cave": "📦 Cantina", "buanderie": "🧺 Lavanderia", "parking": "🚗 Parcheggio"}, "out": "🚪 Alla mia partenza: le mie foto di uscita", "outHint": "Il giorno della partenza, fai una foto di ogni stanza e inviale: le confrontiamo con quelle del tuo arrivo.", "cam": "📷 Foto", "gal": "🖼️ Galleria", "send": "Invia le mie foto di uscita", "sent": "✓ inviata il", "ok": "Grazie! Le tue foto di uscita sono state inviate.", "pick": "Fai almeno una foto.", "map": "🗺️ Apri in Google Maps", "mapHint": "Percorso, taxi: mostra questo indirizzo al tassista."},
    ad: {"back": "📣 Pubblicità", "t": "Offerte del quartiere", "hint": "I nostri partner vicino a te. Tocca un annuncio: la mappa appare in alto.", "see": "🗺️ Vedi sulla mappa", "route": "🧭 Itinerario", "home": "🏠 Il mio alloggio", "call": "📞 Chiama", "web": "🌐 Sito web", "cats": {"journal": "📰 Giornale / rivista", "musique": "🎵 Musica", "resto": "🍕 Pizzeria / ristorante", "bar": "🍺 Bar / pub", "horeca": "☕ Caffè / snack", "bricolage": "🔨 Fai da te / giardinaggio", "meubles": "🛋️ Mobili / arredamento", "courses": "🛒 Supermercato", "proxi": "🏪 Negozio di prossimità", "bureau": "🏢 Uffici", "social": "📱 Social media", "services": "🧰 Servizi", "autre": "📌 Altro"}, "lbl": "Pubblicità", "mapT": "Mappa", "mapShow": "👆 Tocca per vedere la mappa (Google Maps)"},
    nt: {"t": "🔔 Notifiche", "hint": "Ricevi un avviso e il numerino sull’icona quando c’è un messaggio o una novità.", "on": "🔔 Attiva le notifiche", "ok": "✓ Notifiche attive su questo telefono", "install": "iPhone: prima installa l’app sulla schermata Home, aprila dall’icona, poi attiva qui le notifiche.", "denied": "Le notifiche sono bloccate: riattivale nelle impostazioni del telefono (Notifiche → questa app).", "err": "Impossibile attivare le notifiche su questo telefono."},
    men: {"today": "Oggi passa la donna delle pulizie", "at": "arrivo previsto alle", "q": "Sei soddisfatto della pulizia?", "crit": "Criterio", "opts": ["😞 Scarso", "😐 Sufficiente", "🙂 Buono", "⭐ Eccellente"], "thanks": "Grazie per il tuo voto!", "dl": "⬇️ Scarica il mio contratto", "tomorrow": "Domani passa la donna delle pulizie", "noToday": "Oggi la donna delle pulizie non passa", "noTomorrow": "Domani la donna delle pulizie non passa", "noWhy": "Problema tecnico o assenza: il passaggio sarà riprogrammato."},
    mt: {"offL": "Non passa", "t": "Manutenzione", "today": "Oggi", "tomorrow": "Domani", "off": "non passa (problema tecnico o assenza)", "none": "Nessun passaggio previsto nei prossimi 7 giorni.", "rate": "Le pulizie di oggi", "m": {"menage": "🧹 Donna delle pulizie", "homme": "🧰 Tuttofare", "menuisier": "🔨 Falegname", "electricien": "⚡ Elettricista", "plombier": "🔧 Idraulico", "chauffagiste": "🔥 Tecnico caldaie", "macon": "🧱 Muratore", "peintre": "🖌️ Imbianchino", "serrurier": "🔑 Fabbro", "jardinier": "🌿 Giardiniere", "autre": "🛠️ Operaio"}},
    dk: { t: '🔑 La mia chiave digitale', on: 'Attiva', until: 'valida fino al', noEnd: 'senza data di fine', left: (n) => (n <= 0 ? 'ultimo giorno' : n === 1 ? 'ancora 1 giorno' : `ancora ${n} giorni`) },
    cr: {"t": "INFO RIFIUTI", "eve": "La sera prima", "day": "Il giorno stesso, di mattina presto", "after": "dopo le {h}", "before": "prima delle {h}", "lieux": {"rue": "sul marciapiede", "soussol": "in cantina (locale rifiuti)", "garage": "in garage", "autre": "vedi la nota"}, "today": "Oggi", "tomorrow": "Domani"},
    loc: 'it-IT', door: 'Codice della mia porta', since: 'dal', app: 'App degli inquilini', welcome: 'I tuoi affitti, ricevute, documenti e raccolte dei rifiuti — e segnalare un problema, dal telefono.', code: 'Il tuo codice d’accesso personale', codePh: 'es. K7PM2-QXA4H', enter: 'Entra', noCode: 'Non hai il codice? Chiedilo al tuo gestore.', badCode: 'Codice sconosciuto. Controllalo o chiedi un nuovo codice.', install: "Installa l’icona sul mio telefono", iosHow: 'iPhone: tocca Condividi e poi « Aggiungi alla schermata Home ».', andHow: 'Android: menu ⋮ e poi « Installa app ».', logout: 'Esci da questo telefono', title: 'Il mio spazio inquilino', hello: 'Ciao', avis: 'Avvisi del palazzo', pay: 'I miei affitti', restNow: 'Da pagare a oggi', upcoming: 'in scadenza', allPaid: 'Tutto pagato a oggi ✓',
    docs: 'La mia pratica', dossierHint: 'Documenti e prove che abbiamo registrato per te (tocca 👁 per vederli). Un errore o un documento mancante? Diccelo.', errBtn: '⚠️ Segnala un errore', recv: 'ricevuta il', proof: 'Prova', modes: { especes: 'a mano (contanti)', virement: 'con bonifico', cheque: 'con assegno', garantie: 'garanzia bancaria', autre: '' }, dt: { bail: 'Contratto di locazione', identite: 'Documento d’identità', cns: 'Tessera sanitaria (CNS)', caution: 'Prova della cauzione', loyer: 'Prova di pagamento dell’affitto', assurance: 'Assicurazione casa', revenus: 'Redditi', titre: 'Permesso di soggiorno', autre: 'Documento' }, coll: 'Raccolta rifiuti', putOut: 'mettere fuori', truck: 'passaggio del camion il', calAdd: '📅 Aggiungi le raccolte al mio calendario', signal: 'Segnala un problema', what: 'Quale problema?', whatPh: 'es. Perdita d’acqua sotto il lavello della cucina da stamattina', type: 'Tipo', types: { rep: '🔧 Riparazione / guasto', menage: '🧹 Pulizia', dossier: '📄 Errore nella mia pratica / nei pagamenti', autre: '📌 Altro' },
    photos: 'Foto (massimo 3)', tel: 'Telefono per contattarti (facoltativo)', dispo: 'Quando sei disponibile? (facoltativo)', send: 'Invia', sent: 'Grazie, il tuo messaggio è stato inviato. Qui vedrai quando verrà preso in carico.', mine: 'Le mie segnalazioni',
    acc: '✅ Un tecnico ha accettato', st: { afaire: 'Ricevuta', planifie: 'Pianificata', fait: 'Conclusa' }, lights: ['Prossimamente', 'Domani', 'Oggi — urgente'], legend: 'Legenda',
    months: ['Gen', 'Feb', 'Mar', 'Apr', 'Mag', 'Giu', 'Lug', 'Ago', 'Set', 'Ott', 'Nov', 'Dic'], monthsFull: ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'],
    off: 'Questo spazio non è più attivo. Contatta il tuo gestore.', bad: 'Link incompleto. Apri il link esattamente come l’hai ricevuto.', personal: 'Questo link è personale: non condividerlo.', updated: 'Aggiornato il',
    rgpdT: 'Protezione dei tuoi dati (GDPR)',
    rgpd: (s) => `Questo spazio è gestito da ${s.nom}${s.adresse ? ', ' + s.adresse + ' ' + s.ville : ''}, il tuo locatore${ROLE() === 'sous' ? ' (locatario principale)' : ''}. Mostra solo le tue informazioni di locazione (affitti, contratto, documenti condivisi) per permetterti di consultarle; base giuridica: l'esecuzione del tuo contratto di locazione. I tuoi dati sono cifrati: la chiave si trova solo nel tuo link personale, né l'hosting né nessun altro può leggerli. I messaggi che invii possono essere letti solo dal tuo gestore e servono solo a trattare la tua richiesta. Lo spazio viene disattivato alla fine della locazione; i dati sono conservati per la durata del contratto più 10 anni (obblighi contabili). Puoi chiedere l'accesso, la rettifica o la cancellazione dei tuoi dati${s.email ? ' a ' + s.email : ' al tuo gestore'} e presentare reclamo alla CNPD (cnpd.public.lu). Nessun cookie pubblicitario, nessun tracciamento.`,
    quitTitle: 'Ricevuta d’affitto (Quittance de loyer)', quitPart: 'Ricevuta di pagamento parziale', landlord: 'Locatario principale (locatore)', tenant: 'Sublocatario', period: (m, y) => `Periodo: ${m} ${y}`,
    quitText: (s, n, a, m, y) => `Il/La sottoscritto/a ${s}, ${QUAL('it')}, dichiara di aver ricevuto da ${n} la somma di ${a} a titolo di affitto per ${m} ${y}, e ne rilascia quietanza.`, print: 'Stampa / salva in PDF', close: 'Chiudi',
  },
  de: {
    ins: {"iosS": ["Tippen Sie in der Safari-Leiste ganz unten am Bildschirm (nicht auf dieser Seite) auf Teilen {S}. Auf neueren iPhones (iOS 26) zuerst unten rechts auf die drei Punkte ⋯, dann auf „Teilen“. Keine Leiste? Scrollen Sie die Seite etwas nach oben.", "Scrollen Sie in der Liste nach unten und tippen Sie auf „Zum Home-Bildschirm“ ➕.", "Tippen Sie oben rechts auf „Hinzufügen“: das Locataires-Symbol erscheint auf Ihrem Bildschirm."], "iosC": ["Tippen Sie oben rechts in der Adressleiste auf das Teilen-Symbol {S}.", "Tippen Sie auf „Zum Home-Bildschirm“, dann auf „Hinzufügen“."], "and": ["Tippen Sie oben rechts in Chrome auf das Menü ⋮.", "Tippen Sie auf „App installieren“ oder „Zum Startbildschirm hinzufügen“, dann auf „Installieren“."], "app": "Sie sind im Browser einer anderen App (Facebook, Instagram…). Öffnen Sie diesen Link zuerst in Safari oder Chrome: Menü ⋯ → „Im Browser öffnen“.", "tip": "„Zum Home-Bildschirm“ fehlt? Ganz unten in der Liste auf „Aktionen bearbeiten“ tippen und hinzufügen. Im privaten Modus einen normalen Tab öffnen.", "copy": "Link kopieren"},
    g: {"sub": "dann die App über das Locataires-Symbol öffnen", "i1": "Ganz unten in der Safari-Leiste auf die drei Punkte ⋯ tippen (oder direkt auf das Teilen-Symbol).", "i2": "Auf „Teilen“ tippen.", "i3": "Nach unten scrollen und auf „Zum Home-Bildschirm“ tippen.", "i4": "Oben rechts auf „Hinzufügen“ tippen.", "done": "Fertig! Um die App zu öffnen, tippen Sie auf das Locataires-Symbol auf Ihrem Bildschirm.", "a1": "Oben rechts in Chrome auf die drei Punkte ⋮ tippen.", "a2": "Auf „App installieren“ (oder „Zum Startbildschirm hinzufügen“) tippen.", "a3": "Auf „Installieren“ tippen.", "safari": "Auf dem iPhone diese Seite mit Safari öffnen."},
    ui: {"share": "Teilen", "a2hs": "Zum Home-Bildschirm", "add": "Hinzufügen", "cancel": "Abbrechen", "fav": "Zu Favoriten hinzufügen", "find": "Auf der Seite suchen", "newTab": "Neuer Tab", "hist": "Verlauf", "ainstall": "App installieren", "ainstallBtn": "Installieren"},
    hr: {"gate": "Bevor Sie die App nutzen, lesen und akzeptieren Sie bitte die Hausordnung. Das ist Pflicht, einmalig (und erneut, wenn sie sich ändert).", "changed": "Die Hausordnung wurde geändert: Bitte lesen und akzeptieren Sie sie erneut.", "R": ["Ruhe: kein Lärm zwischen 22 und 7 Uhr sowie an Sonn- und Feiertagen; Musik und Telefonate in angemessener Lautstärke.", "Sauberkeit: Küche, Bad und Gemeinschaftsräume nach jeder Benutzung sauber hinterlassen; Geschirr am selben Tag spülen und wegräumen.", "Abflüsse: keine Haare, Essensreste, Öl oder Feuchttücher in Spülen, Duschen und WC.", "Abfall: nach Vorschrift trennen und die Tonnen am richtigen Tag rausstellen (siehe „Müllabfuhr“).", "Rauchen: Rauchen und Dampfen ist in den Räumen verboten.", "Besuch: keine weitere Person beherbergen und keine Untervermietung ohne schriftliche Zustimmung der Verwaltung.", "Sicherheit: Haustür schließen, nie Schlüssel oder Codes weitergeben, nichts in den Fluren abstellen, keine Heizlüfter oder Gasflaschen.", "Energie: Fenster schließen, wenn geheizt wird; unnötiges Licht und Geräte ausschalten.", "Probleme: Schäden oder Defekte sofort über die App melden.", "Respekt: keine Beleidigungen, Drohungen oder Diskriminierung. Die Nachrichten des Hauses liest die Verwaltung mit und kann eingreifen."], "rulesT": "Hausordnung", "rulesExtra": "Besondere Regeln Ihres Hauses", "rulesAccept": "✓ Ich habe die Hausordnung gelesen und akzeptiere sie", "rulesOk": "Hausordnung akzeptiert am", "board": "Pinnwand des Hauses", "boardHint": "Mini-Chat zwischen den Bewohnern Ihrer Wohnung. Die Verwaltung liest mit, um Streit zu vermeiden: Bitte bleiben Sie höflich.", "boardPh": "Ihre Nachricht…", "boardEmpty": "Noch keine Nachrichten. Schreiben Sie die erste!", "boardFirst": "Um zu schreiben, akzeptieren Sie bitte zuerst die Hausordnung.", "mgr": "Verwaltung", "refresh": "↻ Aktualisieren", "rgpd2": "Ist die Pinnwand des Hauses aktiv, sehen die anderen Bewohner Ihrer Wohnung und die Verwaltung, was Sie dort schreiben (Streitvermeidung, berechtigtes Interesse); die Nachrichten sind verschlüsselt und werden nach 90 Tagen automatisch gelöscht. Ihre Annahme der Hausordnung wird mit Datum gespeichert."},
    rc: { btn: '📄 Mietübersicht drucken', title: 'Übersicht der bezahlten Mieten', cols: ['Monat', 'Miete', 'Bezahlt', 'Zahlungsdatum'], total: 'Summe', partial: 'Teilzahlung', paidN: (n) => `${n} Monat${n > 1 ? 'e' : ''} bezahlt`,
      text: (s, n, a, f, to) => `Der/die Unterzeichnende, ${s}, ${QUAL('de')}, bestätigt, von ${n} die oben aufgeführten Beträge, insgesamt ${a}, als Miete von ${f} bis ${to} erhalten zu haben, und erteilt hierüber Quittung.` },
    more: (n) => `Die nächsten ${n} anzeigen`,
    bn: { meObj: 'dir', insteadMe: (w, c) => `🙋 Du hast es statt ${w} gemacht: ${c}`, forgotMsg: (n, c) => `⚠️ Vergessen: ${n} (${c})`, insteadMsg: (n, w, c) => `🙋 ${n} hat es statt ${w} gemacht: ${c}`, instead: '🙋 Ich habe es stattdessen gemacht', catch: 'Nachholen', board: '🏆 Rangliste des Jahres', owe: (n) => `🔁 ${n} nachzuholen`, you: 'Du bist dran', tonight: 'Heute Abend', morning: 'Heute Morgen', done: '✅ Erledigt', cant: '🔁 Ich kann nicht', take: '🙋 Ich mache es', me: 'du', turn: 'dran:', doneBy: 'erledigt von',
      doneMsg: (n, c) => `✅ ${n} hat rausgestellt: ${c}`, cantMsg: (n, c) => `🔁 ${n} kann nicht rausstellen: ${c} — wer übernimmt?`, takeMsg: (n, c) => `🙋 ${n} übernimmt: ${c}`, ask: (n, c) => `${n} kann nicht (${c}). Kannst du es machen?` },
    ed: {"t": "Zustand der Wohnung", "hint": "Die Fotos Ihrer Wohnung bei Ihrem Einzug, Raum für Raum (zum Vergrößern antippen).", "none": "noch kein Foto", "rooms": {"sdb": "🛁 Badezimmer", "cuisine": "🍳 Küche", "chambre": "🛏️ Zimmer", "cave": "📦 Keller", "buanderie": "🧺 Waschküche", "parking": "🚗 Parkplatz"}, "out": "🚪 Bei meinem Auszug: meine Auszugsfotos", "outHint": "Machen Sie am Tag Ihres Auszugs ein Foto von jedem Raum und senden Sie sie: Wir vergleichen sie mit denen bei Ihrem Einzug.", "cam": "📷 Foto", "gal": "🖼️ Galerie", "send": "Meine Auszugsfotos senden", "sent": "✓ gesendet am", "ok": "Danke! Ihre Auszugsfotos wurden gesendet.", "pick": "Machen Sie mindestens ein Foto.", "map": "🗺️ In Google Maps öffnen", "mapHint": "Route, Taxi: Zeigen Sie diese Adresse dem Fahrer."},
    ad: {"back": "📣 Werbung", "t": "Tipps aus der Nachbarschaft", "hint": "Unsere Partner in Ihrer Nähe. Tippen Sie auf eine Anzeige: Die Karte erscheint oben.", "see": "🗺️ Auf der Karte zeigen", "route": "🧭 Route", "home": "🏠 Meine Wohnung", "call": "📞 Anrufen", "web": "🌐 Webseite", "cats": {"journal": "📰 Zeitung / Magazin", "musique": "🎵 Musik", "resto": "🍕 Pizzeria / Restaurant", "bar": "🍺 Bar / Pub", "horeca": "☕ Café / Imbiss", "bricolage": "🔨 Baumarkt / Garten", "meubles": "🛋️ Möbel / Deko", "courses": "🛒 Supermarkt", "proxi": "🏪 Laden in der Nähe", "bureau": "🏢 Büros", "social": "📱 Soziale Medien", "services": "🧰 Dienstleistungen", "autre": "📌 Sonstiges"}, "lbl": "Werbung", "mapT": "Karte", "mapShow": "👆 Tippen, um die Karte anzuzeigen (Google Maps)"},
    nt: {"t": "🔔 Benachrichtigungen", "hint": "Erhalten Sie einen Hinweis und die Zahl auf dem Symbol, wenn es eine Nachricht oder Neues gibt.", "on": "🔔 Benachrichtigungen aktivieren", "ok": "✓ Benachrichtigungen auf diesem Telefon aktiv", "install": "iPhone: Installieren Sie die App zuerst auf dem Home-Bildschirm, öffnen Sie sie über das Symbol und aktivieren Sie dann hier die Benachrichtigungen.", "denied": "Benachrichtigungen sind blockiert: Aktivieren Sie sie in den Telefoneinstellungen (Mitteilungen → diese App).", "err": "Benachrichtigungen können auf diesem Telefon nicht aktiviert werden."},
    men: {"today": "Heute kommt die Reinigungskraft", "at": "Ankunft geplant um", "q": "Sind Sie mit der Reinigung zufrieden?", "crit": "Kriterium", "opts": ["😞 Schlecht", "😐 Ausreichend", "🙂 Gut", "⭐ Ausgezeichnet"], "thanks": "Danke für Ihre Bewertung!", "dl": "⬇️ Meinen Mietvertrag herunterladen", "tomorrow": "Morgen kommt die Reinigungskraft", "noToday": "Heute kommt die Reinigungskraft nicht", "noTomorrow": "Morgen kommt die Reinigungskraft nicht", "noWhy": "Technisches Problem oder Abwesenheit: Der Termin wird neu geplant."},
    mt: {"offL": "Kommt nicht", "t": "Wartung", "today": "Heute", "tomorrow": "Morgen", "off": "kommt nicht (technisches Problem oder Abwesenheit)", "none": "Keine Besuche in den nächsten 7 Tagen geplant.", "rate": "Die Reinigung von heute", "m": {"menage": "🧹 Reinigungskraft", "homme": "🧰 Hausmeister / Allrounder", "menuisier": "🔨 Schreiner", "electricien": "⚡ Elektriker", "plombier": "🔧 Installateur", "chauffagiste": "🔥 Heizungstechniker", "macon": "🧱 Maurer", "peintre": "🖌️ Maler", "serrurier": "🔑 Schlosser", "jardinier": "🌿 Gärtner", "autre": "🛠️ Handwerker"}},
    dk: { t: '🔑 Mein digitaler Schlüssel', on: 'Aktiv', until: 'gültig bis', noEnd: 'ohne Enddatum', left: (n) => (n <= 0 ? 'letzter Tag' : n === 1 ? 'noch 1 Tag' : `noch ${n} Tage`) },
    cr: {"t": "INFO MÜLL", "eve": "Am Vorabend", "day": "Am Abholtag, früh morgens", "after": "ab {h} Uhr", "before": "vor {h} Uhr", "lieux": {"rue": "auf dem Bürgersteig", "soussol": "im Keller (Müllraum)", "garage": "in der Garage", "autre": "siehe Hinweis"}, "today": "Heute", "tomorrow": "Morgen"},
    loc: 'de-LU', door: 'Mein Türcode', since: 'seit', app: 'Mieter-App', welcome: 'Ihre Mieten, Quittungen, Dokumente und Abfuhrtermine — und Probleme melden, auf Ihrem Telefon.', code: 'Ihr persönlicher Zugangscode', codePh: 'z. B. K7PM2-QXA4H', enter: 'Anmelden', noCode: 'Kein Code? Fragen Sie Ihre Verwaltung.', badCode: 'Unbekannter Code. Bitte prüfen oder einen neuen Code anfordern.', install: "Symbol auf meinem Handy installieren", iosHow: 'iPhone: Teilen tippen, dann „Zum Home-Bildschirm“.', andHow: 'Android: Menü ⋮, dann „App installieren“.', logout: 'Auf diesem Telefon abmelden', title: 'Mein Mieterbereich', hello: 'Guten Tag', avis: 'Mitteilungen zum Haus', pay: 'Meine Mieten', restNow: 'Heute offen', upcoming: 'noch fällig', allPaid: 'Bis heute alles bezahlt ✓',
    docs: 'Meine Unterlagen', dossierHint: 'Dokumente und Nachweise, die wir für Sie erfasst haben (👁 zum Ansehen). Ein Fehler oder fehlt etwas? Sagen Sie es uns.', errBtn: '⚠️ Einen Fehler melden', recv: 'erhalten am', proof: 'Nachweis', modes: { especes: 'bar', virement: 'per Überweisung', cheque: 'per Scheck', garantie: 'Bankgarantie', autre: '' }, dt: { bail: 'Mietvertrag', identite: 'Ausweis', cns: 'Krankenversicherungskarte (CNS)', caution: 'Kautionsnachweis', loyer: 'Zahlungsnachweis Miete', assurance: 'Hausratversicherung', revenus: 'Einkommen', titre: 'Aufenthaltstitel', autre: 'Dokument' }, coll: 'Müllabfuhr', putOut: 'rausstellen', truck: 'Abholung am', calAdd: '📅 Abfuhrtermine in meinen Kalender', signal: 'Ein Problem melden', what: 'Welches Problem?', whatPh: 'z. B. Wasser tropft seit heute Morgen unter der Küchenspüle', type: 'Art', types: { rep: '🔧 Reparatur / Defekt', menage: '🧹 Sauberkeit / Reinigung', dossier: '📄 Fehler in meinen Unterlagen / Zahlungen', autre: '📌 Sonstiges' },
    photos: 'Fotos (max. 3)', tel: 'Telefon für Rückfragen (optional)', dispo: 'Wann sind Sie erreichbar? (optional)', send: 'Senden', sent: 'Danke, Ihre Meldung wurde gesendet. Hier sehen Sie, wenn sie bearbeitet wird.', mine: 'Meine Meldungen',
    acc: '✅ Ein Techniker hat angenommen', st: { afaire: 'Eingegangen', planifie: 'Geplant', fait: 'Erledigt' }, lights: ['Demnächst', 'Morgen', 'Heute — dringend'], legend: 'Legende',
    months: ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'], monthsFull: ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'],
    off: 'Dieser Bereich ist nicht mehr aktiv. Bitte wenden Sie sich an Ihre Verwaltung.', bad: 'Unvollständiger Link. Öffnen Sie den Link genau so, wie Sie ihn erhalten haben.', personal: 'Dieser Link ist persönlich: bitte nicht weitergeben.', updated: 'Aktualisiert am',
    rgpdT: 'Schutz Ihrer Daten (DSGVO)',
    rgpd: (s) => `Dieser Bereich wird von ${s.nom}${s.adresse ? ', ' + s.adresse + ' ' + s.ville : ''} verwaltet, Ihrem Vermieter${ROLE() === 'sous' ? ' (Hauptmieter)' : ''}. Er zeigt nur Ihre eigenen Mietdaten (Mieten, Vertrag, freigegebene Dokumente), damit Sie diese einsehen können; Rechtsgrundlage: die Erfüllung Ihres Mietvertrags. Ihre Daten sind verschlüsselt: Der Schlüssel befindet sich nur in Ihrem persönlichen Link, weder der Hoster noch sonst jemand kann sie lesen. Ihre Nachrichten kann nur Ihre Verwaltung lesen; sie dienen nur der Bearbeitung Ihres Anliegens. Der Bereich wird am Ende des Mietverhältnisses deaktiviert; Mietdaten werden für die Dauer des Vertrags plus 10 Jahre aufbewahrt (Buchhaltungspflichten). Sie können Auskunft, Berichtigung oder Löschung Ihrer Daten verlangen${s.email ? ' bei ' + s.email : ' bei Ihrer Verwaltung'} und Beschwerde bei der CNPD (cnpd.public.lu) einlegen. Keine Werbe-Cookies, kein Tracking.`,
    quitTitle: 'Mietquittung (Quittance de loyer)', quitPart: 'Quittung Teilzahlung', landlord: 'Hauptmieter (Vermieter)', tenant: 'Untermieter', period: (m, y) => `Zeitraum: ${m} ${y}`,
    quitText: (s, n, a, m, y) => `Ich, ${s}, ${QUAL('de')}, bestätige, von ${n} den Betrag von ${a} als Miete für ${m} ${y} erhalten zu haben.`, print: 'Drucken / als PDF speichern', close: 'Schließen',
  },
  pt: {
    ins: {"iosS": ["Na barra do Safari no fundo do ecrã (não nesta página), toque em Partilhar {S}. Nos iPhone recentes (iOS 26), toque primeiro nos três pontos ⋯ em baixo à direita e depois em « Partilhar ». Não vê a barra? Deslize a página um pouco para cima.", "Na lista que abre, desça e toque em « Adicionar ao ecrã principal » ➕.", "Toque em « Adicionar » em cima à direita: o ícone Locataires aparece no seu ecrã."], "iosC": ["Toque no ícone Partilhar {S} em cima à direita, na barra de endereço.", "Toque em « Adicionar ao ecrã principal » e depois em « Adicionar »."], "and": ["Toque no menu ⋮ em cima à direita do Chrome.", "Toque em « Instalar aplicação » ou « Adicionar ao ecrã principal » e depois em « Instalar »."], "app": "Está no navegador de outra app (Facebook, Instagram…). Abra primeiro este link no Safari ou no Chrome: menu ⋯ → « Abrir no navegador ».", "tip": "Não aparece « Adicionar ao ecrã principal »? No fim da lista, toque em « Editar ações » e adicione-o. Em navegação privada, abra um separador normal.", "copy": "Copiar o link"},
    g: {"sub": "depois abra a app tocando no ícone Locataires", "i1": "No fundo do ecrã, na barra do Safari, toque nos três pontos ⋯ (ou diretamente no ícone Partilhar).", "i2": "Toque em « Partilhar ».", "i3": "Deslize e toque em « Adicionar ao ecrã principal ».", "i4": "Toque em « Adicionar » em cima à direita.", "done": "Pronto! Para entrar na app, toque no ícone Locataires no seu ecrã.", "a1": "Em cima à direita do Chrome, toque nos três pontos ⋮.", "a2": "Toque em « Instalar aplicação » (ou « Adicionar ao ecrã principal »).", "a3": "Toque em « Instalar ».", "safari": "No iPhone, abra esta página no Safari."},
    ui: {"share": "Partilhar", "a2hs": "Adicionar ao ecrã principal", "add": "Adicionar", "cancel": "Cancelar", "fav": "Adicionar aos favoritos", "find": "Procurar na página", "newTab": "Novo separador", "hist": "Histórico", "ainstall": "Instalar aplicação", "ainstallBtn": "Instalar"},
    hr: {"gate": "Antes de usar a app, leia o regulamento da casa e aceite-o. É obrigatório, uma só vez (e de novo se o regulamento mudar).", "changed": "O regulamento mudou: leia-o e aceite-o de novo.", "R": ["Silêncio: sem barulho entre as 22h e as 7h, nem ao domingo e feriados; música e chamadas em volume moderado.", "Limpeza: cozinha, casa de banho e espaços comuns limpos após cada utilização; loiça lavada e arrumada no mesmo dia.", "Canos: nada de cabelos, restos de comida, óleo ou toalhitas nos lava-loiças, chuveiros e sanitas.", "Lixo: separar conforme as regras e pôr os contentores fora no dia certo (ver « Recolha do lixo »).", "Tabaco: é proibido fumar ou vaporizar no interior.", "Visitas: não alojar outra pessoa nem subarrendar sem acordo escrito do gestor.", "Segurança: fechar a porta de entrada, nunca dar chaves ou códigos, não deixar nada nos corredores, sem aquecedores portáteis nem botijas de gás.", "Energia: fechar as janelas com o aquecimento ligado, apagar luzes e aparelhos desnecessários.", "Problemas: comunicar logo qualquer estrago ou avaria pela app.", "Respeito: sem insultos, ameaças ou discriminação. As mensagens da casa são lidas pelo gestor, que pode intervir."], "rulesT": "Regulamento da casa", "rulesExtra": "Regras próprias do seu prédio", "rulesAccept": "✓ Li e aceito o regulamento", "rulesOk": "Regulamento aceite em", "board": "Mural da casa", "boardHint": "Mini-chat entre os moradores do seu alojamento. O gestor também lê as mensagens para evitar conflitos: seja cordial.", "boardPh": "A sua mensagem…", "boardEmpty": "Ainda não há mensagens. Escreva a primeira!", "boardFirst": "Para escrever, aceite primeiro o regulamento da casa.", "mgr": "Gestor", "refresh": "↻ Atualizar", "rgpd2": "Se o mural da casa estiver ativo, o que lá escreve é visível para os outros moradores do seu alojamento e para o gestor (prevenção de conflitos, interesse legítimo); as mensagens são cifradas e apagadas automaticamente após 90 dias. A sua aceitação do regulamento é registada com a data."},
    rc: { btn: '📄 Imprimir resumo das rendas pagas', title: 'Resumo das rendas pagas', cols: ['Mês', 'Renda', 'Pago', 'Data do pagamento'], total: 'Total', partial: 'pagamento parcial', paidN: (n) => `${n} ${n > 1 ? 'meses pagos' : 'mês pago'}`,
      text: (s, n, a, f, to) => `O/A abaixo assinado/a, ${s}, ${QUAL('pt')}, declara ter recebido de ${n} as quantias detalhadas acima, num total de ${a}, a título de renda de ${f} a ${to}, e dá a respetiva quitação.` },
    more: (n) => `Ver as próximas ${n}`,
    bn: { meObj: 'ti', insteadMe: (w, c) => `🙋 Fizeste tu no lugar de ${w}: ${c}`, forgotMsg: (n, c) => `⚠️ Vez esquecida: ${n} (${c})`, insteadMsg: (n, w, c) => `🙋 ${n} fez no lugar de ${w}: ${c}`, instead: '🙋 Fiz eu no lugar', catch: 'recuperação', board: '🏆 Classificação do ano', owe: (n) => `🔁 ${n} por recuperar`, you: 'É a tua vez', tonight: 'Esta noite', morning: 'Esta manhã', done: '✅ Feito', cant: '🔁 Não posso', take: '🙋 Eu faço', me: 'tu', turn: 'vez de', doneBy: 'feito por',
      doneMsg: (n, c) => `✅ ${n} pôs fora: ${c}`, cantMsg: (n, c) => `🔁 ${n} não pode pôr fora: ${c} — quem faz?`, takeMsg: (n, c) => `🙋 ${n} trata disso: ${c}`, ask: (n, c) => `${n} não pode (${c}). Podes fazer tu?` },
    ed: {"t": "Estado do alojamento", "hint": "As fotos do seu alojamento à sua chegada, divisão a divisão (toque para ampliar).", "none": "ainda sem foto", "rooms": {"sdb": "🛁 Casa de banho", "cuisine": "🍳 Cozinha", "chambre": "🛏️ Quarto", "cave": "📦 Cave", "buanderie": "🧺 Lavandaria", "parking": "🚗 Estacionamento"}, "out": "🚪 Na minha saída: as minhas fotos de saída", "outHint": "No dia da sua saída, tire uma foto de cada divisão e envie-as: comparamo-las com as da sua chegada.", "cam": "📷 Foto", "gal": "🖼️ Galeria", "send": "Enviar as minhas fotos de saída", "sent": "✓ enviada a", "ok": "Obrigado! As suas fotos de saída foram enviadas.", "pick": "Tire pelo menos uma foto.", "map": "🗺️ Abrir no Google Maps", "mapHint": "Itinerário, táxi: mostre este endereço ao motorista."},
    ad: {"back": "📣 Publicidade", "t": "Boas ofertas do bairro", "hint": "Os nossos parceiros perto de si. Toque num anúncio: o mapa aparece em cima.", "see": "🗺️ Ver no mapa", "route": "🧭 Itinerário", "home": "🏠 O meu alojamento", "call": "📞 Ligar", "web": "🌐 Site", "cats": {"journal": "📰 Jornal / revista", "musique": "🎵 Música", "resto": "🍕 Pizzaria / restaurante", "bar": "🍺 Bar / pub", "horeca": "☕ Café / snack", "bricolage": "🔨 Bricolage / jardinagem", "meubles": "🛋️ Móveis / decoração", "courses": "🛒 Supermercado", "proxi": "🏪 Comércio de proximidade", "bureau": "🏢 Escritórios", "social": "📱 Redes sociais", "services": "🧰 Serviços", "autre": "📌 Outro"}, "lbl": "Publicidade", "mapT": "Mapa", "mapShow": "👆 Toque para ver o mapa (Google Maps)"},
    nt: {"t": "🔔 Notificações", "hint": "Receba um aviso e o número no ícone quando houver uma mensagem ou novidade.", "on": "🔔 Ativar as notificações", "ok": "✓ Notificações ativas neste telemóvel", "install": "iPhone: instale primeiro a app no ecrã principal, abra-a pelo ícone e depois ative aqui as notificações.", "denied": "As notificações estão bloqueadas: reative-as nas definições do telemóvel (Notificações → esta app).", "err": "Não é possível ativar as notificações neste telemóvel."},
    men: {"today": "Hoje passa a senhora da limpeza", "at": "chegada prevista às", "q": "Está satisfeito com a limpeza?", "crit": "Critério", "opts": ["😞 Fraco", "😐 Suficiente", "🙂 Bom", "⭐ Excelente"], "thanks": "Obrigado pela sua avaliação!", "dl": "⬇️ Descarregar o meu contrato", "tomorrow": "Amanhã passa a senhora da limpeza", "noToday": "Hoje a senhora da limpeza não passa", "noTomorrow": "Amanhã a senhora da limpeza não passa", "noWhy": "Problema técnico ou ausência: a passagem será reprogramada."},
    mt: {"offL": "Não passa", "t": "Manutenção", "today": "Hoje", "tomorrow": "Amanhã", "off": "não passa (problema técnico ou ausência)", "none": "Nenhuma visita prevista nos próximos 7 dias.", "rate": "A limpeza de hoje", "m": {"menage": "🧹 Empregada de limpeza", "homme": "🧰 Faz-tudo", "menuisier": "🔨 Carpinteiro", "electricien": "⚡ Eletricista", "plombier": "🔧 Canalizador", "chauffagiste": "🔥 Técnico de aquecimento", "macon": "🧱 Pedreiro", "peintre": "🖌️ Pintor", "serrurier": "🔑 Serralheiro", "jardinier": "🌿 Jardineiro", "autre": "🛠️ Operário"}},
    dk: { t: '🔑 A minha chave digital', on: 'Ativa', until: 'válida até', noEnd: 'sem data de fim', left: (n) => (n <= 0 ? 'último dia' : n === 1 ? 'mais 1 dia' : `mais ${n} dias`) },
    cr: {"t": "INFO LIXO", "eve": "Na véspera à noite", "day": "No próprio dia, de manhã cedo", "after": "depois das {h}h", "before": "antes das {h}h", "lieux": {"rue": "no passeio", "soussol": "na cave (local do lixo)", "garage": "na garagem", "autre": "ver a nota"}, "today": "Hoje", "tomorrow": "Amanhã"},
    loc: 'pt-PT', door: 'Código da minha porta', since: 'desde', app: 'App dos inquilinos', welcome: 'As suas rendas, recibos, documentos e recolhas — e comunicar um problema, no seu telemóvel.', code: 'O seu código de acesso pessoal', codePh: 'ex. K7PM2-QXA4H', enter: 'Entrar', noCode: 'Não tem código? Peça-o ao seu gestor.', badCode: 'Código desconhecido. Verifique-o ou peça um novo código.', install: "Instalar o ícone no meu telemóvel", iosHow: 'iPhone: toque em Partilhar e depois « Adicionar ao ecrã principal ».', andHow: 'Android: menu ⋮ e depois « Instalar aplicação ».', logout: 'Terminar sessão neste telemóvel', title: 'O meu espaço de inquilino', hello: 'Olá', avis: 'Avisos do prédio', pay: 'As minhas rendas', restNow: 'Em falta hoje', upcoming: 'por vencer', allPaid: 'Tudo pago até hoje ✓',
    docs: 'O meu processo', dossierHint: 'Documentos e comprovativos que registámos para si (toque em 👁 para ver). Um erro ou falta algum documento? Diga-nos.', errBtn: '⚠️ Comunicar um erro', recv: 'recebida em', proof: 'Comprovativo', modes: { especes: 'em mão (dinheiro)', virement: 'por transferência', cheque: 'por cheque', garantie: 'garantia bancária', autre: '' }, dt: { bail: 'Contrato de arrendamento', identite: 'Documento de identificação', cns: 'Cartão da CNS (seguro de saúde)', caution: 'Comprovativo da caução', loyer: 'Comprovativo de pagamento da renda', assurance: 'Seguro da habitação', revenus: 'Rendimentos', titre: 'Autorização de residência', autre: 'Documento' }, coll: 'Recolha do lixo', putOut: 'pôr fora', truck: 'recolha no dia', calAdd: '📅 Adicionar as recolhas ao meu calendário', signal: 'Comunicar um problema', what: 'Qual é o problema?', whatPh: 'ex. Fuga de água debaixo do lava-loiça desde esta manhã', type: 'Tipo', types: { rep: '🔧 Reparação / avaria', menage: '🧹 Limpeza', dossier: '📄 Erro no meu processo / pagamentos', autre: '📌 Outro' },
    photos: 'Fotos (máximo 3)', tel: 'Telefone para o contactar (opcional)', dispo: 'Quando está disponível? (opcional)', send: 'Enviar', sent: 'Obrigado, a sua mensagem foi enviada. Verá aqui quando for tratada.', mine: 'As minhas comunicações',
    acc: '✅ Um técnico aceitou', st: { afaire: 'Recebido', planifie: 'Planeado', fait: 'Concluído' }, lights: ['Brevemente', 'Amanhã', 'Hoje — urgente'], legend: 'Legenda',
    months: ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'], monthsFull: ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'],
    off: 'Este espaço já não está ativo. Contacte o seu gestor.', bad: 'Link incompleto. Abra o link exatamente como o recebeu.', personal: 'Este link é pessoal: não o partilhe.', updated: 'Atualizado em',
    rgpdT: 'Proteção dos seus dados (RGPD)',
    rgpd: (s) => `Este espaço é gerido por ${s.nom}${s.adresse ? ', ' + s.adresse + ' ' + s.ville : ''}, o seu senhorio${ROLE() === 'sous' ? ' (arrendatário principal)' : ''}. Mostra apenas as suas próprias informações de arrendamento (rendas, contrato, documentos partilhados) para que as possa consultar; base legal: a execução do seu contrato de arrendamento. Os seus dados estão cifrados: a chave está apenas no seu link pessoal, nem o alojamento nem mais ninguém os pode ler. As mensagens que envia só podem ser lidas pelo seu gestor e servem apenas para tratar o seu pedido. O espaço é desativado no fim do arrendamento; os dados são conservados durante o contrato mais 10 anos (obrigações contabilísticas). Pode pedir o acesso, a retificação ou o apagamento dos seus dados${s.email ? ' a ' + s.email : ' ao seu gestor'} e apresentar reclamação à CNPD (cnpd.public.lu). Sem cookies publicitários, sem rastreamento.`,
    quitTitle: 'Recibo de renda (Quittance de loyer)', quitPart: 'Recibo de pagamento parcial', landlord: 'Arrendatário principal (senhorio)', tenant: 'Subarrendatário', period: (m, y) => `Período: ${m} ${y}`,
    quitText: (s, n, a, m, y) => `Eu, ${s}, ${QUAL('pt')}, declaro ter recebido de ${n} a quantia de ${a} referente à renda de ${m} ${y}.`, print: 'Imprimir / guardar em PDF', close: 'Fechar',
  },
  en: {
    ins: {"iosS": ["In Safari’s bar at the very bottom of the screen (not on this page), tap Share {S}. On recent iPhones (iOS 26), first tap the three dots ⋯ at the bottom right, then “Share”. No bar? Scroll the page up a little.", "In the list that opens, scroll down and tap “Add to Home Screen” ➕.", "Tap “Add” at the top right: the Locataires icon appears on your screen."], "iosC": ["Tap the Share icon {S} at the top right, in the address bar.", "Tap “Add to Home Screen”, then “Add”."], "and": ["Tap the ⋮ menu at the top right of Chrome.", "Tap “Install app” or “Add to Home screen”, then “Install”."], "app": "You are in another app’s browser (Facebook, Instagram…). First open this link in Safari or Chrome: menu ⋯ → “Open in browser”.", "tip": "No “Add to Home Screen”? At the bottom of the list tap “Edit Actions” and add it. In private browsing, open a normal tab.", "copy": "Copy link"},
    g: {"sub": "then open the app by tapping the Locataires icon", "i1": "At the very bottom of the screen, in Safari’s bar, tap the three dots ⋯ (or the Share icon directly).", "i2": "Tap “Share”.", "i3": "Scroll down and tap “Add to Home Screen”.", "i4": "Tap “Add” at the top right.", "done": "Done! To go to the app, tap the Locataires icon on your screen.", "a1": "At the top right of Chrome, tap the three dots ⋮.", "a2": "Tap “Install app” (or “Add to Home screen”).", "a3": "Tap “Install”.", "safari": "On iPhone, open this page in Safari."},
    ui: {"share": "Share", "a2hs": "Add to Home Screen", "add": "Add", "cancel": "Cancel", "fav": "Add to Favorites", "find": "Find on Page", "newTab": "New tab", "hist": "History", "ainstall": "Install app", "ainstallBtn": "Install"},
    hr: {"gate": "Before using the app, please read and accept the house rules. This is required, once only (and again if the rules change).", "changed": "The house rules have changed: please read and accept them again.", "R": ["Quiet: no noise between 10 pm and 7 am, nor on Sundays and public holidays; music and calls at a moderate volume.", "Cleanliness: kitchen, bathroom and shared areas clean after each use; dishes washed and put away the same day.", "Drains: no hair, food scraps, oil or wipes in sinks, showers and toilets.", "Waste: sort as instructed and put the bins out on the right day (see “Waste collection”).", "Smoking: smoking and vaping indoors are forbidden.", "Guests: no hosting another person and no subletting without the manager’s written consent.", "Safety: close the front door, never give out keys or codes, leave nothing in the corridors, no portable heaters or gas bottles.", "Energy: close windows while the heating is on, switch off unneeded lights and appliances.", "Problems: report any damage or breakdown straight away in the app.", "Respect: no insults, threats or discrimination. House messages are read by the manager, who may step in."], "rulesT": "House rules", "rulesExtra": "Specific rules for your building", "rulesAccept": "✓ I have read and accept the house rules", "rulesOk": "House rules accepted on", "board": "House chat", "boardHint": "Mini-chat between the people living in your home. The manager reads the messages too, to prevent disputes: please stay polite.", "boardPh": "Your message…", "boardEmpty": "No messages yet. Write the first one!", "boardFirst": "To write, please accept the house rules first.", "mgr": "Manager", "refresh": "↻ Refresh", "rgpd2": "If the house chat is on, what you write there is visible to the other people living in your home and to your manager (preventing disputes, legitimate interest); messages are encrypted and deleted automatically after 90 days. Your acceptance of the house rules is recorded with its date."},
    rc: { btn: '📄 Print rent payment summary', title: 'Summary of rent paid', cols: ['Month', 'Rent', 'Paid', 'Payment date'], total: 'Total', partial: 'partial payment', paidN: (n) => `${n} month${n > 1 ? 's' : ''} paid`,
      text: (s, n, a, f, to) => `I, the undersigned, ${s}, ${QUAL('en')}, confirm that I have received from ${n} the amounts detailed above, a total of ${a}, as rent from ${f} to ${to}, and hereby give receipt for them.` },
    more: (n) => `Show the next ${n}`,
    bn: { meObj: 'you', insteadMe: (w, c) => `🙋 You did it instead of ${w}: ${c}`, forgotMsg: (n, c) => `⚠️ Turn forgotten: ${n} (${c})`, insteadMsg: (n, w, c) => `🙋 ${n} did it instead of ${w}: ${c}`, instead: '🙋 I did it instead', catch: 'make-up', board: '🏆 This year’s ranking', owe: (n) => `🔁 ${n} to make up`, you: 'It’s your turn', tonight: 'Tonight', morning: 'This morning', done: '✅ Done', cant: '🔁 I can’t', take: '🙋 I’ll do it', me: 'you', turn: 'turn:', doneBy: 'done by',
      doneMsg: (n, c) => `✅ ${n} put out: ${c}`, cantMsg: (n, c) => `🔁 ${n} can’t put out: ${c} — who can?`, takeMsg: (n, c) => `🙋 ${n} is on it: ${c}`, ask: (n, c) => `${n} can’t (${c}). Can you do it?` },
    ed: {"t": "Check-in / check-out photos", "hint": "Photos of your home when you moved in, room by room (tap to enlarge).", "none": "no photo yet", "rooms": {"sdb": "🛁 Bathroom", "cuisine": "🍳 Kitchen", "chambre": "🛏️ Bedroom", "cave": "📦 Cellar", "buanderie": "🧺 Laundry room", "parking": "🚗 Parking"}, "out": "🚪 When I leave: my check-out photos", "outHint": "On the day you leave, take a photo of each room and send them: we compare them with those from your arrival.", "cam": "📷 Photo", "gal": "🖼️ Gallery", "send": "Send my check-out photos", "sent": "✓ sent on", "ok": "Thank you! Your check-out photos have been sent.", "pick": "Take at least one photo.", "map": "🗺️ Open in Google Maps", "mapHint": "Directions, taxi: show this address to the driver."},
    ad: {"back": "📣 Ad", "t": "Local deals", "hint": "Our partners near you. Tap an ad: the map appears at the top.", "see": "🗺️ Show on map", "route": "🧭 Directions", "home": "🏠 My home", "call": "📞 Call", "web": "🌐 Website", "cats": {"journal": "📰 Newspaper / magazine", "musique": "🎵 Music", "resto": "🍕 Pizzeria / restaurant", "bar": "🍺 Bar / pub", "horeca": "☕ Café / snack bar", "bricolage": "🔨 DIY / garden", "meubles": "🛋️ Furniture / decor", "courses": "🛒 Supermarket", "proxi": "🏪 Local shop", "bureau": "🏢 Offices", "social": "📱 Social media", "services": "🧰 Services", "autre": "📌 Other"}, "lbl": "Advertising", "mapT": "Map", "mapShow": "👆 Tap to show the map (Google Maps)"},
    nt: {"t": "🔔 Notifications", "hint": "Get an alert and the number on the icon when there is a message or something new.", "on": "🔔 Turn on notifications", "ok": "✓ Notifications on for this phone", "install": "iPhone: first add the app to your Home Screen, open it from the icon, then turn on notifications here.", "denied": "Notifications are blocked: turn them back on in your phone settings (Notifications → this app).", "err": "Notifications cannot be turned on on this phone."},
    men: {"today": "The cleaner comes today", "at": "expected arrival at", "q": "Are you happy with the cleaning?", "crit": "Criterion", "opts": ["😞 Poor", "😐 Fair", "🙂 Good", "⭐ Excellent"], "thanks": "Thank you for your rating!", "dl": "⬇️ Download my contract", "tomorrow": "The cleaner comes tomorrow", "noToday": "The cleaner is not coming today", "noTomorrow": "The cleaner is not coming tomorrow", "noWhy": "Technical problem or absence: the visit will be rescheduled."},
    mt: {"offL": "Not coming", "t": "Maintenance", "today": "Today", "tomorrow": "Tomorrow", "off": "not coming (technical problem or absence)", "none": "No visits planned in the next 7 days.", "rate": "Today’s cleaning", "m": {"menage": "🧹 Cleaner", "homme": "🧰 Handyman", "menuisier": "🔨 Carpenter", "electricien": "⚡ Electrician", "plombier": "🔧 Plumber", "chauffagiste": "🔥 Heating engineer", "macon": "🧱 Mason", "peintre": "🖌️ Painter", "serrurier": "🔑 Locksmith", "jardinier": "🌿 Gardener", "autre": "🛠️ Worker"}},
    dk: { t: '🔑 My digital key', on: 'Active', until: 'valid until', noEnd: 'no end date', left: (n) => (n <= 0 ? 'last day' : n === 1 ? '1 day left' : `${n} days left`) },
    cr: {"t": "WASTE INFO", "eve": "The evening before", "day": "On the day, early in the morning", "after": "after {h}", "before": "before {h}", "lieux": {"rue": "on the pavement", "soussol": "in the basement (bin room)", "garage": "in the garage", "autre": "see note"}, "today": "Today", "tomorrow": "Tomorrow"},
    loc: 'en-GB', door: 'My door code', since: 'since', app: 'Tenant app', welcome: 'Your rent, receipts, documents and waste collections — and report a problem, on your phone.', code: 'Your personal access code', codePh: 'e.g. K7PM2-QXA4H', enter: 'Enter', noCode: 'No code? Ask your property manager.', badCode: 'Unknown code. Check it or ask for a new code.', install: "Install the icon on my phone", iosHow: 'iPhone: tap Share, then “Add to Home Screen”.', andHow: 'Android: menu ⋮, then “Install app”.', logout: 'Sign out on this phone', title: 'My tenant space', hello: 'Hello', avis: 'Building notices', pay: 'My rent', restNow: 'Unpaid to date', upcoming: 'upcoming', allPaid: 'All paid to date ✓',
    docs: 'My file', dossierHint: 'Documents and proofs we have recorded for you (tap 👁 to view). A mistake or a missing document? Let us know.', errBtn: '⚠️ Report a mistake', recv: 'received on', proof: 'Proof', modes: { especes: 'in cash', virement: 'by bank transfer', cheque: 'by cheque', garantie: 'bank guarantee', autre: '' }, dt: { bail: 'Lease', identite: 'ID document', cns: 'Health insurance card (CNS)', caution: 'Deposit proof', loyer: 'Rent payment proof', assurance: 'Home insurance', revenus: 'Income', titre: 'Residence permit', autre: 'Document' }, coll: 'Waste collection', putOut: 'put out', truck: 'truck comes on', calAdd: '📅 Add collections to my calendar', signal: 'Report a problem', what: 'What is the problem?', whatPh: 'e.g. Water leaking under the kitchen sink since this morning', type: 'Type', types: { rep: '🔧 Repair / breakdown', menage: '🧹 Cleanliness', dossier: '📄 Mistake in my file / payments', autre: '📌 Other' },
    photos: 'Photos (up to 3)', tel: 'Phone to reach you (optional)', dispo: 'When are you available? (optional)', send: 'Send', sent: 'Thank you, your message has been sent. You will see here when it is handled.', mine: 'My reports',
    acc: '✅ A technician has accepted', st: { afaire: 'Received', planifie: 'Scheduled', fait: 'Done' }, lights: ['Coming up', 'Tomorrow', 'Today — urgent'], legend: 'Legend',
    months: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], monthsFull: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
    off: 'This space is no longer active. Please contact your property manager.', bad: 'Incomplete link. Open the link exactly as you received it.', personal: 'This link is personal: do not share it.', updated: 'Updated on',
    rgpdT: 'Your data protection (GDPR)',
    rgpd: (s) => `This space is managed by ${s.nom}${s.adresse ? ', ' + s.adresse + ' ' + s.ville : ''}, your landlord${ROLE() === 'sous' ? ' (main tenant)' : ''}. It only shows your own tenancy information (rent, lease, shared documents) so that you can consult it; legal basis: the performance of your tenancy agreement. Your data is encrypted: the key is only in your personal link, neither the host nor anyone else can read it. Messages you send can only be read by your property manager and are used only to handle your request. The space is deactivated at the end of your tenancy; tenancy data is kept for the lease period plus 10 years (accounting obligations). You can ask for access, correction or deletion of your data${s.email ? ' at ' + s.email : ' from your property manager'} and lodge a complaint with the CNPD (cnpd.public.lu). No advertising cookies, no tracking.`,
    quitTitle: 'Rent receipt (Quittance de loyer)', quitPart: 'Partial payment receipt', landlord: 'Main tenant (landlord)', tenant: 'Subtenant', period: (m, y) => `Period: ${m} ${y}`,
    quitText: (s, n, a, m, y) => `I, ${s}, ${QUAL('en')}, confirm having received from ${n} the sum of ${a} for the rent of ${m} ${y}.`, print: 'Print / save as PDF', close: 'Close',
  },
  es: {
    g: {"sub": "luego abre la app tocando el icono Locataires", "i1": "Abajo del todo, en la barra de Safari, toca los tres puntos ⋯ (o directamente el icono Compartir).", "i2": "Toca « Compartir ».", "i3": "Desplázate y toca « Añadir a pantalla de inicio ».", "i4": "Toca « Añadir » arriba a la derecha.", "done": "¡Listo! Para entrar en la app, toca el icono Locataires en tu pantalla.", "a1": "Arriba a la derecha de Chrome, toca los tres puntos ⋮.", "a2": "Toca « Instalar aplicación » (o « Añadir a pantalla de inicio »).", "a3": "Toca « Instalar ».", "safari": "En iPhone, abre esta página con Safari."},
    ui: {"share": "Compartir", "a2hs": "Añadir a pantalla de inicio", "add": "Añadir", "cancel": "Cancelar", "fav": "Añadir a favoritos", "find": "Buscar en la página", "newTab": "Nueva pestaña", "hist": "Historial", "ainstall": "Instalar aplicación", "ainstallBtn": "Instalar"},
    ins: {"iosS": ["En la barra de Safari abajo del todo (no en esta página), toca Compartir {S}. En iPhone recientes (iOS 26), toca primero los tres puntos ⋯ abajo a la derecha y luego « Compartir ».", "En la lista que se abre, desplázate y toca « Añadir a pantalla de inicio » ➕.", "Toca « Añadir » arriba a la derecha: el icono Locataires aparece en tu pantalla."], "iosC": ["Toca el icono Compartir {S} arriba a la derecha, en la barra de direcciones.", "Toca « Añadir a pantalla de inicio » y luego « Añadir »."], "and": ["Toca el menú ⋮ arriba a la derecha de Chrome.", "Toca « Instalar aplicación » o « Añadir a pantalla de inicio » y luego « Instalar »."], "app": "Estás en el navegador de otra app (Facebook, Instagram…). Abre primero este enlace en Safari o Chrome: menú ⋯ → « Abrir en el navegador ».", "tip": "¿No aparece « Añadir a pantalla de inicio »? Al final de la lista toca « Editar acciones » y añádelo. En navegación privada, abre una pestaña normal.", "copy": "Copiar el enlace"},
    hr: {"gate": "Antes de usar la app, lee las normas de la casa y acéptalas. Es obligatorio, una sola vez (y de nuevo si las normas cambian).", "changed": "Las normas han cambiado: léelas y acéptalas de nuevo.", "R": ["Silencio: nada de ruido entre las 22 h y las 7 h, ni los domingos y festivos; música y llamadas a volumen moderado.", "Limpieza: cocina, baño y zonas comunes limpias después de cada uso; platos lavados y guardados el mismo día.", "Desagües: nada de pelos, restos de comida, aceite ni toallitas en fregaderos, duchas e inodoros.", "Basura: separar según las normas y sacar los contenedores el día correcto (ver « Recogida de basura »).", "Tabaco: está prohibido fumar o vapear en el interior.", "Visitas: no alojar a otra persona ni subarrendar sin acuerdo escrito del administrador.", "Seguridad: cerrar la puerta de entrada, no dar nunca llaves ni códigos, no dejar nada en los pasillos, nada de estufas portátiles ni bombonas de gas.", "Energía: cerrar las ventanas con la calefacción encendida, apagar luces y aparatos innecesarios.", "Problemas: avisar enseguida de cualquier daño o avería desde la app.", "Respeto: nada de insultos, amenazas ni discriminación. Los mensajes de la casa los lee el administrador, que puede intervenir."], "rulesT": "Normas de la casa", "rulesExtra": "Normas propias de tu edificio", "rulesAccept": "✓ He leído y acepto las normas", "rulesOk": "Normas aceptadas el", "board": "Chat de la casa", "boardHint": "Mini-chat entre los habitantes de tu vivienda. El administrador también lee los mensajes para evitar conflictos: sé cortés.", "boardPh": "Tu mensaje…", "boardEmpty": "Todavía no hay mensajes. ¡Escribe el primero!", "boardFirst": "Para escribir, acepta primero las normas de la casa.", "mgr": "Administrador", "refresh": "↻ Actualizar", "rgpd2": "Si el chat de la casa está activado, lo que escribes es visible para los demás habitantes de tu vivienda y para el administrador (prevención de conflictos, interés legítimo); los mensajes están cifrados y se borran automáticamente a los 90 días. Tu aceptación de las normas se registra con su fecha."},
    rc: { btn: '📄 Imprimir resumen de alquileres pagados', title: 'Resumen de alquileres pagados', cols: ['Mes', 'Alquiler', 'Pagado', 'Fecha de pago'], total: 'Total', partial: 'pago parcial', paidN: (n) => `${n} ${n > 1 ? 'meses pagados' : 'mes pagado'}`,
      text: (s, n, a, f, to) => `El/la abajo firmante, ${s}, ${QUAL('es')}, declara haber recibido de ${n} las cantidades detalladas arriba, por un total de ${a}, en concepto de alquiler de ${f} a ${to}, y otorga el presente recibo.` },
    more: (n) => `Ver las ${n} siguientes`,
    bn: { meObj: 'ti', insteadMe: (w, c) => `🙋 Lo hiciste tú en lugar de ${w}: ${c}`, forgotMsg: (n, c) => `⚠️ Turno olvidado: ${n} (${c})`, insteadMsg: (n, w, c) => `🙋 ${n} lo hizo en lugar de ${w}: ${c}`, instead: '🙋 Lo hice yo en su lugar', catch: 'recuperación', board: '🏆 Clasificación del año', owe: (n) => `🔁 ${n} por recuperar`, you: 'Te toca a ti', tonight: 'Esta noche', morning: 'Esta mañana', done: '✅ Hecho', cant: '🔁 No puedo', take: '🙋 Lo hago yo', me: 'tú', turn: 'turno de', doneBy: 'hecho por',
      doneMsg: (n, c) => `✅ ${n} ha sacado: ${c}`, cantMsg: (n, c) => `🔁 ${n} no puede sacar: ${c} — ¿quién lo hace?`, takeMsg: (n, c) => `🙋 ${n} se encarga: ${c}`, ask: (n, c) => `${n} no puede (${c}). ¿Puedes hacerlo?` },
    ed: {"t": "Estado de la vivienda", "hint": "Las fotos de tu vivienda a tu llegada, estancia por estancia (toca para ampliar).", "none": "aún sin foto", "rooms": {"sdb": "🛁 Baño", "cuisine": "🍳 Cocina", "chambre": "🛏️ Habitación", "cave": "📦 Trastero", "buanderie": "🧺 Lavandería", "parking": "🚗 Aparcamiento"}, "out": "🚪 Cuando me vaya: mis fotos de salida", "outHint": "El día de tu salida, haz una foto de cada estancia y envíalas: las comparamos con las de tu llegada.", "cam": "📷 Foto", "gal": "🖼️ Galería", "send": "Enviar mis fotos de salida", "sent": "✓ enviada el", "ok": "¡Gracias! Tus fotos de salida se han enviado.", "pick": "Haz al menos una foto.", "map": "🗺️ Abrir en Google Maps", "mapHint": "Ruta, taxi: enséñale esta dirección al conductor."},
    ad: {"back": "📣 Publicidad", "t": "Ofertas del barrio", "hint": "Nuestros socios cerca de ti. Toca un anuncio: el mapa aparece arriba.", "see": "🗺️ Ver en el mapa", "route": "🧭 Ruta", "home": "🏠 Mi vivienda", "call": "📞 Llamar", "web": "🌐 Web", "cats": {"journal": "📰 Periódico / revista", "musique": "🎵 Música", "resto": "🍕 Pizzería / restaurante", "bar": "🍺 Bar / pub", "horeca": "☕ Cafetería / snack", "bricolage": "🔨 Bricolaje / jardín", "meubles": "🛋️ Muebles / decoración", "courses": "🛒 Supermercado", "proxi": "🏪 Comercio de proximidad", "bureau": "🏢 Oficinas", "social": "📱 Redes sociales", "services": "🧰 Servicios", "autre": "📌 Otro"}, "lbl": "Publicidad", "mapT": "Mapa", "mapShow": "👆 Toca para ver el mapa (Google Maps)"},
    nt: {"t": "🔔 Notificaciones", "hint": "Recibe un aviso y el número en el icono cuando haya un mensaje o una novedad.", "on": "🔔 Activar las notificaciones", "ok": "✓ Notificaciones activas en este móvil", "install": "iPhone: primero añade la app a la pantalla de inicio, ábrela desde el icono y activa aquí las notificaciones.", "denied": "Las notificaciones están bloqueadas: vuelve a activarlas en los ajustes del móvil (Notificaciones → esta app).", "err": "No se pueden activar las notificaciones en este móvil."},
    men: {"today": "Hoy pasa la señora de la limpieza", "at": "llegada prevista a las", "q": "¿Estás satisfecho con la limpieza?", "crit": "Criterio", "opts": ["😞 Deficiente", "😐 Suficiente", "🙂 Bueno", "⭐ Excelente"], "thanks": "¡Gracias por tu valoración!", "dl": "⬇️ Descargar mi contrato", "tomorrow": "Mañana pasa la señora de la limpieza", "noToday": "Hoy la señora de la limpieza no pasa", "noTomorrow": "Mañana la señora de la limpieza no pasa", "noWhy": "Problema técnico o ausencia: la visita se reprogramará."},
    mt: {"offL": "No pasa", "t": "Mantenimiento", "today": "Hoy", "tomorrow": "Mañana", "off": "no pasa (problema técnico o ausencia)", "none": "Ninguna visita prevista en los próximos 7 días.", "rate": "La limpieza de hoy", "m": {"menage": "🧹 Limpiadora", "homme": "🧰 Manitas", "menuisier": "🔨 Carpintero", "electricien": "⚡ Electricista", "plombier": "🔧 Fontanero", "chauffagiste": "🔥 Técnico de calefacción", "macon": "🧱 Albañil", "peintre": "🖌️ Pintor", "serrurier": "🔑 Cerrajero", "jardinier": "🌿 Jardinero", "autre": "🛠️ Operario"}},
    dk: { t: '🔑 Mi llave digital', on: 'Activa', until: 'válida hasta el', noEnd: 'sin fecha de fin', left: (n) => (n <= 0 ? 'último día' : n === 1 ? 'queda 1 día' : `quedan ${n} días`) },
    cr: {"t": "INFO RESIDUOS", "eve": "La noche anterior", "day": "El mismo día, temprano por la mañana", "after": "después de las {h}", "before": "antes de las {h}", "lieux": {"rue": "en la acera", "soussol": "en el sótano (cuarto de basuras)", "garage": "en el garaje", "autre": "ver la nota"}, "today": "Hoy", "tomorrow": "Mañana"},
    loc: 'es-ES', door: 'Código de mi puerta', since: 'desde el', app: 'App de inquilinos', welcome: 'Tus alquileres, recibos, documentos y recogida de basura — y avisar de un problema, desde tu móvil.', code: 'Tu código de acceso personal', codePh: 'ej. K7PM2-QXA4H', enter: 'Entrar', noCode: '¿No tienes código? Pídeselo a tu administrador.', badCode: 'Código desconocido. Compruébalo o pide un código nuevo.', install: 'Instalar el icono en mi móvil', iosHow: 'iPhone: toca Compartir y luego « Añadir a pantalla de inicio ».', andHow: 'Android: menú ⋮ y luego « Instalar aplicación ».', logout: 'Cerrar sesión en este móvil', title: 'Mi espacio de inquilino', hello: 'Hola', avis: 'Avisos del edificio', pay: 'Mis alquileres', restNow: 'Pendiente a día de hoy', upcoming: 'por vencer', allPaid: 'Todo pagado a día de hoy ✓',
    docs: 'Mi expediente', dossierHint: 'Documentos y justificantes que hemos registrado para ti (toca 👁 para verlos). ¿Un error o falta un documento? Dínoslo.', errBtn: '⚠️ Avisar de un error', recv: 'recibida el', proof: 'Justificante', modes: { especes: 'en mano (efectivo)', virement: 'por transferencia', cheque: 'con cheque', garantie: 'aval bancario', autre: '' }, dt: { bail: 'Contrato de alquiler', identite: 'Documento de identidad', cns: 'Tarjeta sanitaria (CNS)', caution: 'Justificante de la fianza', loyer: 'Justificante de pago del alquiler', assurance: 'Seguro de hogar', revenus: 'Ingresos', titre: 'Permiso de residencia', autre: 'Documento' }, coll: 'Recogida de basura', putOut: 'sacar', truck: 'pasa el camión el', calAdd: '📅 Añadir las recogidas a mi calendario', signal: 'Avisar de un problema', what: '¿Qué problema hay?', whatPh: 'ej. Fuga de agua bajo el fregadero de la cocina desde esta mañana', type: 'Tipo', types: { rep: '🔧 Reparación / avería', menage: '🧹 Limpieza', dossier: '📄 Error en mi expediente / mis pagos', autre: '📌 Otro' },
    photos: 'Fotos (máximo 3)', tel: 'Teléfono de contacto (opcional)', dispo: '¿Cuándo estás disponible? (opcional)', send: 'Enviar', sent: 'Gracias, tu mensaje se ha enviado. Aquí verás cuándo se atiende.', mine: 'Mis avisos',
    acc: '✅ Un técnico ha aceptado', st: { afaire: 'Recibido', planifie: 'Programado', fait: 'Terminado' }, lights: ['Próximamente', 'Mañana', 'Hoy — urgente'], legend: 'Leyenda',
    months: ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'], monthsFull: ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'],
    off: 'Este espacio ya no está activo. Contacta con tu administrador.', bad: 'Enlace incompleto. Ábrelo exactamente como lo recibiste.', personal: 'Este enlace es personal: no lo compartas.', updated: 'Actualizado el',
    rgpdT: 'Protección de tus datos (RGPD)',
    rgpd: (s) => `Este espacio lo gestiona ${s.nom}${s.adresse ? ', ' + s.adresse + ' ' + s.ville : ''}, tu arrendador${ROLE() === 'sous' ? ' (arrendatario principal)' : ''}. Solo muestra tu propia información de alquiler (alquileres, contrato, documentos compartidos) para que puedas consultarla; base jurídica: la ejecución de tu contrato de alquiler. Tus datos están cifrados: la clave solo está en tu enlace personal; ni el proveedor de alojamiento ni nadie más puede leerlos. Los mensajes que envías solo los puede leer tu administrador y sirven únicamente para tramitar tu solicitud. El espacio se desactiva al final del alquiler; los datos del alquiler se conservan durante el contrato más 10 años (obligaciones contables). Puedes solicitar el acceso, la rectificación o la supresión de tus datos${s.email ? ' a ' + s.email : ' a tu administrador'} y presentar una reclamación ante la CNPD (cnpd.public.lu). Sin cookies publicitarias ni seguimiento.`,
    quitTitle: 'Recibo de alquiler', quitPart: 'Recibo de pago parcial', landlord: 'Arrendatario principal (arrendador)', tenant: 'Subarrendatario', period: (m, y) => `Periodo: ${m} ${y}`,
    quitText: (s, n, a, m, y) => `El/la abajo firmante, ${s}, ${QUAL('es')}, declara haber recibido de ${n} la cantidad de ${a} en concepto del alquiler de ${m} ${y}, y le otorga el presente recibo.`, print: 'Imprimir / guardar en PDF', close: 'Cerrar',
  },
};
const pick = (d) => { try { const s = localStorage.getItem('espLang'); if (L[s]) return s; } catch {} if (d && L[d.lang]) return d.lang; const n = (navigator.language || 'fr').slice(0, 2); return L[n] ? n : 'fr'; };
let data = null, lang = 'fr', sentOk = false;
let mapOn = false; // 🗺️ Google Maps chargé seulement après un toucher du locataire
// mon icône (comme sur WhatsApp) : choisie ici, visible chez le gestionnaire
// 🧾 qui est le bailleur de ce locataire (donné par sa centrale) : bailleur principal (sous-location), propriétaire, ou gérance / agence
const ROLE = () => ((data && data.societe && data.societe.role) || 'sous');
const QL = {
  sous: { fr: 'locataire principal et bailleur', it: 'locatario principale e locatore', de: 'Hauptmieter und Vermieter', pt: 'arrendatário principal e senhorio', en: 'main tenant and landlord', es: 'arrendatario principal y arrendador' },
  proprio: { fr: 'propriétaire et bailleur', it: 'proprietario e locatore', de: 'Eigentümer und Vermieter', pt: 'proprietário e senhorio', en: 'owner and landlord', es: 'propietario y arrendador' },
  gest: { fr: 'agissant pour le compte du bailleur', it: 'che agisce per conto del locatore', de: 'handelnd im Namen des Vermieters', pt: 'agindo por conta do senhorio', en: 'acting on behalf of the landlord', es: 'actuando por cuenta del arrendador' },
};
const QUAL = (lg) => (QL[ROLE()] || QL.sous)[lg] || QL.sous[lg];
const LL2 = { fr: ['Bailleur', 'Locataire'], it: ['Locatore', 'Inquilino'], de: ['Vermieter', 'Mieter'], pt: ['Senhorio', 'Inquilino'], en: ['Landlord', 'Tenant'], es: ['Arrendador', 'Inquilino'] };
const MY_ICONS = ['😀', '😊', '😎', '🍎', '🍓', '🍌', '⚽', '🏀', '🎾', '🐶', '🐱', '🦊', '🍰', '🍩', '🍫']; // 3 faccine, 3 frutta, 3 sport, 3 animali, 3 dolci (regola del titolare)
const ICT = { fr: 'Mon icône', it: 'La mia icona', de: 'Mein Symbol', en: 'My icon', pt: 'O meu ícone', es: 'Mi icono' };
const TFT = {
  fr: { lock: 'Vos données sont chiffrées et visibles uniquement par votre gestionnaire.', out: 'Se déconnecter', call: 'Appeler' },
  it: { lock: 'I tuoi dati sono cifrati e visibili solo al tuo gestore.', out: 'Esci', call: 'Chiama' },
  de: { lock: 'Ihre Daten sind verschlüsselt und nur für Ihre Verwaltung sichtbar.', out: 'Abmelden', call: 'Anrufen' },
  en: { lock: 'Your data is encrypted and visible only to your property manager.', out: 'Log out', call: 'Call' },
  pt: { lock: 'Os seus dados são cifrados e visíveis apenas pelo seu gestor.', out: 'Terminar sessão', call: 'Ligar' },
  es: { lock: 'Tus datos están cifrados y solo los ve tu gestor.', out: 'Cerrar sesión', call: 'Llamar' },
};
// 🔐 garantie locative (caution) sur le récapitulatif des loyers payés : qui la détient, combien, quand, comment
const GAR = {
  fr: { as: "Assurance habitation", asCh: "Le bailleur ne l’impose pas, mais recommande vivement au locataire d’assurer ses affaires et sa responsabilité civile (assurance habitation).", asHome: "Pour ce logement, l’assurance habitation du locataire (risques locatifs et responsabilité civile) est indispensable : en pratique, elle est obligatoire.", t: 'Garantie locative', ct: 'Loyer tout compris', cx: 'Le loyer comprend toutes les charges : électricité, chauffage, internet et enlèvement des déchets. Le locataire ne paie aucune charge en plus du loyer.', txt: (n, m) => `${n} détient la garantie locative (caution) de ${m}`, on: (d) => `reçue le ${d}`, m: { especes: 'en espèces', virement: 'par virement', cheque: 'par chèque', garantie: 'garantie bancaire', autre: 'autre' } },
  it: { as: "Assicurazione casa", asCh: "Il locatore non la impone, ma consiglia vivamente all’inquilino di assicurare i propri beni e la responsabilità civile (assicurazione casa).", asHome: "Per questo alloggio l’assicurazione casa dell’inquilino (rischi locativi e responsabilità civile) è indispensabile: in pratica è obbligatoria.", t: 'Garanzia locativa', ct: 'Affitto tutto compreso', cx: "L'affitto comprende tutte le spese: elettricità, riscaldamento, internet e raccolta dei rifiuti. L'inquilino non paga alcuna spesa oltre all'affitto.", txt: (n, m) => `${n} detiene la garanzia locativa (cauzione) di ${m}`, on: (d) => `ricevuta il ${d}`, m: { especes: 'in contanti', virement: 'con bonifico', cheque: 'con assegno', garantie: 'garanzia bancaria', autre: 'altro' } },
  de: { as: "Hausratversicherung", asCh: "Der Vermieter schreibt sie nicht vor, empfiehlt dem Mieter aber dringend, sein Hab und Gut und seine Haftpflicht zu versichern (Hausrat- und Haftpflichtversicherung).", asHome: "Für diese Wohnung ist die Versicherung des Mieters (Mietrisiken und Haftpflicht) unverzichtbar: in der Praxis ist sie Pflicht.", t: 'Mietkaution', ct: 'Miete inklusive aller Nebenkosten', cx: 'Die Miete umfasst alle Nebenkosten: Strom, Heizung, Internet und Müllabfuhr. Der Mieter zahlt keine Kosten zusätzlich zur Miete.', txt: (n, m) => `${n} verwahrt die Mietkaution von ${m}`, on: (d) => `erhalten am ${d}`, m: { especes: 'bar', virement: 'per Überweisung', cheque: 'per Scheck', garantie: 'Bankgarantie', autre: 'sonstiges' } },
  en: { as: "Home insurance", asCh: "The landlord does not require it, but strongly recommends that the tenant insure their belongings and civil liability (home insurance).", asHome: "For this home, the tenant’s insurance (tenant’s risks and civil liability) is essential: in practice, it is compulsory.", t: 'Rental deposit', ct: 'All-inclusive rent', cx: 'The rent includes all charges: electricity, heating, internet and waste collection. The tenant pays no charges on top of the rent.', txt: (n, m) => `${n} holds the rental deposit of ${m}`, on: (d) => `received on ${d}`, m: { especes: 'in cash', virement: 'by bank transfer', cheque: 'by cheque', garantie: 'bank guarantee', autre: 'other' } },
  pt: { as: "Seguro de habitação", asCh: "O senhorio não o impõe, mas recomenda vivamente ao inquilino que segure os seus bens e a sua responsabilidade civil (seguro de habitação).", asHome: "Para esta habitação, o seguro do inquilino (riscos locativos e responsabilidade civil) é indispensável: na prática, é obrigatório.", t: 'Garantia de arrendamento', ct: 'Renda com tudo incluído', cx: 'A renda inclui todos os encargos: eletricidade, aquecimento, internet e recolha do lixo. O inquilino não paga nenhum encargo além da renda.', txt: (n, m) => `${n} detém a garantia de arrendamento (caução) de ${m}`, on: (d) => `recebida em ${d}`, m: { especes: 'em numerário', virement: 'por transferência', cheque: 'por cheque', garantie: 'garantia bancária', autre: 'outro' } },
  es: { as: "Seguro de hogar", asCh: "El arrendador no lo impone, pero recomienda encarecidamente al inquilino asegurar sus bienes y su responsabilidad civil (seguro de hogar).", asHome: "Para esta vivienda, el seguro del inquilino (riesgos locativos y responsabilidad civil) es imprescindible: en la práctica, es obligatorio.", t: 'Fianza de alquiler', ct: 'Alquiler todo incluido', cx: 'El alquiler incluye todos los gastos: electricidad, calefacción, internet y recogida de basuras. El inquilino no paga ningún gasto además del alquiler.', txt: (n, m) => `${n} tiene la fianza de alquiler de ${m}`, on: (d) => `recibida el ${d}`, m: { especes: 'en efectivo', virement: 'por transferencia', cheque: 'por cheque', garantie: 'garantía bancaria', autre: 'otro' } },
};
// « Se déconnecter » : on demande d'abord (fenêtre dans la page)
const OUTQ = { fr: ['Voulez-vous vraiment vous déconnecter de l’app ?', 'Oui, me déconnecter', 'Annuler'], it: ['Vuoi davvero uscire dall’app?', 'Sì, esci', 'Annulla'], de: ['Möchten Sie sich wirklich von der App abmelden?', 'Ja, abmelden', 'Abbrechen'], en: ['Do you really want to log out of the app?', 'Yes, log out', 'Cancel'], pt: ['Quer mesmo terminar a sessão da app?', 'Sim, terminar sessão', 'Cancelar'], es: ['¿Seguro que quieres cerrar la sesión de la app?', 'Sí, cerrar sesión', 'Cancelar'] };
const SETT = {
  fr: { me: 'Mes données', meHint: 'Une erreur ? Dites-le à votre gestionnaire (🛠️ Signaler un problème).', t: 'Mon profil', ph: 'Ma photo', pick: '📷 Choisir une photo', del: 'Retirer', hint: 'Elle apparaît chez votre gestionnaire, à côté de votre nom.', ok: 'Photo envoyée ✓' },
  it: { me: 'I miei dati', meHint: 'Un errore? Dillo al tuo gestore (🛠️ Segnala un problema).', t: 'Il mio profilo', ph: 'La mia foto', pick: '📷 Scegli una foto', del: 'Togli', hint: 'Appare al tuo gestore, accanto al tuo nome.', ok: 'Foto inviata ✓' },
  de: { me: 'Meine Daten', meHint: 'Ein Fehler? Sagen Sie es Ihrer Verwaltung (🛠️ Problem melden).', t: 'Mein Profil', ph: 'Mein Foto', pick: '📷 Foto wählen', del: 'Entfernen', hint: 'Es erscheint bei Ihrer Verwaltung neben Ihrem Namen.', ok: 'Foto gesendet ✓' },
  en: { me: 'My details', meHint: 'A mistake? Tell your manager (🛠️ Report a problem).', t: 'My profile', ph: 'My photo', pick: '📷 Choose a photo', del: 'Remove', hint: 'It shows up for your manager, next to your name.', ok: 'Photo sent ✓' },
  pt: { me: 'Os meus dados', meHint: 'Um erro? Diga ao seu gestor (🛠️ Comunicar um problema).', t: 'O meu perfil', ph: 'A minha foto', pick: '📷 Escolher uma foto', del: 'Retirar', hint: 'Aparece ao seu gestor, ao lado do seu nome.', ok: 'Foto enviada ✓' },
  es: { me: 'Mis datos', meHint: '¿Un error? Díselo a tu administrador (🛠️ Avisar de un problema).', t: 'Mi perfil', ph: 'Mi foto', pick: '📷 Elegir una foto', del: 'Quitar', hint: 'Aparece a tu administrador, junto a tu nombre.', ok: 'Foto enviada ✓' },
};
let icOpen = false, icMine = '', phMine = null;
async function sendOwner(o) { if (data && data.signalKey) await fetch(`${API}/api/esp/${id}/signal?app=esp`, { method: 'POST', body: await sealForOwner(data.signalKey, { espace: id, t: new Date().toISOString(), ...o }) }); }
const T = () => L[lang];
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
// logo du gestionnaire ; sans logo : son initiale dans un rond (jamais le logo d'un autre)
// page d'entrée : nom + logo du dernier gestionnaire ouvert sur ce téléphone (rien la première fois)
const brandSaved = () => { let bd = null; try { bd = JSON.parse(localStorage.getItem('espBrand') || 'null'); } catch { /* rien */ } return bd && bd.nom ? `<span class="brandx">${socLogoHtml(bd)}<b>${esc(bd.nom)}</b></span>` : '<span></span>'; };
const socLogoHtml = (s) => { const lg = (s && s.logo) || (/nobis/i.test((s && s.nom) || '') ? '/ares/icons/nobis-logo.png' : ''); return lg ? `<img class="top-logo" src="${esc(lg)}" alt="" width="76" height="32">` : `<span class="top-ini" aria-hidden="true">${esc(String((s && s.nom) || '?').trim().charAt(0).toUpperCase())}</span>`; };
const iso = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const today = iso(new Date());
const addDays = (s, n) => { const d = new Date(s + 'T00:00:00'); d.setDate(d.getDate() + n); return iso(d); };
const fmt = (s) => (s ? new Date(s.slice(0, 10) + 'T00:00:00').toLocaleDateString(T().loc, { day: 'numeric', month: 'long', year: 'numeric' }) : '');
const day = (s) => new Date(s + 'T00:00:00').toLocaleDateString(T().loc, { weekday: 'long', day: 'numeric', month: 'long' });
const money = (n) => new Intl.NumberFormat(T().loc, { style: 'currency', currency: 'EUR' }).format(n || 0);
// 🟢 fixe : plus tard · 🟡 clignote : demain · 🔴 clignote : aujourd'hui (urgent)
const lightOf = (d) => (d <= today ? 'red' : d <= addDays(today, 1) ? 'yellow' : 'green');
const BIN_COLORS = { residuel: '#6b7280', organique: '#92400e', papier: '#2563eb', verre: '#15803d', valorlux: '#0891b2', encombrants: '#7c3aed', autre: '#9a958a' };
const CATS = {
  fr: { residuel: 'Déchets résiduels', organique: 'Biodéchets', papier: 'Papier / carton', verre: 'Verre', valorlux: 'Valorlux (sac bleu)', encombrants: 'Encombrants', autre: 'Autre' },
  it: { residuel: 'Indifferenziato', organique: 'Organico / umido', papier: 'Carta / cartone', verre: 'Vetro', valorlux: 'Valorlux (sacco blu)', encombrants: 'Ingombranti', autre: 'Altro' },
  de: { residuel: 'Restmüll', organique: 'Biomüll', papier: 'Papier & Karton', verre: 'Glas', valorlux: 'Valorlux (blauer Sack)', encombrants: 'Sperrmüll', autre: 'Sonstiges' },
  pt: { residuel: 'Lixo indiferenciado', organique: 'Orgânicos', papier: 'Papel / cartão', verre: 'Vidro', valorlux: 'Valorlux (saco azul)', encombrants: 'Monstros', autre: 'Outro' },
  es: { residuel: 'Resto / no reciclable', organique: 'Orgánico', papier: 'Papel / cartón', verre: 'Vidrio', valorlux: 'Valorlux (bolsa azul)', encombrants: 'Voluminosos', autre: 'Otro' },
  en: { residuel: 'Residual waste', organique: 'Organic waste', papier: 'Paper / cardboard', verre: 'Glass', valorlux: 'Valorlux (blue bag)', encombrants: 'Bulky waste', autre: 'Other' },
};

// « ℹ️ Info déchets » : ce qui va dans chaque poubelle
const CATS_EX = {
  fr: { residuel: 'tout ce qui ne se recycle pas : couches, sacs sales, poussière, vaisselle cassée…', organique: 'restes de repas, épluchures, marc de café, sachets de thé…', papier: 'journaux, cartons pliés, emballages en papier…', verre: 'bouteilles et bocaux en verre, sans bouchon', valorlux: 'bouteilles et flacons en plastique, canettes, boîtes de conserve, cartons de boissons', encombrants: 'gros objets : meubles, matelas… (sur rendez-vous)' },
  it: { residuel: 'tutto ciò che non si ricicla: pannolini, sacchetti sporchi, polvere, stoviglie rotte…', organique: 'avanzi di cibo, bucce, fondi di caffè, bustine di tè…', papier: 'giornali, cartoni piegati, imballaggi di carta…', verre: 'bottiglie e barattoli di vetro, senza tappo', valorlux: 'bottiglie e flaconi di plastica, lattine, scatolette, cartoni delle bevande', encombrants: 'oggetti grandi: mobili, materassi… (su appuntamento)' },
  de: { residuel: 'alles, was nicht recycelt wird: Windeln, schmutzige Tüten, Staub, zerbrochenes Geschirr…', organique: 'Essensreste, Schalen, Kaffeesatz, Teebeutel…', papier: 'Zeitungen, gefaltete Kartons, Papierverpackungen…', verre: 'Glasflaschen und Gläser, ohne Deckel', valorlux: 'Plastikflaschen, Dosen, Konservendosen, Getränkekartons', encombrants: 'große Gegenstände: Möbel, Matratzen… (nach Termin)' },
  pt: { residuel: 'tudo o que não se recicla: fraldas, sacos sujos, pó, louça partida…', organique: 'restos de comida, cascas, borras de café, saquetas de chá…', papier: 'jornais, cartões dobrados, embalagens de papel…', verre: 'garrafas e frascos de vidro, sem tampa', valorlux: 'garrafas e frascos de plástico, latas, conservas, pacotes de bebidas', encombrants: 'objetos grandes: móveis, colchões… (por marcação)' },
  es: { residuel: 'todo lo que no se recicla: pañales, bolsas sucias, polvo, vajilla rota…', organique: 'restos de comida, mondas, posos de café, bolsitas de té…', papier: 'periódicos, cartones plegados, envases de papel…', verre: 'botellas y tarros de vidrio, sin tapón', valorlux: 'botellas y envases de plástico, latas, conservas, briks de bebidas', encombrants: 'objetos grandes: muebles, colchones… (con cita)' },
  en: { residuel: 'everything that is not recycled: nappies, dirty bags, dust, broken dishes…', organique: 'food leftovers, peelings, coffee grounds, tea bags…', papier: 'newspapers, folded boxes, paper packaging…', verre: 'glass bottles and jars, without lids', valorlux: 'plastic bottles, cans, tins, drink cartons', encombrants: 'big items: furniture, mattresses… (by appointment)' },
};
// le nom du calendrier de la commune (« Déchets alimentaires ») quand le type n'est pas reconnu
const exKey = (cat, name) => (CATS_EX.fr[cat] ? cat : /alim|bio|organ|food|lebensm|umido|orgân|orgán/i.test(name || '') ? 'organique' : /rési|rest|indiff/i.test(name || '') ? 'residuel' : '');

// Dossier : documents enregistrés par le gestionnaire (libellé traduit selon le type) + aperçu
const FR_DEF = new Set(['Contrat de bail', "Pièce d'identité", 'Carte CNS', 'Preuve de la caution', 'Preuve de paiement du loyer', 'Attestation assurance habitation', 'Fiches de salaire / revenus', 'Titre de séjour', 'Autre document']);
const proofOf = (k, pay) => ((data && data.docs) || []).find((x) => x.dtype === k && (!pay || x.pay === pay));
function docSub(x) {
  const t = T(), parts = [];
  if (x.pay) { const [y, m] = x.pay.split('-').map(Number); parts.push(t.monthsFull[m - 1] + ' ' + y); } else if (t.dt[x.dtype] && x.label && !FR_DEF.has(x.label)) parts.push(x.label);
  parts.push(fmt(x.date));
  return parts.join(' · ');
}
function preview(doc, url, keep) {
  const t = T();
  const el = document.createElement('div');
  el.className = 'pv';
  el.innerHTML = `<div class="pv-bar"><b>${esc(t.dt[doc.dtype] || doc.label)}</b><a class="btn sm sec" href="${url}" download="${esc(doc.label || 'document')}">⬇</a><button class="btn sm" data-pv-close="1">✕ ${esc(t.close)}</button></div>${/^image\//.test(doc.mime || '') ? `<img src="${url}" alt="">` : `<iframe src="${url}" title="${esc(doc.label)}"></iframe>`}`;
  el.addEventListener('click', (e) => { if (e.target.closest('[data-pv-close]')) { el.remove(); if (!keep) URL.revokeObjectURL(url); } });
  document.body.append(el);
}
// Guide d'installation selon le téléphone et le navigateur (Apple/Google exigent un geste de l'utilisateur)
const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone;
const UA = navigator.userAgent;
const IS_IOS = /iPhone|iPad|iPod/.test(UA) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const IN_APP = /FBAN|FBAV|FB_IAB|Instagram|Line\/|Snapchat|musical_ly|TikTok|LinkedInApp|GSA\//.test(UA);
// ℹ️ Infos : « ▶ Mettre l'icône sur l'écran » (le même dessin animé que dans le guide)
const IA_T = { fr: 'Mettre l’icône sur l’écran', it: 'Mettere l’icona sullo schermo', de: 'Symbol auf den Bildschirm legen', pt: 'Pôr o ícone no ecrã', en: 'Put the icon on your screen', es: 'Poner el icono en la pantalla' };
const IA_BTN = { fr: '▶ Voir comment (animation)', it: '▶ Guarda come (animazione)', de: '▶ So geht’s (Animation)', pt: '▶ Ver como (animação)', en: '▶ See how (animation)', es: '▶ Ver cómo (animación)' };
function installCard(t) {
  if (isStandalone()) return '';
  return `<button class="install-big" data-guide="1"><span class="ph">📱</span><span class="tx"><b>${esc(t.install)}</b><small>${esc(t.g.sub)}</small></span><span class="go">›</span></button>`;
}
// Maquettes simplifiées de l'écran (libellés dans la langue du téléphone), l'endroit à toucher en surbrillance
const HI = (x) => `<span class="hi">${x}</span>`;
const ICON = () => `<img src="${esc((data && data.societe && data.societe.logo) || (data && /nobis/i.test((data.societe || {}).nom || '') ? '/ares/icons/ares-192.png' : '/ares/icons/lux-192.png'))}" alt="">`; // le logo de SON gestionnaire
const MK = {
  bar: () => `<div class="gmk"><div class="mk-page"></div><div class="mk-bar"><span>‹</span><span class="mk-url">luxinterventions.com</span>${HI('⋯')}</div></div>`,
  menu: (items, h) => `<div class="gmk mk-sheet">${items.map((x, i) => `<div class="mk-row${i === h ? ' hi-row' : ''}">${esc(x)}</div>`).join('')}</div>`,
  dlg: (u) => `<div class="gmk"><div class="mk-top"><span>${esc(u.cancel)}</span>${HI(esc(u.add))}</div><div class="mk-dlg">${ICON()}<div><b>Locataires</b><small>luxinterventions.com</small></div></div></div>`,
  home: () => `<div class="gmk mk-home">${'<i></i>'.repeat(6)}<span class="hi-app">${ICON()}<small>Locataires</small></span><i></i></div>`,
  chrome: () => `<div class="gmk"><div class="mk-bar"><span class="mk-url">luxinterventions.com</span>${HI('⋮')}</div><div class="mk-page"></div></div>`,
  adlg: (u) => `<div class="gmk mk-adlg">${ICON()}<b>Locataires</b><div class="mk-btns"><span>${esc(u.cancel)}</span>${HI(esc(u.ainstallBtn))}</div></div>`,
};
let guideTab = IS_IOS ? 'ios' : 'and';
function renderGuide() {
  let el = document.getElementById('guide');
  if (!el) {
    el = document.createElement('div');
    el.id = 'guide';
    el.addEventListener('click', async (e) => {
      if (e.target.closest('[data-gclose]')) { el.remove(); return; }
      const lb = e.target.closest('[data-glang]');
      if (lb) { lang = lb.dataset.glang; try { localStorage.setItem('espLang', lang); } catch {} render(); return renderGuide(); }
      const tb = e.target.closest('[data-gtab]');
      if (tb) { guideTab = tb.dataset.gtab; return renderGuide(); }
      const cl = e.target.closest('[data-copylink]');
      if (cl) { try { await navigator.clipboard.writeText(location.origin + '/centrallocataires.html'); cl.textContent = '✓'; } catch { prompt('', location.origin + '/centrallocataires.html'); } }
    });
    document.body.append(el);
  }
  const t = T(), g = t.g, u = t.ui;
  const steps = guideTab === 'ios'
    ? [[g.i1, MK.bar()], [g.i2, MK.menu(['⬆  ' + u.share, '☆  ' + u.fav, '＋  ' + u.newTab], 0)], [g.i3, MK.menu(['☆  ' + u.fav, '🔍  ' + u.find, '⊕  ' + u.a2hs], 2)], [g.i4, MK.dlg(u)], [g.done, MK.home()]]
    : [[g.a1, MK.chrome()], [g.a2, MK.menu(['＋  ' + u.newTab, '🕘  ' + u.hist, '📲  ' + u.ainstall], 2)], [g.a3, MK.adlg(u)], [g.done, MK.home()]];
  el.innerHTML = `<div class="g-head"><b>📱 ${esc(t.install)}</b></div>
    <div class="langs g-langs">${['fr', 'de', 'en', 'it', 'pt', 'es'].map((k) => `<button data-glang="${k}" aria-pressed="${k === lang}">${k.toUpperCase()}</button>`).join('')}</div>
    <div class="g-tabs"><button data-gtab="ios" aria-pressed="${guideTab === 'ios'}">🍎 iPhone</button><button data-gtab="and" aria-pressed="${guideTab === 'and'}">🤖 Android</button></div>
    <p style="text-align:center;margin:0 0 10px"><button class="btn sm" data-ianim="1">${esc(IA_BTN[lang] || IA_BTN.fr)}</button></p>
    ${IN_APP ? `<div class="card avis"><p style="margin:0">${esc(t.ins.app)}</p><button class="btn sec block" style="margin-top:10px" data-copylink="1">${esc(t.ins.copy)}</button></div>` : ''}
    ${guideTab === 'ios' ? `<p class="meta" style="margin:0 0 10px">${esc(g.safari)}</p>` : ''}
    <ol class="g-steps">${steps.map(([txt, mk], i) => `<li><div class="g-txt"><span class="n">${i === steps.length - 1 ? '✓' : i + 1}</span>${esc(txt)}</div>${mk}</li>`).join('')}</ol>
    ${guideTab === 'ios' ? `<p class="meta">${esc(t.ins.tip)}</p>` : ''}
    <button class="btn block" data-gclose="1">${esc(t.close)}</button>`;
  el.scrollTop = 0;
}
// ── Tour des poubelles (à tour de rôle entre les habitants du fil ; actions publiées dans le fil) ──
const binCats = (e) => e.cats.map((c) => CATS[lang][c] || c).join(' + ');
const binName = (id) => (data.chat && id === data.chat.mid ? T().bn.me : (data.bins.names || {})[id] || '?');
// après « fait par », « au tour de », « à la place de » : forme complément (te, dir, ti…)
const binObj = (id) => (data.chat && id === data.chat.mid ? T().bn.meObj || T().bn.me : binName(id));
// binPlan (ares/binplan.js, partagé avec l'app de gestion) : oubli → tour de rattrapage ; fait par un autre → service rendu
const binPlanNow = () => binPlan(data.bins.order || [], data.bins.ev || [], chatMsgs, data.bins.log || {}, addDays(today, -60), today);
// « · 👤 Cindy B. » : qui est de tour pour les poubelles de ce jour
const binTurn = (pd) => { const d = data, e = d.bins && d.chat && d.bins.ev.find((z) => z.p === pd); if (!e) return ''; const w = binState(e).who; return ` · 👤 <b>${esc(w === d.chat.mid ? T().bn.me : binName(w))}</b>`; };
const binState = (e) => binPlanNow().find((x) => x.p === e.p) || { who: e.who, done: '', cant: '' };
// Carte « Ce soir c'est ton tour » (ou demande d'aide d'un colocataire), seulement pour le jour même
function binHtml() {
  const d = data;
  if (!d || !d.bins || !d.chat) return '';
  const t = T(), b = t.bn, plan = binPlanNow();
  const e = plan.find((x) => x.p === today);
  if (!e) return '';
  const st = e, mine = st.who === d.chat.mid;
  const tag = e.extra ? ` (${b.catch})` : '';
  const when = (d.coll || []).some((it) => (it.sortie || 'veille') === 'jour' && (it.dates || []).includes(e.p)) ? b.morning : b.tonight;
  if (st.done) return `<div class="card bin ok"><b><span class="light l-green"></span> 🗑️ ${esc(when)} · ${esc(binCats(e))}</b><div class="meta">✅ ${esc(b.doneBy)} ${esc(binObj(st.done))}</div></div>`;
  if (mine && !st.cant) return `<div class="card bin now"><b><span class="light l-red blink"></span> 🗑️ ${esc(when)} — ${esc(b.you)}${esc(tag)} : ${esc(binCats(e))}</b>
    <div class="bin-btns"><button class="btn" data-bin="done" data-d="${e.p}">${esc(b.done)}</button><button class="btn sec" data-bin="cant" data-d="${e.p}">${esc(b.cant)}</button></div></div>`;
  if (st.cant && st.cant !== d.chat.mid) return `<div class="card bin help"><b>🗑️ ${esc(when)} · ${esc(binCats(e))}</b><p style="margin:4px 0 8px">${esc(b.ask(binName(st.cant), binCats(e)))}</p>
    <div class="bin-btns"><button class="btn" data-bin="take" data-d="${e.p}">${esc(b.take)}</button></div></div>`;
  return `<div class="card bin"><b>🗑️ ${esc(when)} · ${esc(binCats(e))}</b><div class="meta">${st.who === d.chat.mid ? esc(b.you) : esc(b.turn) + ' ' + esc(binName(st.who))}${esc(tag)}${st.cant ? ' · 🔁' : ''}</div>
    <div class="bin-btns"><button class="btn sec" data-bin="instead" data-d="${e.p}">${esc(b.instead)}</button></div></div>`;
}
// Classement de l'année : 🏆🥈🥉 pour ceux qui sortent le plus les poubelles ; un simple « à rattraper » pour les oublis
function binBoard(plan) {
  const b = T().bn, y = today.slice(0, 4), sc = {};
  for (const e of plan.filter((x) => x.p.startsWith(y + '-'))) {
    if (e.done) (sc[e.done] ||= { done: 0, forgot: 0 }).done++;
    if (e.forgot) (sc[e.who] ||= { done: 0, forgot: 0 }).forgot++;
  }
  const rows = Object.entries(sc).filter(([id]) => (data.bins.names || {})[id]).sort((a, c) => c[1].done - a[1].done || a[1].forgot - c[1].forgot);
  if (!rows.length) return '';
  const medal = ['🏆', '🥈', '🥉'];
  return `<div class="coll-board"><p class="coll-board-t"><b>${esc(b.board)} ${y}</b></p>${rows.map(([id, v], i) => `<div class="row"><span style="width:26px">${v.done ? medal[i] || '·' : '·'}</span><div class="grow"><b>${esc(binName(id))}</b>${v.forgot ? ` <span class="meta">${esc(b.owe(v.forgot))}</span>` : ''}</div><b>${v.done} ✅</b></div>`).join('')}</div>`;
}
async function binAct(act, dte) {
  const e = data.bins.ev.find((x) => x.p === dte);
  if (!e) return;
  const fr = L.fr.bn, cats = e.cats.map((c) => CATS.fr[c] || c).join(' + ');
  const w = act === 'instead' ? (binPlanNow().find((z) => z.p === dte) || {}).who || '' : '';
  const x = act === 'done' ? fr.doneMsg(data.chat.me, cats) : act === 'cant' ? fr.cantMsg(data.chat.me, cats) : act === 'instead' ? fr.insteadMsg(data.chat.me, (data.bins.names || {})[w] || '?', cats) : fr.takeMsg(data.chat.me, cats);
  await fetch(`${API}/api/board/${data.chat.id}`, { method: 'POST', body: await sealJson(data.chat.key, { a: data.chat.me, m: data.chat.mid, x, t: new Date().toISOString(), k: 'bin', act, d: dte, cats: e.cats, ...(w ? { w } : {}) }) });
  await chatFetch();
}

// ── Messages de la maison : lecture (déchiffrée sur le téléphone), envoi, rafraîchissement ──
let chatSwOn = false, chatMsgs = null, chatTimer = null, chatLoading = false, chatView = [], chatMark = { dl: '', rd: '' }, chatMenu = '';
const b64d = (x) => Uint8Array.from(atob(x), (c) => c.charCodeAt(0));
function chatHtml() {
  const t = T();
  if (chatMsgs == null) return '<p class="meta" style="margin:0">…</p>';
  const forgot = data.bins ? binPlanNow().filter((e) => e.forgot && e.p >= addDays(today, -60)).map((e) => ({ k: 'bin', act: 'forgot', m: e.who, a: data.bins.names[e.who] || '?', d: e.p, cats: e.cats, t: e.d + 'T23:59:00' })) : [];
  if (!chatView.some((m) => !m.del && m.x != null) && !forgot.length) return `<p class="meta" style="margin:0">${esc(t.hr.boardEmpty)}</p>`;
  const c9 = cx();
  return [...chatView.filter((m) => !m.del && m.x != null), ...forgot].sort((a, b) => (a.t || '').localeCompare(b.t || '')).map((m) => {
    if (m.k === 'bin') {
      const c = (m.cats || []).map((k) => CATS[lang][k] || k).join(' + '), n = m.m === data.chat.mid ? t.bn.me : m.a;
      if (m.act === 'instead') { const w = m.w === data.chat.mid ? t.bn.meObj || t.bn.me : (data.bins && data.bins.names[m.w]) || '?'; return `<div class="bub sys">${esc(m.m === data.chat.mid && t.bn.insteadMe ? t.bn.insteadMe(w, c) : t.bn.insteadMsg(n, w, c))}</div>`; }
      if (m.act === 'forgot') return `<div class="bub sys">${esc(t.bn.forgotMsg(n, c))}</div>`;
      return `<div class="bub sys">${esc((m.act === 'done' ? t.bn.doneMsg : m.act === 'cant' ? t.bn.cantMsg : t.bn.takeMsg)(n, c))}</div>`;
    }
    const mine = m.m === data.chat.mid, mgr = m.m === 'mgr';
    const when = new Date(m.t).toLocaleString(t.loc, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    const ed = mine && editable(m), open = ed && chatMenu === m.id;
    return `<div class="bub${mine ? ' me' : ''}${mgr ? ' mgr' : ''}${m.p ? ' bub-priv' : ''}"><div class="bub-h"><b>${esc(mgr ? '🛡️ ' + t.hr.mgr : m.a)}</b> ${esc(when)}${m.p ? ` <span class="bub-pv" title="${esc(c9.priv)}" aria-label="${esc(c9.priv)}">${HAND(15)}</span>` : ''}${ed ? `<button type="button" class="bub-mn" data-cmenu="${esc(m.id)}" aria-label="${esc(c9.menu)}">⋯</button>` : ''}</div><div class="bub-x"${mine ? '' : ` data-trx="${esc(m.x)}"`}>${esc(m.x)}</div>`
      + `${m.et || mine ? `<div class="bub-f">${m.et ? esc(c9.edited) : ''}${mine ? ' ' + tick(m, chatMark.dl, chatMark.rd) : ''}</div>` : ''}`
      + `${open ? `<div class="bub-menu"><button type="button" data-cop="edit" data-id="${esc(m.id)}">${esc(c9.edit)}</button>${data.signalKey && !data.chat.solo ? `<button type="button" data-cop="${m.p ? 'pub' : 'priv'}" data-id="${esc(m.id)}">${m.p ? esc(c9.mkPub) : HAND(15) + ' ' + esc(c9.mkPriv)}</button>` : ''}<button type="button" data-cop="del" data-id="${esc(m.id)}">${esc(c9.del)}</button></div>` : ''}</div>`;
  }).join('');
}
const seenKey = () => 'espChatSeen:' + id;
const chatUnread = () => { let seen = ''; try { seen = localStorage.getItem(seenKey()) || ''; } catch {} return chatView.filter((m) => m.t > seen && m.m !== data.chat.mid && m.k !== 'bin' && !m.del && m.x != null).length; };
function chatSeen() {
  const c = document.querySelector('details[data-fold=chat]');
  if (!c || !c.open || document.visibilityState !== 'visible' || !chatMsgs || !chatMsgs.length) return chatBadge();
  try { localStorage.setItem(seenKey(), chatMsgs.reduce((a, m) => (m.t > a ? m.t : a), '')); } catch { /* stockage indisponible */ }
  chatBadge();
}
function chatBadge() {
  const el = document.getElementById('chatNew');
  if (!el) return;
  const n = chatUnread(), ax = AX[lang] || AX.fr;
  el.innerHTML = n ? `<span class="light l-red blink"></span> <b class="bad">${esc(ax.newMsg(n))}</b>` : '';
}
async function chatFetch() {
  if (!data || !data.chat || chatLoading) return;
  chatLoading = true;
  try {
    const r = await fetch(`${API}/api/board/${data.chat.id}`, { cache: 'no-store' });
    if (r.ok) {
      const out = [];
      for (const it of (await r.json()).items || []) { try { out.push({ ...(await openJson(data.chat.key, b64d(it.d))), n: it.n }); } catch { /* illisible */ } }
      chatMsgs = out.filter((m) => !m.k || m.k === 'bin').sort((a, b) => (a.t || '').localeCompare(b.t || ''));
      const rs = chatResolve(out);
      chatMark = { dl: rs.dl, rd: rs.rd };
      // un message privé ne se lit que par son habitant (et la centrale) ; les autres ne le voient pas
      chatView = await chatOpen(rs.list, async (rec) => (rec.p === data.chat.mid && rec.e ? (await openJson(key, unb64u(rec.e))).x : null));
      const bb = document.getElementById('binBox');
      if (bb) bb.innerHTML = binHtml();
      const bd = document.getElementById('binBoardBox');
      if (bd) bd.innerHTML = binBoard(binPlanNow());
      const box = document.getElementById('chat');
      if (box) { const atEnd = box.scrollTop + box.clientHeight >= box.scrollHeight - 30; box.innerHTML = chatHtml(); if (atEnd || box.dataset.first !== '1') { box.scrollTop = box.scrollHeight; box.dataset.first = '1'; } }
      chatSeen();
    }
  } catch { /* hors ligne */ }
  chatLoading = false;
}
// Envoi dans le fil : X-Push « none » = sans notification ; « owner » = notification seulement à la centrale
async function chatPost(o, push) {
  const h = { 'X-Esp': id };
  if (push) h['X-Push'] = push;
  const r = await fetch(`${API}/api/board/${data.chat.id}`, { method: 'POST', headers: h, body: await sealJson(data.chat.key, o) });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || r.status);
}
// texte privé : un exemplaire scellé pour la centrale, un pour moi (clé de mon espace) ; rien de lisible pour les autres
const chatPriv = async (x) => ({ p: data.chat.mid, o: b64u(await sealForOwner(data.signalKey, { x })), e: b64u(await sealJson(key, { x })) });
function chatEditEnd() { const f = document.getElementById('chatf'); if (!f) return; delete f.dataset.edit; const b = document.getElementById('chatEd'); if (b) b.hidden = true; const pv = f.querySelector('.chat-pv'); if (pv) pv.hidden = false; }
async function chatOp(op, mid) {
  const f = document.getElementById('chatf');
  if (op === 'cancel') { if (f) f.x.value = ''; return chatEditEnd(); }
  const m = chatView.find((x) => x.id === mid);
  chatMenu = '';
  if (!m || m.m !== data.chat.mid) return;
  if (!editable(m)) { alert(cx().late); return chatFetch(); }
  if (op === 'edit') {
    if (!f) return;
    f.dataset.edit = mid; f.x.value = m.x || '';
    const b = document.getElementById('chatEd'); if (b) b.hidden = false;
    const pv = f.querySelector('.chat-pv'); if (pv) pv.hidden = true;
    f.x.focus();
    const box = document.getElementById('chat'); if (box) box.innerHTML = chatHtml();
    return;
  }
  try {
    if (op === 'del') { if (!confirm(cx().delQ)) return chatFetch(); await chatPost({ k: 'del', r: mid, m: data.chat.mid, t: new Date().toISOString() }, 'none'); }
    else if (op === 'priv') await chatPost({ k: 'ed', r: mid, m: data.chat.mid, t: new Date().toISOString(), ...(await chatPriv(m.x || '')) }, 'owner');
    else if (op === 'pub') await chatPost({ k: 'ed', r: mid, m: data.chat.mid, t: new Date().toISOString(), x: m.x || '' }, '');
  } catch (err) { alert('⚠ ' + (err.message || err)); }
  await chatFetch();
}
function chatStart() {
  clearInterval(chatTimer);
  if (!data || !data.chat) return;
  chatFetch();
  chatTimer = setInterval(() => { if (document.visibilityState === 'visible') chatFetch(); }, 20000);
  // une notification arrive pendant que l'app est ouverte : messages relus tout de suite
  if ('serviceWorker' in navigator && !chatSwOn) { chatSwOn = true; navigator.serviceWorker.addEventListener('message', (e) => { if (e.data && e.data.k === 'push' && data && data.chat) chatFetch(); }); }
}
// Cartes repliables : fermées au départ, on les ouvre d'un toucher ; celles qui sont ouvertes brillent doucement
let openFolds = new Set();
try { openFolds = new Set(JSON.parse(localStorage.getItem('espFolds') || '[]')); } catch { /* stockage indisponible */ }
const DEF_OPEN = new Set(['mt', 'chat', 'meteo']);
const foldIsOpen = (k) => (DEF_OPEN.has(k) ? !openFolds.has('-' + k) : openFolds.has(k));
function foldSet(k, open) {
  if (DEF_OPEN.has(k)) { if (open) openFolds.delete('-' + k); else openFolds.add('-' + k); } else if (open) openFolds.add(k); else openFolds.delete(k);
  try { localStorage.setItem('espFolds', JSON.stringify([...openFolds])); } catch { /* stockage indisponible */ }
}
function foldCard(h, key, sum) {
  // le titre peut avoir un style (ex. chat : 🌐 à droite) : il est gardé
  const m = h.match(/^<div class="card"([^>]*)><h2([^>]*)>([\s\S]*?)<\/h2>([\s\S]*)<\/div>$/);
  if (!m) return h;
  return `<details class="card fold"${m[1]} data-fold="${key}"${foldIsOpen(key) ? ' open' : ''}><summary><h2${m[2]}>${m[3]}</h2>${sum ? `<span class="sum">${sum}</span>` : ''}</summary><div class="fold-body">${m[4]}</div></details>`;
}
const rulesKey = () => 'espRules:' + id;
const rulesLocal = () => { try { return JSON.parse(localStorage.getItem(rulesKey()) || 'null') || {}; } catch { return {}; } };
// Date d'acceptation du règlement EN VIGUEUR (vide si jamais accepté ou si le règlement a changé depuis)
function rulesDate(d) {
  if (!d.regles) return '';
  if (d.regles.lu && d.regles.lv === d.regles.v) return d.regles.lu;
  const r = rulesLocal();
  return r.v === d.regles.v ? r.d : '';
}
let payYear = 0; // « Mes loyers » : l'année affichée (un bouton par année)
// Adresse pour Google Maps (on ajoute le pays s'il manque)
const mapQ = (a) => (/luxemb|lëtzebuerg|deutschland|germany|france|belgi|portugal|espa|ital/i.test(a) ? a : a + ', Luxembourg');
// État des lieux : photos d'entrée (déchiffrées à l'affichage) et photos de sortie choisies par le locataire
const EDL_ROOMS = ['sdb', 'cuisine', 'chambre', 'cave', 'buanderie', 'parking'];
const edlUrls = new Map();
let edlPick = {}, edlMsg = '';
// 📤 documents envoyés par le locataire (chiffrés pour le gestionnaire, vérifiés dans l'app de gestion)
const UP_TYPES = ['identite', 'cns', 'caution', 'bail', 'assurance', 'revenus', 'autre'];
let upSel = 'identite', upFile = null, upMsg = null;
const upKey = () => 'espUps:' + id;
// mes envois : ceux que le gestionnaire a vus (accepté / refusé / à vérifier) + ceux encore en route
function upsMine() {
  const srv = (data && data.ups) || [];
  let loc = [];
  try { loc = JSON.parse(localStorage.getItem(upKey()) || '[]'); } catch { /* stockage indisponible */ }
  const left = loc.filter((x) => !srv.some((y) => y.k === x.k) && x.at > new Date(Date.now() - 30 * 864e5).toISOString());
  if (left.length !== loc.length) { try { localStorage.setItem(upKey(), JSON.stringify(left)); } catch { /* stockage plein */ } }
  return [...srv, ...left.map((x) => ({ ...x, st: 'wait' }))].sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 10);
}
const b64uOf = (u) => { let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const RGPDX = {
  fr: { grp: 'groupe', close: 'Fermer', docs: 'Les documents que vous envoyez depuis l’app (pièce d’identité, justificatifs…) sont chiffrés sur votre téléphone, vérifiés par votre gestionnaire puis rangés dans votre dossier ; un document refusé est effacé.' },
  it: { grp: 'gruppo', close: 'Chiudi', docs: 'I documenti che invii dall’app (documento d’identità, giustificativi…) sono cifrati sul tuo telefono, verificati dal tuo gestore e poi messi nella tua pratica; un documento rifiutato viene cancellato.' },
  de: { grp: 'Gruppe', close: 'Schließen', docs: 'Die Unterlagen, die Sie aus der App senden (Ausweis, Nachweise…), werden auf Ihrem Telefon verschlüsselt, von Ihrem Verwalter geprüft und dann in Ihre Unterlagen gelegt; ein abgelehntes Dokument wird gelöscht.' },
  pt: { grp: 'grupo', close: 'Fechar', docs: 'Os documentos que envia pela app (documento de identificação, comprovativos…) são cifrados no seu telemóvel, verificados pelo seu gestor e depois guardados no seu processo; um documento recusado é apagado.' },
  en: { grp: 'group', close: 'Close', docs: 'Documents you send from the app (ID, proofs…) are encrypted on your phone, checked by your manager and then added to your file; a refused document is deleted.' },
  es: { grp: 'grupo', close: 'Cerrar', docs: 'Los documentos que envía desde la app (documento de identidad, justificantes…) se cifran en su teléfono, los revisa su gestor y luego se guardan en su expediente; un documento rechazado se borra.' },
};
const UPL = {
  fr: { both: 'Mes loyers & mon dossier', hint: 'Vos documents enregistrés (touchez 👁 pour voir). Il en manque un ? Envoyez-le ci-dessous : nous le vérifions puis le rangeons dans votre dossier.', h: '📤 Envoyer un document', type: 'Type de document', signed: 'Contrat signé', recto: '(recto)', pick: '📎 Choisir le fichier', send: '📤 Envoyer', none: 'Aucun fichier choisi (photo ou PDF)', big: 'Fichier trop lourd : 8 Mo maximum (une photo passe toujours).', bad: 'Choisissez une photo ou un PDF.', err: 'Envoi impossible, réessayez (connexion ?).', sending: 'Envoi chiffré…', sent: 'Envoyé ✓ — nous le vérifions.', mine: 'Mes envois', wait: '⏳ en vérification', ok: '✅ accepté', ko: '❌ refusé' },
  it: { both: 'I miei affitti e la mia pratica', hint: 'I tuoi documenti registrati (tocca 👁 per vederli). Ne manca uno? Invialo qui sotto: lo verifichiamo e lo mettiamo nella tua pratica.', h: '📤 Invia un documento', type: 'Tipo di documento', signed: 'Contratto firmato', recto: '(fronte)', pick: '📎 Scegli il file', send: '📤 Invia', none: 'Nessun file scelto (foto o PDF)', big: 'File troppo pesante: 8 MB al massimo (una foto va sempre bene).', bad: 'Scegli una foto o un PDF.', err: 'Invio non riuscito, riprova (connessione?).', sending: 'Invio cifrato…', sent: 'Inviato ✓ — lo stiamo verificando.', mine: 'I miei invii', wait: '⏳ in verifica', ok: '✅ accettato', ko: '❌ rifiutato' },
  de: { both: 'Meine Mieten & Unterlagen', hint: 'Ihre gespeicherten Unterlagen (👁 zum Ansehen). Fehlt etwas? Senden Sie es unten: wir prüfen es und legen es in Ihre Unterlagen.', h: '📤 Dokument senden', type: 'Dokumentart', signed: 'Unterschriebener Vertrag', recto: '(Vorderseite)', pick: '📎 Datei wählen', send: '📤 Senden', none: 'Keine Datei gewählt (Foto oder PDF)', big: 'Datei zu groß: höchstens 8 MB (ein Foto geht immer).', bad: 'Wählen Sie ein Foto oder ein PDF.', err: 'Senden fehlgeschlagen, bitte erneut versuchen (Verbindung?).', sending: 'Verschlüsselt senden…', sent: 'Gesendet ✓ — wir prüfen es.', mine: 'Meine Sendungen', wait: '⏳ wird geprüft', ok: '✅ angenommen', ko: '❌ abgelehnt' },
  pt: { both: 'As minhas rendas e o meu processo', hint: 'Os seus documentos registados (toque em 👁 para ver). Falta algum? Envie-o abaixo: verificamos e guardamos no seu processo.', h: '📤 Enviar um documento', type: 'Tipo de documento', signed: 'Contrato assinado', recto: '(frente)', pick: '📎 Escolher o ficheiro', send: '📤 Enviar', none: 'Nenhum ficheiro escolhido (foto ou PDF)', big: 'Ficheiro demasiado pesado: 8 MB no máximo (uma foto passa sempre).', bad: 'Escolha uma foto ou um PDF.', err: 'Envio impossível, tente de novo (ligação?).', sending: 'Envio cifrado…', sent: 'Enviado ✓ — estamos a verificar.', mine: 'Os meus envios', wait: '⏳ em verificação', ok: '✅ aceite', ko: '❌ recusado' },
  en: { both: 'My rent & my file', hint: 'Your saved documents (tap 👁 to view). Something missing? Send it below: we check it and add it to your file.', h: '📤 Send a document', type: 'Document type', signed: 'Signed contract', recto: '(front)', pick: '📎 Choose the file', send: '📤 Send', none: 'No file chosen (photo or PDF)', big: 'File too large: 8 MB maximum (a photo always works).', bad: 'Choose a photo or a PDF.', err: 'Sending failed, try again (connection?).', sending: 'Encrypted sending…', sent: 'Sent ✓ — we are checking it.', mine: 'My uploads', wait: '⏳ being checked', ok: '✅ accepted', ko: '❌ refused' },
  es: { both: 'Mis alquileres y mi expediente', hint: 'Sus documentos registrados (toque 👁 para verlos). ¿Falta alguno? Envíelo abajo: lo comprobamos y lo guardamos en su expediente.', h: '📤 Enviar un documento', type: 'Tipo de documento', signed: 'Contrato firmado', recto: '(anverso)', pick: '📎 Elegir el archivo', send: '📤 Enviar', none: 'Ningún archivo elegido (foto o PDF)', big: 'Archivo demasiado pesado: 8 MB como máximo (una foto siempre pasa).', bad: 'Elija una foto o un PDF.', err: 'No se pudo enviar, inténtelo de nuevo (¿conexión?).', sending: 'Envío cifrado…', sent: 'Enviado ✓ — lo estamos comprobando.', mine: 'Mis envíos', wait: '⏳ en revisión', ok: '✅ aceptado', ko: '❌ rechazado' },
};
const edlKey = () => 'espEdlOut:' + id;
function edlSent() {
  const o = {};
  for (const x of (data && data.edlOut) || []) o[x.room] = x.date;
  try { Object.assign(o, JSON.parse(localStorage.getItem(edlKey()) || '{}')); } catch { /* stockage indisponible */ }
  return o;
}
async function edlBytes(docId) {
  if (!edlUrls.has(docId)) {
    const r = await fetch(`${API}/api/esp/${id}/f/${docId}`, { cache: 'no-store' });
    if (!r.ok) throw new Error(r.status);
    edlUrls.set(docId, URL.createObjectURL(new Blob([await openBytes(key, await r.arrayBuffer())], { type: 'image/jpeg' })));
  }
  return edlUrls.get(docId);
}
function hydrateEdl() {
  document.querySelectorAll('img[data-edl-img]').forEach((img) => { edlBytes(img.dataset.edlImg).then((u) => { img.src = u; }).catch(() => {}); });
}
// Notifications : abonnement de ce téléphone (avec la langue et, pour les locataires, le fil de la maison)
let pushSt = '', pushJust = false;
const pushPost = (b) => fetch(`${API}/api/esp/${id}/push`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...b, app: 'esp', lang, boards: data.chat ? [data.chat.id] : [] }) }).then((r) => { if (!r.ok) throw new Error(r.status); });
async function pushInit() {
  pushSt = await pushStatus(SWSCOPE);
  if (pushSt === 'on') pushRefresh(SWSCOPE, pushPost);
  setBadge(0, SWSCOPE);
  render();
}
// tirer vers le bas = recharger ; hors ligne : on garde ce qu'on avait
pullRefreshInit({ lang: () => lang, refresh: async () => { if (!id || !key || !data) return; const prev = data; await load(); if (!data && prev && loadErr === '⚠ offline') { data = prev; render(); } } });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && data) { setBadge(0, SWSCOPE); if (data.chat) chatSeen(); } });
function notifCard(t) {
  if (!pushSt || pushSt === 'unsupported' || (pushSt === 'on' && !pushJust)) return '';
  const n = t.nt;
  return `<div class="card notif${pushSt !== 'on' ? ' notif-off' : ''}"><h2>${esc(n.t)}</h2><p class="meta" style="margin:0 0 8px">${esc(n.hint)}</p>${pushSt === 'on' ? `<p class="ok" style="margin:0"><b>${esc(n.ok)}</b></p>` : pushSt === 'install' ? `<p class="meta" style="margin:0">📱 ${esc(n.install)}</p>` : pushSt === 'denied' ? `<p class="meta" style="margin:0">⚠️ ${esc(n.denied)}</p>` : `<button class="btn block" data-push-on="1">${esc(n.on)}</button>`}</div>`;
}
function render() {
  const t = T();
  document.documentElement.lang = lang;
  const langs = `<div class="langs">${['fr', 'de', 'en', 'it', 'pt', 'es'].map((k) => `<button data-lang="${k}" aria-pressed="${k === lang}">${k.toUpperCase()}</button>`).join('')}${themeBtn()}</div>`;
  if (!data) {
    app.innerHTML = `<div class="top">${brandSaved()}${langs}</div>
      <h1 style="text-align:center;margin-top:18px">${esc(t.app)}</h1><p class="sub" style="text-align:center">${esc(t.welcome)}</p>
      ${loadErr ? `<div class="card avis"><p style="margin:0">${esc(loadErr)}</p></div>` : ''}
      ${installCard(t)}
      <div class="card"><form id="codeForm"><label>${esc(t.code)}</label>
        <input type="text" name="code" autocomplete="one-time-code" autocapitalize="characters" spellcheck="false" placeholder="${esc(t.codePh)}" style="font-size:22px;letter-spacing:.08em;text-align:center" required>
        <button class="btn block" style="margin-top:12px" type="submit">${esc(t.enter)}</button></form>
        <p class="meta" style="text-align:center;margin:10px 0 0">${esc(t.noCode)}</p></div>`;
    return;
  }
  const d = data, s = d.show || {};
  document.title = `${t.title} — ${d.societe.nom}`; themeAccent(d.societe.color);
  if (d.regles && !rulesDate(d)) {
    const changed = d.regles.lu && d.regles.lv !== d.regles.v;
    app.innerHTML = `<div class="top"><span class="brandx">${socLogoHtml(d.societe)}<b>${esc(d.societe.nom)}</b></span>${langs}</div><h1>${esc(t.hello)} ${esc(d.prenom || d.nom)}</h1>
      <div class="card" id="rules"><h2>📜 ${esc(t.hr.rulesT)}</h2><p class="${changed ? 'ok' : 'meta'}" style="margin:0 0 10px">${esc(changed ? t.hr.changed : t.hr.gate)}</p>
        <ol class="steps">${t.hr.R.map((r) => `<li>${esc(r)}</li>`).join('')}</ol>
        ${d.regles.extra ? `<p style="margin:8px 0 4px"><b>${esc(t.hr.rulesExtra)}</b></p><p class="pre" style="margin:0">${esc(d.regles.extra)}</p>` : ''}
        <details style="margin-top:12px"><summary>🔒 ${esc(t.rgpdT)}</summary><p>${esc(t.rgpd(d.societe))}</p><p>${esc(t.hr.rgpd2)}</p></details>
        <button class="btn block" style="margin-top:14px" data-rules-ok="1">${esc(t.hr.rulesAccept)}</button></div>
      <p class="meta" style="text-align:center"><a href="#" data-logout="1">${esc(t.logout)}</a></p>`;
    return;
  }
  const out = [];
  // adresse complète : rue + code postal et localité (si renseignés dans l'app de gestion)
  const addrFull = [d.adresse, d.ville].filter(Boolean).join(', ');
  out.push(`<div class="top"><span class="brandx">${socLogoHtml(d.societe)}<b>${esc(d.societe.nom)}</b></span>${themeBtn()}</div><h1 style="display:flex;align-items:center;gap:12px"><button class="av-wrap" data-ic-open="1" aria-label="${esc((SETT[lang] || SETT.fr).t)}"><span class="av-btn">${(phMine !== null ? phMine : d.photo) ? `<img src="${esc(phMine !== null ? phMine : d.photo)}" alt="">` : esc(icMine || d.avatar || '🙂')}</span><span class="av-pen" aria-hidden="true">✏️</span></button><span>${esc(t.hello)} ${esc(d.prenom || d.nom)}</span></h1>${icOpen ? (() => { const st = SETT[lang] || SETT.fr, ph = phMine !== null ? phMine : d.photo || ''; return `<div class="card" id="settCard"><h2 style="margin:0 0 10px">✏️ ${esc(st.t)}</h2><p style="display:flex;align-items:center;gap:8px;margin:0 0 12px">🌐 ${langs}</p><p style="margin:0 0 6px"><b>${esc(st.ph)}</b></p>
    <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:6px"><span class="av-btn" style="width:72px;height:72px;font-size:32px">${ph ? `<img src="${esc(ph)}" alt="">` : esc(icMine || d.avatar || '🙂')}</span>
    <label class="btn sec sm" style="cursor:pointer">${esc(st.pick)}<input type="file" accept="image/*" data-photo-pick="1" hidden></label>${ph ? `<button class="btn sec sm" data-photo-del="1">${esc(st.del)}</button>` : ''}</div>
    <p class="meta" style="margin:0 0 14px">${esc(st.hint)}</p>
    <p style="margin:0 0 4px"><b>👤 ${esc(st.me)}</b></p><p class="meta" style="margin:0 0 14px;line-height:1.6">${esc([d.prenom, d.nom].filter(Boolean).join(' '))}${d.mail ? '<br>✉️ ' + esc(d.mail) : ''}${d.logement || addrFull ? '<br>🏠 ' + esc([d.logement, addrFull].filter(Boolean).join(' · ')) : ''}<br><span style="font-size:11px">${esc(st.meHint)}</span></p>`; })() + `<p style="margin:0 0 8px"><b>${esc(ICT[lang] || ICT.fr)}</b></p><div class="av-grid">${MY_ICONS.map((e) => `<button data-ic="${esc(e)}" aria-pressed="${e === (icMine || d.avatar)}">${esc(e)}</button>`).join('')}</div></div>` : ''}<p class="sub"><span class="marq"><span>${esc([d.logement, addrFull].filter(Boolean).join(' · '))}</span></span></p>`);
  // 🔄 révision du loyer annoncée par le gestionnaire
  { const al = document.querySelector('link[rel=apple-touch-icon]'); if (al && d.societe && d.societe.logo && al.getAttribute('href') !== d.societe.logo) al.setAttribute('href', d.societe.logo); } // 📱 iPhone : l'icône = le logo de son gestionnaire
  // ── Sezione 2 · informazioni da e per la centrale (spariscono quando non servono più), poi « Signaler un problème » ──
  if (d.revis && d.revis.from && (s.pay || s.contrat)) { const rv = REVT[lang] || REVT.fr; out.push(`<div class="card notice" style="border-left:4px solid #2563eb"><p style="margin:0"><b>🔄 ${esc(rv.t)}</b></p><p style="margin:6px 0 0">${esc(rv.from)} <b>${esc(fmt(d.revis.from))}</b> : ${esc(money(d.revis.ancien))} → <b>${esc(money(d.revis.nouveau))}</b> ${esc(rv.m)}</p></div>`); }
  if (s.avis && (d.avis || []).length) out.push(`<div class="card avis"><h2>📢 ${esc(t.avis)}</h2>${d.avis.map((a) => `<p style="margin:6px 0;white-space:pre-wrap">${esc(a.texte)}${a.debut || a.fin ? `<br><span class="meta">${esc([fmt(a.debut), fmt(a.fin)].filter(Boolean).join(' → '))}</span>` : ''}</p>`).join('')}</div>`);
  if (pushSt) out.push(notifCard(t)); // 🔔 notifications coupées (« activées » juste après, puis disparaît)
  out.push(installCard(t)); // 📱 icône pas encore sur l'écran (disparaît dans l'app installée)
  const domAt = out.length; out.push(''); // 🛠️ « Signaler un problème » à son gestionnaire (rempli plus bas)
  if (d.adresse) out.push(`<div class="card mapcard"><p style="margin:0 0 8px"><b>🗺️ ${esc(t.ad.mapT)}</b> · <span class="meta">🏠 ${esc(addrFull)}</span></p><div id="mapBox" class="map" data-q="${esc(mapQ(addrFull))}"></div><a class="btn sec block" style="margin-top:8px" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapQ(addrFull))}" target="_blank" rel="noopener">${esc(t.ed.map)}</a><p class="meta" style="margin:6px 0 0;text-align:center">${esc(t.ed.mapHint)}</p></div>`);
  // Météo de la semaine + radio (carte pliable, ouverte par défaut)
  { const w = (AX[lang] || AX.fr).wx; out.push(foldCard(`<div class="card" id="wxCard"><h2>🌤️ ${esc(w.t)} · 📻 ${esc(w.r)}</h2><div id="wxBox">${wxHtml()}</div><div id="radioBox">${radioHtml()}</div></div>`, 'meteo', `<span id="wxSum">${wxSumHtml()}</span>`)); setTimeout(() => wxLoad(d), 0); }
  const binTop = d.bins && d.chat ? binHtml() : ''; // le tour du jour (Fait / Je ne peux pas / Je le fais à sa place) : en haut de « Maintenance »
  let binSoon = null;
  if (s.coll && (d.coll || []).length) {
    const soon = [];
    for (const it of d.coll) for (const dd of it.dates || []) { const p = it.sortie === 'jour' ? dd : addDays(dd, -1); if (p === today || p === addDays(today, 1)) soon.push({ it, dd, p }); }
    const shown = soon.filter((x) => !(x.p === today && d.bins && d.chat && d.bins.ev.some((z) => z.p === today)));
    if (shown.length) {
      const cats = CATS[lang], c = shown.some((x) => x.p === today) ? 'red' : 'yellow';
      const what = (x) => ((x.it.cat === 'autre' || !cats[x.it.cat]) && x.it.names && x.it.names[x.dd]) || cats[x.it.cat] || x.it.cat;
      // dans la carte « Maintenance » (qui clignote) : « Demain — sortir : » une seule fois par jour, puis les poubelles
      const onDay = (p) => shown.filter((x) => x.p === p);
      const truckOf = (L) => [...new Set(L.map((x) => x.dd))].map((dd) => day(dd)).join(', ');
      binSoon = { c, days: [today, addDays(today, 1)].filter((p) => onDay(p).length), html: `<div class="avis bin-soon bin-${c}" style="border-radius:12px;padding:10px 12px;margin:0 0 12px">${[today, addDays(today, 1)].filter((p) => onDay(p).length).map((p) => `<div><b><span class="light l-${p === today ? 'red' : 'yellow'} blink"></span> 🗑️ ${esc(p === today ? t.cr.today : t.cr.tomorrow)} — ${esc(t.putOut)} :</b> ${onDay(p).map((x) => `<span class="bin" style="--c:${BIN_COLORS[x.it.cat] || '#9a958a'}">${esc(what(x))}</span>`).join(' · ')}<div class="meta">${esc(t.truck)} ${esc(truckOf(onDay(p)))}${binTurn(p)}</div></div>`).join('')}</div>` };
    }
  }
  // Clé digitale (code de la porte) : dans « Mes loyers », entre les loyers et le contrat ; contour vert qui « respire » tant qu'elle est active
  const door = s.porte && d.porte && (!d.porte.fin || d.porte.fin >= today) ? (() => {
    const p = d.porte, n = p.fin ? Math.round((new Date(p.fin + 'T12:00:00') - new Date(today + 'T12:00:00')) / 864e5) : null;
    return `<div class="door-sec"><h3>${esc(t.dk.t)}${d.logement ? ' · ' + esc(d.logement) : ''}</h3><div class="door-code">${esc(p.code)}</div>
      <p class="meta" style="margin:4px 0 0"><span class="light l-green blink"></span> <b>${esc(t.dk.on)}</b>${p.depuis ? ' · ' + esc(t.since) + ' ' + esc(fmt(p.depuis)) : ''}</p>
      <p style="margin:4px 0 0">${p.fin ? `${esc(t.dk.until)} <b>${esc(fmt(p.fin))}</b> — <b class="${n <= 7 ? 'warn' : ''}">⏳ ${esc(t.dk.left(n))}</b>` : `<span class="meta">${esc(t.dk.noEnd)}</span>`}</p>
      ${p.info ? `<p class="meta" style="margin:6px 0 0">${esc(p.info)}</p>` : ''}</div>`;
  })() : '';
  let payAt = -1, payH = '', paySum = '', host = null; // host : carte où se range « Mon dossier » (loyers, sinon contrat, sinon quittances)
  if (s.pay && (d.years || []).length) {
    const cur = d.years[0];
    const rest = d.years.reduce((n, y) => n + y.rest, 0);
    const cm = new Date().getMonth(), cy = new Date().getFullYear();
    // « Mes loyers » : une seule carte avec, en dessous, « Mon contrat » et « Mes quittances » (complétée plus bas)
    payAt = out.length;
    payH = `<div class="card"${rest > 0.009 ? ' data-due="1"' : ''}><h2>${rest > 0.009 ? '<span class="light l-red blink"></span> ' : ''}💶 ${esc(t.pay)}</h2>
      <p style="margin:0">${rest > 0.009 ? `<span class="big bad">${esc(money(rest))}</span> <span class="meta">${esc(t.restNow)}</span>` : `<span class="big ok">${esc(t.allPaid)}</span>`}${cur.upcoming > 0.009 ? ` <span class="meta">· ${esc(t.upcoming)} ${esc(money(cur.upcoming))}</span>` : ''}</p>
      ${(() => { if (!d.years.some((y) => y.y === payYear)) payYear = d.years[0].y; return d.years.length > 1 ? `<label class="pay-years">📅 <select data-pyear-sel="1">${[...d.years].sort((a, b) => a.y - b.y).map((y) => `<option value="${y.y}"${y.y === payYear ? ' selected' : ''}>${y.y}${y.rest > 0.009 ? ' ⚠️' : ''}</option>`).join('')}</select></label>` : ''; })()}
      ${d.years.filter((y) => d.years.length === 1 || y.y === payYear).map((y) => `${d.years.length === 1 ? `<div class="meta" style="margin-top:10px;font-weight:700">${y.y}</div>` : ''}<div class="months">${y.months.map(([due, paid], i) => {
        const past = y.y < cy || (y.y === cy && i < cm), now = y.y === cy && i === cm;
        const cls = paid >= due - 0.009 && paid > 0 ? 'paid' : paid > 0 ? 'part' : !due ? 'off' : past ? 'late' : '';
        return `<div class="m ${cls}" ${now ? 'style="outline:2px solid var(--accent)"' : ''}>${esc(t.months[i])}<small>${paid > 0 && paid < due - 0.009 ? esc(Math.round(paid) + '€') : cls === 'paid' ? '✓' : cls === 'late' ? '!' : due ? '·' : '–'}</small></div>`;
      }).join('')}</div>`).join('')}
`;
    paySum = rest > 0.009 ? `<span class="bad">${esc(money(rest))}</span> ${esc(t.restNow)}` : `<span class="ok">${esc(t.allPaid)}</span>`;
    if (door) paySum += ' · 🔑';
    host = { at: out.length, body: payH + door + '</div>', key: 'pay', sum: paySum };
    out.push(foldCard(host.body, 'pay', paySum));
  }
  // Quittances : une section de la carte « Mon contrat » (carte seule s'il n'y a pas de contrat)
  let quitIn = '', quitSum = '';
  if (s.quit && (d.years || []).length) {
    const rows = [];
    for (const y of d.years) y.months.forEach(([due, paid, date], i) => { if (paid > 0) rows.push({ y: y.y, m: i, due, paid, date }); });
    rows.sort((a, b) => b.y - a.y || b.m - a.m);
    if (rows.length) {
      const tot = rows.reduce((x, r) => x + r.paid, 0), first = rows[rows.length - 1], last = rows[0];
      quitIn = `<div class="row"><div class="grow"><b>${esc(t.rc.paidN(rows.length))}</b><div class="meta">${esc(t.monthsFull[first.m])} ${first.y} → ${esc(t.monthsFull[last.m])} ${last.y}</div></div><b>${esc(money(tot))}</b></div>
        ${(() => { const ys = [...new Set(rows.map((r) => r.y))]; return ys.length > 1 ? `<select id="rcYear" style="margin-top:10px;width:100%" aria-label="${esc(t.rc.title)}"><option value="">${esc(RCY[lang] || RCY.fr)} (${ys[ys.length - 1]} → ${ys[0]})</option>${ys.map((y) => `<option value="${y}">${y}</option>`).join('')}</select>` : ''; })()}
        <button class="btn block" style="margin-top:10px" data-recap="1">${esc(t.rc.btn)}</button>`;
      quitSum = t.rc.paidN(rows.length) + ' · ' + money(tot);
      if (!(s.contrat && d.contrat)) {
        if (payAt >= 0) out[payAt] = foldCard(host.body = `${payH}${door}<div class="ctr-quit"><h3>🧾 ${esc(t.quit)}</h3>${quitIn}</div></div>`, 'pay', paySum);
        else { host = { at: out.length, body: `<div class="card"><h2>🧾 ${esc(t.quit)}</h2>${quitIn}</div>`, key: 'quit', sum: esc(quitSum) }; out.push(foldCard(host.body, 'quit', host.sum)); }
      }
    }
  }
  if (payAt < 0 && door) out.push(`<div class="card">${door}</div>`);
  if (s.contrat && d.contrat) {
    const c = d.contrat;
    const ax = AX[lang] || AX.fr;
    const ctr = `${[[t.entry, fmt(c.debut)], [t.end, c.fin ? fmt(c.fin) : '—'], [t.rent, money(d.loyer)], [ax.house, d.maison ? ax.maison[d.maison] || '' : ''], [ax.surf, d.surface ? d.surface + ' m²' : ''], [ax.inc, axList(d, ax).join(' · ')], [t.revision, c.revision ? fmt(c.revision) : ''], [t.caution, c.caution ? [money(c.caution), c.cautionDate ? t.recv + ' ' + fmt(c.cautionDate) : '', t.modes[c.cautionMode] || ''].filter(Boolean).join(' · ') + (proofOf('caution') ? ' ✓' : '') : '']].filter(([, v]) => v).map(([k, v]) => `<div class="row"><div class="grow meta">${esc(k)}</div><b>${esc(v)}</b></div>`).join('')}${(d.docs || []).filter((x) => x.dtype === 'bail').map((x) => `<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px"><button class="btn" style="flex:1 1 200px" data-docprint="${esc(x.id)}">${esc(CPR[lang] || CPR.fr)}</button><button class="btn sec" style="flex:1 1 200px" data-docdl="${esc(x.id)}">${esc(t.men.dl)}${x.date ? ' · ' + esc(fmt(x.date)) : ''}</button></div>`).join('')}`;
    const qs = quitIn ? `<div class="ctr-quit"><h3>🧾 ${esc(t.quit)}</h3>${quitIn}</div>` : '';
    const csum = t.rent + ' ' + money(d.loyer) + (c.fin ? ' · ' + t.end + ' ' + fmt(c.fin) : '') + (quitSum ? ' · 🧾 ' + quitSum : '');
    if (payAt >= 0) out[payAt] = foldCard(host.body = `${payH}${door}<div class="ctr-quit"><h3>📄 ${esc(t.contrat)}</h3>${ctr}</div>${qs}</div>`, 'pay', paySum);
    else { host = { at: out.length, body: `<div class="card"><h2>📄 ${esc(t.contrat)}</h2>${ctr}${qs}</div>`, key: 'contrat', sum: esc(csum) }; out.push(foldCard(host.body, 'contrat', host.sum)); }
  }
  // 📁 Mon dossier : dans la carte des loyers (mêmes informations du locataire) ; envoi des documents qui manquent
  if (s.docs && ((d.docs || []).length || (s.signal && d.signalKey))) {
    const u = UPL[lang] || UPL.fr, canUp = s.signal && d.signalKey;
    const dsum = ['bail', 'identite', 'cns', 'caution'].map((k) => (proofOf(k) ? '✓ ' : '✗ ') + t.dt[k].split(' (')[0]).join(' · ');
    const mine = upsMine();
    const dos = `<div class="ctr-quit" id="dosSec"><h3>📁 ${esc(t.docs)}</h3><p class="meta" style="margin:0 0 8px">${esc(canUp ? u.hint : t.dossierHint)}</p><div class="chips">${['bail', 'identite', 'cns', 'caution'].map((k) => { const x = proofOf(k); return x ? `<button class="chip ok" data-doc="${esc(x.id)}">✓ ${esc(t.dt[k])} 👁</button>` : `<button class="chip no"${canUp ? ` data-uptype="${k}"` : ''}>✗ ${esc(t.dt[k])}</button>`; }).join('')}</div>${(d.docs || []).map((x) => `<div class="row"><div class="grow"><b>${esc(t.dt[x.dtype] || x.label)}</b><div class="meta">${esc(docSub(x))}</div></div><button class="btn sm sec" data-doc="${esc(x.id)}" aria-label="👁">👁</button></div>`).join('')}
      ${canUp ? `<div class="up-box"><b>${esc(u.h)}</b>
        <select id="upType" aria-label="${esc(u.type)}">${UP_TYPES.map((k) => `<option value="${k}"${upSel === k ? ' selected' : ''}>${esc(k === 'bail' ? u.signed : t.dt[k] + (k === 'identite' ? ' ' + u.recto : ''))}</option>`).join('')}</select>
        <div class="up-row"><label class="btn sec up-pick">${esc(u.pick)}<input type="file" id="upFile" accept="application/pdf,image/*" hidden></label><button class="btn" data-upsend="1"${upFile ? '' : ' disabled'}>${esc(u.send)}</button></div>
        <p class="meta" id="upName" style="margin:6px 0 0">${esc(upFile ? upFile.name : u.none)}</p>${upMsg ? `<p class="${upMsg[0]}" style="margin:6px 0 0"><b>${esc(upMsg[1])}</b></p>` : ''}
        ${mine.length ? `<h4 style="margin:12px 0 4px">${esc(u.mine)}</h4>${mine.map((x) => `<div class="row"><div class="grow"><b>${esc(t.dt[x.dtype] || x.dtype)}</b><div class="meta">${esc(fmt(String(x.at || '').slice(0, 10)))}${x.st === 'ko' && x.why ? ' — ' + esc(x.why) : ''}</div></div><span class="up-st ${x.st}">${esc(u[x.st] || u.wait)}</span></div>`).join('')}` : ''}</div>` : ''}
      ${canUp ? `<button class="btn sec block" style="margin-top:10px" data-err="1">${esc(t.errBtn)}</button>` : ''}</div>`;
    if (host) {
      if (host.key === 'pay') host.body = host.body.replace(`💶 ${esc(t.pay)}</h2>`, `💶 ${esc(u.both)}</h2>`);
      out[host.at] = foldCard(host.body.replace(/<\/div>$/, dos + '</div>'), host.key, host.sum + ' · 📁 ' + esc(dsum));
    } else out.push(foldCard(`<div class="card">${dos.replace('<div class="ctr-quit" id="dosSec"><h3>', '<div id="dosSec"><h2 style="margin-top:0">').replace('</h3>', '</h2>')}</div>`, 'docs', esc(dsum)));
  }
  if (d.chat) {
    const can = !d.regles || rulesDate(d);
    const solo = d.chat.solo, ax = AX[lang] || AX.fr;
    out.push(foldCard(`<div class="card" id="chatCard"><h2 style="display:flex;align-items:center;gap:8px">${solo ? '✉️' : '💬'} ${esc(solo ? ax.solo : t.hr.board)}${trButton()}</h2><p class="meta" style="margin:0 0 8px">${esc(solo ? ax.soloHint : t.hr.boardHint)}</p>
      <div class="chat" id="chat">${chatHtml()}</div>
      ${can ? `<form id="chatf"><div id="chatEd" class="chat-ed" hidden><span>${esc(cx().editing)}</span><button type="button" class="pill" data-cop="cancel">${esc(cx().cancel)}</button></div><div class="chat-form"><textarea name="x" required maxlength="1500" placeholder="${esc(t.hr.boardPh)}"></textarea><button class="btn" type="submit">➤</button></div>${d.signalKey && !solo ? `<input type="hidden" name="pv" value=""><button type="button" class="chat-pv" data-pvtog="1" aria-pressed="false">${HAND(20)} <span>${esc(cx().priv)}</span></button>` : ''}</form>`
        : `<p class="meta"><a href="#rules" data-goto-rules="1">${esc(t.hr.boardFirst)}</a></p>`}
</div>`, 'chat', '<span id="chatNew"></span>'));
  }
  // la carte « Maintenance » est complétée plus bas (signaler un problème + légende), à cette place
  const mtAt = out.length;
  out.push('');
  let collHtml = '';
  if (s.coll && (d.coll || []).length) {
    const ev = [];
    for (const it of d.coll) for (const dd of it.dates || []) { const p = it.sortie === 'jour' ? dd : addDays(dd, -1); if (p >= today) ev.push({ it, dd, p }); }
    ev.sort((a, b) => a.p.localeCompare(b.p));
    const cats = CATS[lang];
    // Type de déchets : nom traduit, ou nom exact du calendrier de la commune si le type n'est pas reconnu
    const what = (x) => ((x.it.cat === 'autre' || !cats[x.it.cat]) && x.it.names && x.it.names[x.dd]) || cats[x.it.cat] || x.it.cat;
    const row = (g) => `<div class="row"><span class="light l-${lightOf(g.p)}" style="margin-top:6px"></span><div class="grow"><b>${esc(day(g.p))} — ${esc(t.putOut)} ${g.L.map((x) => `<span class="bin" style="--c:${BIN_COLORS[x.it.cat] || '#9a958a'}">${esc(what(x))}</span>`).join(' · ')}</b><div class="meta">${esc(t.truck)} ${esc([...new Set(g.L.map((x) => day(x.dd)))].join(', '))}${g.L[0].it.heure ? ' · ' + esc(hourTxt(g.L[0].it)) : ''}${binTurn(g.p)}</div></div></div>`;
    // une seule collecte visible ; à l'ouverture de la suite : d'abord les règles de l'immeuble, puis le reste de l'année
    const top = new Set([...((binSoon && binSoon.days) || []), ...(binTop ? [today] : [])]);
    const groups = [];
    for (const x of ev.filter((z) => !top.has(z.p))) { const g = groups[groups.length - 1]; if (g && g.p === x.p) g.L.push(x); else groups.push({ p: x.p, L: [x] }); }
    const rest = groups.slice(1, 400), cr = t.cr;
    const hourTxt = (it) => { const m = String(it.heure || '').match(/(\d{1,2})/); return m ? (/avant|vor|antes|before|prima/i.test(it.heure) ? cr.before : cr.after).replace('{h}', m[1]) : it.heure || ''; };
    const nameOf = (it) => ((it.cat === 'autre' || !cats[it.cat]) && it.names && Object.values(it.names)[0]) || cats[it.cat] || it.cat;
    const rules = `<div class="coll-rules"><b>ℹ️ ${esc(cr.t)}</b>${d.coll.map((it) => { const ex = (CATS_EX[lang] || CATS_EX.fr)[exKey(it.cat, nameOf(it))]; return `<div class="row"><span class="bin" style="--c:${BIN_COLORS[it.cat] || '#9a958a'}">${esc(nameOf(it))}</span><div class="grow meta">${esc([it.sortie === 'jour' ? cr.day : cr.eve, hourTxt(it)].filter(Boolean).join(', '))}${cr.lieux[it.lieu] ? ' · ' + esc(cr.lieux[it.lieu]) : ''}${it.note ? ' · ' + esc(it.note) : ''}${ex ? `<div class="coll-ex">${esc(ex)}</div>` : ''}</div></div>`; }).join('')}</div>`;
    collHtml = (`<div class="mt-sec mt-coll"><h2>🗑️ ${esc(t.coll)}</h2>${d.bins && d.chat ? `<div id="binBoardBox">${binBoard(binPlanNow())}</div>` : ''}${groups.slice(0, 1).map(row).join('')}${rest.length ? `<details class="more"><summary>${esc(t.more(rest.length))}</summary>${rules}${rest.map(row).join('')}</details>` : rules}</div>`);
  }
  if (s.edl && ((d.edl || []).length || d.signalKey)) {
    const ed = t.ed, sentL = edlSent(), done = Object.keys(sentL).length;
    out.push(foldCard(`<div class="card" id="edlCard"><h2>📷 ${esc(ed.t)}</h2><p class="meta" style="margin:0 0 8px">${esc(ed.hint)}</p>
      <div class="edl-grid">${EDL_ROOMS.map((r) => { const ph = (d.edl || []).find((x) => x.room === r); return `<figure class="edl">${ph ? `<button class="edl-img" data-edl-view="${esc(ph.id)}"><img alt="" data-edl-img="${esc(ph.id)}"></button>` : `<div class="edl-img none">${esc(ed.none)}</div>`}<figcaption>${esc(ed.rooms[r])}${ph ? ` · <span class="meta">${esc(fmt(ph.date))}</span>` : ''}</figcaption></figure>`; }).join('')}</div>
      ${d.signalKey ? `<details class="more" style="margin-top:12px"${Object.keys(edlPick).length || edlMsg ? ' open' : ''}><summary><b>${esc(ed.out)}</b></summary><p class="meta" style="margin:8px 0">${esc(ed.outHint)}</p>${edlMsg ? `<p class="ok" style="margin:0 0 8px"><b>${esc(edlMsg)}</b></p>` : ''}
        <div class="edl-grid">${EDL_ROOMS.map((r) => `<figure class="edl">${edlPick[r] ? `<div class="edl-img"><img alt="" src="${edlPick[r].url}"></div>` : `<div class="edl-img none">${sentL[r] ? esc(ed.sent + ' ' + fmt(sentL[r])) : '—'}</div>`}<figcaption>${esc(ed.rooms[r])}</figcaption>
          <div class="edl-btns"><label class="btn sm">${esc(ed.cam)}<input type="file" accept="image/*" hidden data-edl-pick="${r}"></label></div></figure>`).join('')}</div>
        <button class="btn block" style="margin-top:12px" data-edl-send="1"${Object.keys(edlPick).length ? '' : ' disabled'}>${esc(ed.send)} (${Object.keys(edlPick).length})</button></details>` : ''}</div>`, 'edl', esc(`${(d.edl || []).length} / 6${done ? ' · 🚪 ' + done + ' / 6' : ''}`)));
  }
  let sigHtml = '';
  if (s.signal && d.signalKey) {
    const sum = (d.signals || []).length ? ` <span class="sum">${esc(t.mine + ' : ' + d.signals.length)}</span>` : '';
    sigHtml = `<div class="mt-sec" data-fold="signal">${sum ? `<p style="margin:0 0 6px">${sum}</p>` : ''}${sentOk ? `<p class="ok" style="margin:0 0 8px"><b>${esc(t.sent)}</b></p>` : ''}
      <form id="sig"><label>${esc(t.type)}</label><select name="type">${Object.entries(t.types).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('')}</select>
      <label>${esc(t.what)}</label><textarea name="texte" required maxlength="3000" placeholder="${esc(t.whatPh)}"></textarea>
      <label>${esc(t.photos)}</label><input type="file" name="photos" accept="image/*" multiple>
      <label>${esc(t.tel)}</label><input type="tel" name="tel" maxlength="30">
      <label>${esc(t.dispo)}</label><input type="text" name="dispo" maxlength="200">
      <button class="btn block" style="margin-top:12px" type="submit">${esc(t.send)}</button></form>
      ${(d.signals || []).length ? `<h2 style="margin-top:16px">${esc(t.mine)}</h2>${d.signals.map((x) => `<div class="row"><span class="light l-${x.statut === 'fait' ? 'green' : x.statut === 'planifie' ? 'yellow' : 'red'}" style="margin-top:6px"></span><div class="grow"><b>${esc(x.titre)}</b><div class="meta">${esc(fmt(x.sent || x.date))} · ${esc(t.st[x.statut] || x.statut)}${x.done ? ' · ' + esc(fmt(x.done)) : ''}</div>${x.acc && x.statut !== 'fait' ? `<div class="meta" style="color:#15803d;font-weight:700">${esc(t.acc)}</div>` : ''}</div></div>`).join('')}` : ''}</div>`;
  }
  out[domAt] = sigHtml ? foldCard(`<div class="card" id="sigCard"><h2>🛠️ ${esc(t.signal)}</h2>${d.societe.tel ? `<a class="btn sec block" style="margin-bottom:8px" href="tel:${esc(String(d.societe.tel).replace(/[^\d+]/g, ''))}">📞 ${esc(d.societe.nom)}</a>` : ''}${sigHtml}</div>`, 'signal', '') : '';
  const legHtml = s.coll || s.signal ? `<p class="meta mt-leg"><b>${esc(t.legend)}</b> — <span class="light l-green"></span> ${esc(t.lights[0])} · <span class="light l-yellow"></span> ${esc(t.lights[1])} · <span class="light l-red"></span> ${esc(t.lights[2])}${s.signal ? `<br>🔧 ${esc(t.types.rep.slice(3))} · 🧹 ${esc(t.types.menage.slice(3))} · 🗑️ ${esc(t.coll)}` : ''}</p>` : '';
  // un avertissement aujourd'hui / demain (ouvriers, ménage, poubelles) : le cadre de « Maintenance » clignote en rouge ;
  // dedans, chaque avertissement garde sa propre pastille
  const mtL = binSoon ? binSoon.c : '';
  if (collHtml || legHtml || binSoon || binTop) out[mtAt] = foldCard(`<div class="card" id="mtCard"${binSoon || binTop ? ' data-alert="red"' : ''}><h2>${mtL || binTop ? `<span class="light l-${binTop ? 'red' : mtL} blink"></span> ` : ''}🛠️ ${esc(t.mt.t)}</h2>${binSoon ? binSoon.html : ''}${d.bins && d.chat ? `<div id="binBox">${binTop}</div>` : ''}${collHtml}${legHtml}</div>`, 'mt', '');
  // 📣 annonce du bas + 📰 News : juste sous l'état des lieux
  // ── Sezione 6 · fondo : News ; 📜 Règlement (dedans : RGPD et les couleurs de l'info) ; bourse ; 🚪 Se déconnecter ──
  {
    const ft = TFT[lang] || TFT.fr, lu = d.regles ? rulesDate(d) : '';
    const rgpd = `<div style="margin-top:12px;padding-top:10px;border-top:1px solid #e5e2da"><p class="meta" style="margin:0">🔒 ${esc(ft.lock)}</p><button class="link-rgpd" data-rgpd="1">${esc(t.rgpdT)}</button></div>`;
    const info = `<div style="margin-top:10px">${infoBox({ extra: `<button class="btn sec block" data-ianim="1">▶ ${esc(IA_T[lang] || IA_T.fr)}</button>` })}</div>`;
    if (d.regles) out.push(`<div class="card" id="rules"><details${lu ? '' : ' open'}><summary><h2 style="display:inline">📜 ${esc(t.hr.rulesT)}</h2>${lu ? ` <span class="meta">✓ ${esc(fmt(lu))}</span>` : ''}</summary>
      <ol class="steps" style="margin-top:10px">${t.hr.R.map((r) => `<li>${esc(r)}</li>`).join('')}</ol>
      ${d.regles.extra ? `<p style="margin:8px 0 4px"><b>${esc(t.hr.rulesExtra)}</b></p><p class="pre" style="margin:0">${esc(d.regles.extra)}</p>` : ''}
      ${lu ? `<p class="ok" style="margin:10px 0 0">✓ ${esc(t.hr.rulesOk)} ${esc(fmt(lu))}</p>` : `<button class="btn block" style="margin-top:12px" data-rules-ok="1">${esc(t.hr.rulesAccept)}</button>`}${rgpd}${info}</details></div>`);
    else out.push(`<div class="card" id="rules"><details><summary><h2 style="display:inline">🔒 ${esc(t.rgpdT)}</h2></summary>${rgpd}${info}</details></div>`);
    out.push(`<p class="meta" style="text-align:center;font-size:11px;margin:8px 0 0">${esc(d.gv ? 'v' + d.gv : 'v < 2.57')}<br><span style="opacity:.6">Conception · Giovanni Luca Desiati · ALJADY RECORDS LTD</span></p>`); // version de l'app de gestion (dépannage)
    out.push(`<p style="text-align:center;margin:14px 0 6px"><button class="btn sec" data-logout="1">🚪 ${esc(ft.out)}</button></p>`);
  }
  const keepMap = document.querySelector('#mapBox iframe');
  app.innerHTML = out.join('');
  // adresse trop longue pour l'écran : elle défile doucement (aller-retour)
  for (const m of app.querySelectorAll('.marq')) {
    const dx = m.firstElementChild.scrollWidth - m.clientWidth;
    if (dx > 4) { m.style.setProperty('--dx', -dx + 'px'); m.style.setProperty('--dur', Math.max(6, dx / 25 + 4) + 's'); m.classList.add('run'); }
  }
  const mb = document.getElementById('mapBox');
  if (mb) {
    const src = `https://maps.google.com/maps?q=${encodeURIComponent(mb.dataset.q)}&hl=${lang}&z=16&output=embed`;
    if (keepMap && keepMap.dataset.src === src) mb.append(keepMap);
    else if (mapOn) { const f = document.createElement('iframe'); f.src = src; f.dataset.src = src; f.title = 'Google Maps'; f.loading = 'lazy'; f.referrerPolicy = 'no-referrer-when-downgrade'; mb.append(f); }
    else { // 🔒 Google Maps ne se charge qu'après un toucher (rien n'est envoyé à Google avant)
      const bt = document.createElement('button'); bt.type = 'button'; bt.dataset.mapOn = '1'; bt.className = 'map-on';
      bt.textContent = (t.ad && t.ad.mapShow) || '👆 Google Maps'; mb.append(bt);
    }
  }
  hydrateEdl();
  if (d.chat) { const box = document.getElementById('chat'); if (box) box.scrollTop = box.scrollHeight; if (!chatTimer) chatStart(); chatSeen(); }
}

// Récapitulatif imprimable de tous les loyers payés (un seul document au lieu d'une quittance par mois)
const CPR = { fr: '🖨️ Imprimer mon contrat', it: '🖨️ Stampa il mio contratto', de: '🖨️ Meinen Vertrag drucken', pt: '🖨️ Imprimir o meu contrato', en: '🖨️ Print my contract', es: '🖨️ Imprimir mi contrato' };
const REVT = { fr: { t: 'Révision du loyer', from: 'À partir du', m: '/ mois' }, it: { t: 'Revisione dell’affitto', from: 'A partire dal', m: '/ mese' }, de: { t: 'Mietanpassung', from: 'Ab dem', m: '/ Monat' }, pt: { t: 'Revisão da renda', from: 'A partir de', m: '/ mês' }, en: { t: 'Rent review', from: 'From', m: '/ month' }, es: { t: 'Revisión del alquiler', from: 'A partir del', m: '/ mes' } };
const RCY = { fr: 'Toutes les années', it: 'Tutti gli anni', de: 'Alle Jahre', pt: 'Todos os anos', en: 'All years', es: 'Todos los años' };
function recap() {
  const t = T(), d = data, s = d.societe, name = [d.prenom, d.nom].filter(Boolean).join(' ');
  const rows = [];
  const yr = +((document.getElementById('rcYear') || {}).value || 0); // année choisie (vide = toutes)
  for (const y of d.years) if (!yr || y.y === yr) y.months.forEach(([due, paid, date], i) => { if (paid > 0) rows.push({ y: y.y, m: i, due, paid, date }); });
  rows.sort((a, b) => a.y - b.y || a.m - b.m);
  if (!rows.length) return;
  const tot = rows.reduce((x, r) => x + r.paid, 0);
  const per = (r) => `${t.monthsFull[r.m]} ${r.y}`;
  const q = document.getElementById('quit');
  // A4 en vraies pages : on mesure chaque bloc, on remplit page par page (en-tête du tableau répété),
  // tableau resserré si besoin pour tenir en 2 pages, « Page 1 / 2 » en bas de chaque page
  const pg = ({ fr: 'Page', it: 'Pagina', de: 'Seite', pt: 'Página', en: 'Page', es: 'Página' })[lang] || 'Page';
  const box = (() => { const g = GAR[lang] || GAR.fr, c = d.caution && d.caution.montant ? d.caution : null, asT = d.logType === 'chambre' ? g.asCh : ['studio', 'appartement', 'duplex', 'maison'].includes(d.logType) ? g.asHome : ''; if (!c && !d.inclus && !asT) return '';
      return `<div class="rc-box" style="margin:14px 0 0;padding:10px 12px;border:1.5px solid #333;border-radius:8px">${c ? `<b>🔐 ${esc(g.t)}</b><p style="margin:6px 0 0">${esc(g.txt(s.nom, money(c.montant)))}${c.date ? ` ${esc(g.on(fmt(c.date)))}` : ''}${c.mode && g.m[c.mode] ? ` (${esc(g.m[c.mode])})` : ''}.</p>` : ''}${d.inclus ? `<b style="display:block;${c ? 'margin-top:10px' : ''}">🏠 ${esc(g.ct)}</b><p style="margin:6px 0 0">${esc(g.cx)}</p>` : ''}${asT ? `<b style="display:block;${c || d.inclus ? 'margin-top:10px' : ''}">🛡️ ${esc(g.as)}</b><p style="margin:6px 0 0">${esc(asT)}</p>` : ''}</div>`; })();
  const signW = [6, 8, 10, 12].includes(+s.signW) ? +s.signW : 8;
  const head = `<div class="rc-u" style="display:flow-root"><div style="display:flex;justify-content:space-between;gap:20px;margin-bottom:18px"><div><b>${esc(ROLE() === 'sous' ? t.landlord : (LL2[lang] || LL2.fr)[0])}</b><br>${esc(s.nom)}<br>${esc(s.adresse)}<br>${esc(s.ville)}<br>${esc(s.tel)}</div>
    <div style="text-align:right"><b>${esc(ROLE() === 'sous' ? t.tenant : (LL2[lang] || LL2.fr)[1])}</b><br>${esc(name)}<br>${esc(d.logement)}<br>${esc(d.adresse)}</div></div>
    <h1 style="text-align:center;margin:0 0 4px;font-size:20pt">${esc(t.rc.title)}</h1><p style="text-align:center;margin:0">${esc(per(rows[0]))} → ${esc(per(rows[rows.length - 1]))}</p></div>`;
  const end = `<div class="rc-u" style="display:flow-root;padding-top:14px"><p style="margin:0">${esc(t.rc.text(s.nom, name, money(tot), per(rows[0]), per(rows[rows.length - 1])))}</p>
    <p style="margin:16px 0 0">${esc(fmt(today))}</p>${s.sign ? `<img src="${esc(s.sign)}" alt="" style="display:block;width:${signW}cm;max-width:100%;height:auto;margin:3mm 0 0">` : `<p style="margin:8px 0 0"><i>${esc(s.nom)}</i></p>`}</div>`;
  const boxU = box ? `<div class="rc-u" style="display:flow-root;padding-top:12px">${box.replace('margin:14px 0 0;', 'margin:0;')}</div>` : '';
  const LV = [{ fs: 13, pd: 5, gp: 16 }, { fs: 12, pd: 3, gp: 10 }, { fs: 11, pd: 2, gp: 8 }];
  const td = (L, al, x, b = '1px solid #ddd') => `<td style="text-align:${al};padding:${L.pd}px 5px;border-bottom:${b}">${x}</td>`;
  const thead = (L) => `<tr>${t.rc.cols.map((c, i) => `<th style="text-align:${i ? 'right' : 'left'};border-bottom:2px solid #333;padding:${L.pd}px 5px">${esc(c)}</th>`).join('')}</tr>`;
  const tr = (L, r) => `<tr>${td(L, 'left', esc(per(r)) + (r.paid < r.due - 0.009 ? ` <i>(${esc(t.rc.partial)})</i>` : ''))}${td(L, 'right', esc(money(r.due)))}${td(L, 'right', esc(money(r.paid)))}${td(L, 'right', esc(r.date ? fmt(r.date) : '—'))}</tr>`;
  const totTr = (L) => `<tr>${td(L, 'left', `<b>${esc(t.rc.total)}</b>`, '0')}<td></td>${td(L, 'right', `<b>${esc(money(tot))}</b>`, '0')}<td></td></tr>`;
  const table = (L, body) => `<table style="width:100%;border-collapse:collapse;margin:${L.gp}px 0 0;font-size:${L.fs}px"><thead>${thead(L)}</thead><tbody>${body}</tbody></table>`;
  const mm = 96 / 25.4, H = (297 - 12 - 22) * mm; // hauteur utile : marge haute 12 mm, bas 22 mm (numéro de page)
  const meas = document.createElement('div');
  meas.style.cssText = 'position:absolute;left:-10000px;top:0;width:178mm;font-size:11pt;line-height:1.4;visibility:hidden';
  document.body.appendChild(meas);
  const layout = (L, cut = -1) => {
    meas.innerHTML = head + `<div style="display:flow-root">${table(L, rows.map((r) => tr(L, r)).join('') + totTr(L))}</div>` + boxU + end;
    const [hH] = [meas.children[0].offsetHeight], tb = meas.querySelector('table'), trs = [...tb.querySelectorAll('tr')];
    const thH = trs[0].offsetHeight, rH = trs.slice(1).map((x) => x.offsetHeight), boxH = box ? meas.children[2].offsetHeight : 0, endH = meas.lastElementChild.offsetHeight;
    const pages = []; let cur = null, used = 0, chunk = null;
    const page = () => { cur = { html: [] }; pages.push(cur); used = 0; chunk = null; };
    const put = (h, html) => { if (cur.html.length && used + h > H) page(); cur.html.push(html); used += h; };
    page(); put(hH, head);
    rows.map((r) => tr(L, r)).concat(totTr(L)).forEach((x, i) => {
      const h = rH[i];
      if (i > 0 && i % 12 === 0 && i < rows.length) page(); // 12 mois par page
      else if (i === cut && chunk) page(); // dernières lignes avec la signature (pas de signature seule sur une page)
      if (!chunk || used + h > H) { if (chunk && used + h > H) page(); chunk = []; cur.html.push(chunk); used += thH + L.gp; }
      chunk.push(x); used += h;
    });
    if (box) put(boxH, boxU);
    put(endH, end);
    const last = pages[pages.length - 1];
    if (cut < 0 && pages.length > 1 && !last.html.some(Array.isArray) && rows.length > 3) return layout(L, rows.length - 3);
    return pages.map((p) => p.html.map((x) => (Array.isArray(x) ? table(L, x.join('')) : x)).join(''));
  };
  const go = () => {
    // 1 page si un tableau un peu plus serré suffit, sinon 2 pages en taille normale, sinon le plus serré
    const all = LV.map((L) => layout(L));
    const pages = all.find((x) => x.length === 1) || all.find((x) => x.length <= 2) || all[all.length - 1];
    meas.remove();
    q.innerHTML = pages.map((h, i) => `<section class="rc-page">${h}<div class="rc-pn">${esc(t.rc.title)} — ${pg} ${i + 1} / ${pages.length}</div></section>`).join('');
  };
  document.body.classList.add('printing');
  const done = () => { document.body.classList.remove('printing'); removeEventListener('afterprint', done); };
  addEventListener('afterprint', done);
  // signature + timbre : on attend que l'image soit prête (sa hauteur compte pour les pages), sinon l'iPhone imprime avant
  const im = new Image(); im.src = s.sign || '';
  (s.sign && im.decode ? im.decode().catch(() => {}) : Promise.resolve()).then(() => { go(); setTimeout(() => print(), 300); });
}

async function compress(file) {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 1400 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(bmp, 0, 0, c.width, c.height);
  const b = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.75));
  const u = new Uint8Array(await b.arrayBuffer());
  let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

trInit(API, () => lang); // 🌐 traduction des messages du chat
app.addEventListener('click', async (e) => {
  if (e.target.closest('[data-map-on]')) { mapOn = true; render(); return; }
  if (e.target.closest('[data-ianim]')) { import('/ares/install-anim.js').then((m) => m.showInstallAnim({ name: 'Locataires', icon: '/ares/icons/ares-192.png', lang })); return; }
  if (e.target.closest('[data-chat-refresh]')) return chatFetch();
  const cmn = e.target.closest('[data-cmenu]');
  if (cmn) { chatMenu = chatMenu === cmn.dataset.cmenu ? '' : cmn.dataset.cmenu; const box = document.getElementById('chat'); if (box) { const st = box.scrollTop; box.innerHTML = chatHtml(); box.scrollTop = st; } return; }
  const cop = e.target.closest('[data-cop]');
  if (cop) return chatOp(cop.dataset.cop, cop.dataset.id);
  // ✋ touchée = le prochain message part seulement à la centrale (rouge) ; touchée encore = pour tous
  const pvt = e.target.closest('[data-pvtog]');
  if (pvt) { const f = pvt.closest('form'), on = f.pv.value !== '1'; f.pv.value = on ? '1' : ''; pvt.setAttribute('aria-pressed', String(on)); return; }
  if (e.target.closest('[data-radio-play]')) return radioToggle();
  if (e.target.closest('[data-radio-save]')) {
    const v = (document.getElementById('radioUrl') || {}).value || '';
    let u = v.trim(); if (u && !/^https?:\/\//i.test(u)) u = 'https://' + u;
    try { new URL(u); } catch { return; }
    try { localStorage.setItem('espRadio', JSON.stringify({ nom: radioHost(u), url: u })); } catch { /* stockage indisponible */ }
    if (radioEl) radioEl.pause();
    return radioPaint();
  }
  if (e.target.closest('[data-radio-reset]')) { try { localStorage.removeItem('espRadio'); } catch {} if (radioEl) radioEl.pause(); return radioPaint(); }
  const pon = e.target.closest('[data-push-on]');
  if (pon) {
    pon.disabled = true;
    try {
      if (await pushEnable({ api: API, swUrl: '/espace-sw.js', scope: SWSCOPE, post: pushPost })) { pushSt = 'on'; pushJust = true; } else pushSt = await pushStatus(SWSCOPE);
    } catch { alert(T().nt.err); }
    return render();
  }

  const ut = e.target.closest('[data-uptype]');
  if (ut) { upSel = ut.dataset.uptype; render(); const f = document.getElementById('upType'); if (f) f.closest('.up-box').scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
  const us = e.target.closest('[data-upsend]');
  if (us && upFile && data.signalKey) {
    const u = UPL[lang] || UPL.fr, f = upFile, img = /^image\//.test(f.type), pdf = f.type === 'application/pdf' || /\.pdf$/i.test(f.name);
    if (!img && !pdf) { upMsg = ['bad', u.bad]; render(); return; }
    if (pdf && f.size > 8e6) { upMsg = ['bad', u.big]; render(); return; }
    us.disabled = true; us.textContent = u.sending;
    try {
      const b = img ? await compress(f) : b64uOf(new Uint8Array(await f.arrayBuffer()));
      const k = crypto.getRandomValues(new Uint32Array(2)).join('-'), at = new Date().toISOString();
      const r = await fetch(`${API}/api/esp/${id}/signal?app=esp`, { method: 'POST', body: await sealForOwner(data.signalKey, { espace: id, t: at, type: 'doc-up', k, dtype: upSel, name: String(f.name || '').slice(0, 80), mime: img ? 'image/jpeg' : 'application/pdf', b }) });
      if (!r.ok) throw new Error(r.status === 413 ? 'big' : String(r.status));
      let loc = []; try { loc = JSON.parse(localStorage.getItem(upKey()) || '[]'); } catch { /* stockage indisponible */ }
      try { localStorage.setItem(upKey(), JSON.stringify([...loc, { k, dtype: upSel, at }].slice(-20))); } catch { /* stockage plein */ }
      upFile = null; upMsg = ['ok', u.sent];
    } catch (er) { upMsg = ['bad', er.message === 'big' ? u.big : u.err]; }
    render();
    return;
  }
  // 🖨️ contrat signé : ouvert dans le lecteur PDF (ordinateur : fenêtre d'impression ; iPhone : Partager → Imprimer)
  const dp = e.target.closest('[data-docprint]');
  if (dp) {
    const doc = data.docs.find((x) => x.id === dp.dataset.docprint);
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent), w = ios ? window.open('', '_blank') : null; // ouvert tout de suite, sinon bloqué
    dp.disabled = true;
    try {
      const r = await fetch(`${API}/api/esp/${id}/f/${doc.id}`, { cache: 'no-store' });
      if (!r.ok) throw new Error(r.status);
      const u = URL.createObjectURL(new Blob([await openBytes(key, await r.arrayBuffer())], { type: doc.mime || 'application/pdf' }));
      if (w) w.location.href = u;
      else {
        const f = document.createElement('iframe');
        f.style.cssText = 'position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0';
        f.onload = () => { try { f.contentWindow.focus(); f.contentWindow.print(); } catch { window.open(u, '_blank'); } };
        f.src = u; document.body.append(f);
        setTimeout(() => f.remove(), 120000);
      }
      setTimeout(() => URL.revokeObjectURL(u), 120000);
    } catch { if (w) w.close(); alert('⚠'); }
    dp.disabled = false;
    return;
  }
  const dl = e.target.closest('[data-docdl]');
  if (dl) {
    const doc = data.docs.find((x) => x.id === dl.dataset.docdl);
    dl.disabled = true;
    try {
      const r = await fetch(`${API}/api/esp/${id}/f/${doc.id}`, { cache: 'no-store' });
      if (!r.ok) throw new Error(r.status);
      const u = URL.createObjectURL(new Blob([await openBytes(key, await r.arrayBuffer())], { type: doc.mime || 'application/pdf' }));
      const a = document.createElement('a');
      a.href = u; a.download = (doc.label || 'contrat').replace(/[\\/:*?"<>|]+/g, ' ') + (doc.mime === 'application/pdf' || !doc.mime ? '.pdf' : /^image\/jpe?g/.test(doc.mime) ? '.jpg' : '');
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(u), 30000);
    } catch { alert('⚠'); }
    dl.disabled = false;
    return;
  }
  const ev = e.target.closest('[data-edl-view]');
  if (ev) {
    const ph = data.edl.find((x) => x.id === ev.dataset.edlView);
    try { preview({ label: T().ed.rooms[ph.room], mime: 'image/jpeg' }, await edlBytes(ph.id), true); } catch { alert('⚠'); }
    return;
  }
  const es = e.target.closest('[data-edl-send]');
  if (es) {
    const ed = T().ed, rooms = Object.keys(edlPick);
    if (!rooms.length) return alert(ed.pick);
    es.disabled = true; es.textContent = '…';
    try {
      const now = new Date().toISOString(), sentL = edlSent();
      for (let i = 0; i < rooms.length; i += 3) {
        const part = rooms.slice(i, i + 3);
        const body = await sealForOwner(data.signalKey, { espace: id, t: now, type: 'edl-out', photos: part.map((r) => ({ room: r, b: edlPick[r].b })) });
        const r = await fetch(`${API}/api/esp/${id}/signal?app=esp`, { method: 'POST', body });
        if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || r.status);
        for (const rm of part) { sentL[rm] = now.slice(0, 10); URL.revokeObjectURL(edlPick[rm].url); delete edlPick[rm]; }
        try { localStorage.setItem(edlKey(), JSON.stringify(sentL)); } catch { /* stockage indisponible */ }
      }
      edlMsg = ed.ok;
    } catch (err) { alert('⚠ ' + (err.message || err)); }
    render();
    document.getElementById('edlCard')?.scrollIntoView({ block: 'start' });
    return;
  }
  const bn = e.target.closest('[data-bin]');
  if (bn) { bn.disabled = true; try { await binAct(bn.dataset.bin, bn.dataset.d); } catch { alert('⚠'); } return; }
  if (e.target.closest('[data-goto-rules]')) { e.preventDefault(); const r = document.getElementById('rules'); if (r) { r.querySelector('details').open = true; r.scrollIntoView({ behavior: 'smooth' }); } return; }
  const ro = e.target.closest('[data-rules-ok]');
  if (ro) {
    ro.disabled = true;
    const now = new Date().toISOString();
    try { localStorage.setItem(rulesKey(), JSON.stringify({ v: data.regles.v, d: now.slice(0, 10) })); } catch {}
    if (data.signalKey) { try { await fetch(`${API}/api/esp/${id}/signal?app=esp`, { method: 'POST', body: await sealForOwner(data.signalKey, { espace: id, t: now, type: 'regles', v: data.regles.v }) }); } catch { /* le gestionnaire le verra plus tard */ } }
    scrollTo(0, 0);
    render();
    return;
  }
  if (e.target.closest('[data-guide]')) { if (installEvt && !IS_IOS) { installEvt.prompt(); installEvt = null; return; } return renderGuide(); }
  const cl = e.target.closest('[data-copylink]');
  if (cl) { try { await navigator.clipboard.writeText(location.origin + '/centrallocataires.html'); cl.textContent = '✓'; } catch { prompt('', location.origin + '/centrallocataires.html'); } return; }
  // 🔒 Protection des données (RGPD) : qui traite les données, pourquoi, combien de temps, vos droits, la CNPD
  if (e.target.closest('[data-rgpd]') && data) { const t = T(), g = RGPDX[lang] || RGPDX.fr, so = { ...data.societe, nom: `${data.societe.nom} (${g.grp} ARES INVEST S.A.)` }; return import('/ares/confirm-box.js').then((m) => m.infoBox(t.rgpdT, [t.rgpd(so), g.docs, t.hr.rgpd2], g.close)); }
  if (e.target.closest('[data-logout]')) { e.preventDefault(); const o = OUTQ[lang] || OUTQ.fr; const out = () => { try { localStorage.removeItem(ACC); } catch {} id = key = ''; data = null; loadErr = ''; render(); }; if (!data) return out(); return import('/ares/confirm-box.js').then((m) => m.confirmBox(o[0], o[1], o[2], out)); }
  const lb = e.target.closest('[data-lang]');
  if (lb) { lang = lb.dataset.lang; try { localStorage.setItem('espLang', lang); } catch {} if (pushSt === 'on') pushRefresh(SWSCOPE, pushPost); return render(); }
  if (e.target.closest('[data-recap]')) return recap();
  if (e.target.closest('[data-ic-open]')) { icOpen = !icOpen; render(); return; }
  if (e.target.closest('[data-photo-del]')) { phMine = ''; render(); try { await sendOwner({ type: 'photo', d: '' }); } catch { /* hors ligne */ } return; }
  { const ic = e.target.closest('[data-ic]'); if (ic) { icMine = ic.dataset.ic; icOpen = false; render(); if (data.signalKey) { try { await fetch(`${API}/api/esp/${id}/signal?app=esp`, { method: 'POST', body: await sealForOwner(data.signalKey, { espace: id, t: new Date().toISOString(), type: 'avatar', e: icMine }) }); } catch { /* hors ligne */ } } return; } }
  const db = e.target.closest('[data-doc]');
  if (db) {
    const doc = data.docs.find((x) => x.id === db.dataset.doc);
    db.disabled = true;
    try {
      const r = await fetch(`${API}/api/esp/${id}/f/${doc.id}`, { cache: 'no-store' });
      if (!r.ok) throw new Error(r.status);
      const bytes = await openBytes(key, await r.arrayBuffer());
      preview(doc, URL.createObjectURL(new Blob([bytes], { type: doc.mime || 'application/pdf' })));
    } catch { alert('⚠'); }
    db.disabled = false;
    return;
  }
  if (e.target.closest('[data-err]')) {
    const f = document.getElementById('sig');
    // ouvre toutes les cartes repliées autour du formulaire (carte Maintenance + « Signaler un problème »)
    if (f) { for (let dd = f.closest('details'); dd; dd = dd.parentElement && dd.parentElement.closest('details')) dd.open = true; if ([...f.type.options].some((o) => o.value === 'dossier')) f.type.value = 'dossier'; f.scrollIntoView({ behavior: 'smooth', block: 'start' }); f.texte.focus({ preventScroll: true }); }
  }
});
// on mémorise tout de suite au toucher (l'événement « toggle » arrive un peu après)
app.addEventListener('click', (e) => {
  const sm = e.target.closest('details.fold > summary');
  if (!sm) return;
  const d = sm.parentElement, k = d.dataset.fold;
  if (!k) return;
  foldSet(k, !d.open);
  if (k === 'chat' && !d.open) setTimeout(chatSeen, 50);
}, true);
app.addEventListener('toggle', (e) => {
  const k = e.target.dataset && e.target.dataset.fold;
  if (!k) return;
  foldSet(k, e.target.open);
  if (k === 'chat' && e.target.open) { chatSeen(); const box = document.getElementById('chat'); if (box) box.scrollTop = box.scrollHeight; }
}, true);
app.addEventListener('change', async (e) => {
  if (e.target.id === 'upType') { upSel = e.target.value; return; }
  if (e.target.id === 'upFile') { upFile = e.target.files[0] || null; upMsg = null; render(); return; }
  if (e.target.dataset && e.target.dataset.pyearSel) { payYear = +e.target.value; return render(); }
  if (e.target.dataset && e.target.dataset.photoPick && e.target.files[0]) {
    const f = e.target.files[0]; e.target.value = '';
    try { const u = await (await import('/ares/photo-crop.js')).cropPhoto(f, lang); if (!u) return; phMine = u; render(); await sendOwner({ type: 'photo', d: phMine }); } catch { /* hors ligne ou image illisible */ }
    return;
  }
  if (e.target.dataset && e.target.dataset.wxCity) {
    try { if (e.target.value) localStorage.setItem('espWxCity', e.target.value); else localStorage.removeItem('espWxCity'); } catch { /* stockage indisponible */ }
    wx = null; wxPaint(); return wxLoad(data);
  }
  const pk = e.target.dataset && e.target.dataset.edlPick;
  if (pk && e.target.files.length) {
    const file = e.target.files[0];
    e.target.value = '';
    try {
      const b = await compress(file);
      if (edlPick[pk]) URL.revokeObjectURL(edlPick[pk].url);
      const bin = atob(b.replace(/-/g, '+').replace(/_/g, '/'));
      edlPick[pk] = { b, url: URL.createObjectURL(new Blob([Uint8Array.from(bin, (c) => c.charCodeAt(0))], { type: 'image/jpeg' })) };
      edlMsg = '';
      render();
    } catch { alert('⚠'); }
    return;
  }
});
app.addEventListener('submit', async (e) => {
  if (e.target.id === 'chatf') {
    e.preventDefault();
    const f = e.target, x = f.x.value.trim().slice(0, 1500);
    if (!x) return;
    const btn = f.querySelector('button[type=submit]'); btn.disabled = true;
    try {
      const edId = f.dataset.edit || '', old = edId && chatView.find((m) => m.id === edId);
      if (old && !editable(old)) throw new Error(cx().late);
      const pv = old ? !!old.p : !!(f.pv && f.pv.value === '1');
      const body = pv ? await chatPriv(x) : { x };
      await chatPost(old ? { k: 'ed', r: edId, m: data.chat.mid, t: new Date().toISOString(), ...body } : { id: newMsgId(), a: data.chat.me, m: data.chat.mid, t: new Date().toISOString(), ...body }, old ? 'none' : pv ? 'owner' : '');
      f.x.value = ''; chatEditEnd();
      if (f.pv) { f.pv.value = ''; const b = f.querySelector('[data-pvtog]'); if (b) b.setAttribute('aria-pressed', 'false'); }
      await chatFetch();
      const box = document.getElementById('chat'); if (box) box.scrollTop = box.scrollHeight;
    } catch (err) { alert('⚠ ' + (err.message || err)); }
    btn.disabled = false;
    return;
  }
  if (e.target.id === 'codeForm') {
    e.preventDefault();
    const btn = e.target.querySelector('button'); btn.disabled = true; btn.textContent = '…';
    try {
      const code = e.target.code.value;
      const r = await fetch(`${API}/api/esp-code`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ h: await codeHash(code) }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(r.status === 404 ? T().badCode : j.error || r.status);
      id = j.id; key = await unwrapWithCode(code, j.salt, j.wk);
      try { localStorage.setItem(ACC, id + '.' + key); } catch {}
      loadErr = '';
      await load();
    } catch (err) { loadErr = err.message || String(err); render(); }
    return;
  }
  if (e.target.id !== 'sig') return;
  e.preventDefault();
  const f = e.target, btn = f.querySelector('button[type=submit]');
  btn.disabled = true; btn.textContent = '…';
  try {
    const photos = [];
    for (const file of [...f.photos.files].slice(0, 3)) photos.push(await compress(file));
    const texte = f.texte.value.trim();
    const msg = { espace: id, t: new Date().toISOString(), type: f.type.value, titre: texte.split('\n')[0].slice(0, 80), texte, tel: f.tel.value.trim(), dispo: f.dispo.value.trim(), photos };
    const body = await sealForOwner(data.signalKey, msg);
    const r = await fetch(`${API}/api/esp/${id}/signal?app=esp`, { method: 'POST', body });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || r.status);
    sentOk = true;
    data.signals = [{ titre: msg.titre, sent: msg.t, statut: 'afaire' }, ...(data.signals || [])];
    render();
  } catch (err) {
    btn.disabled = false; btn.textContent = T().send;
    alert('⚠ ' + (err.message || err));
  }
});

let loadErr = '';
async function load() {
  data = null;
  if (id && key) {
    try {
      const r = await fetch(`${API}/api/esp/${id}`, { cache: 'no-store' });
      if (r.ok) data = await openJson(key, await r.arrayBuffer());
      if (data && data.societe) { try { const lg = String(data.societe.logo || ''); localStorage.setItem('espBrand', JSON.stringify({ nom: data.societe.nom || '', logo: lg.length < 200000 ? lg : '' })); } catch { /* plein */ } }
      if (r.status === 404) { try { localStorage.removeItem(ACC); } catch {} id = key = ''; loadErr = T().off; }
    } catch { loadErr = '⚠ offline'; }
  }
  let chosen = ''; try { chosen = localStorage.getItem('espLang') || ''; } catch { /* stockage bloqué (navigation privée) */ }
  if (!chosen) lang = pick(data);
  render();
  if (data) pushInit();
}
lang = pick(null);
load();
emojiInit(); // 😊 bouton émojis dans les chats
