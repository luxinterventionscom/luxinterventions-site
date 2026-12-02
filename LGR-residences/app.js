// LGR · Lux Gestion Résidences — Résidences & Syndics
// Archive des devis, rapports et factures par syndic / gérance / agence et par résidence : recherche, aperçu avec loupe,
// dossiers d'intervention (Dev. → Rap. → Fac.), récapitulatifs Excel / PDF, impression et envoi. Chiffré, synchronisé.
import * as C from './core.js';
import { S, put, get, live, trash, restore } from './core.js';
import { tr, LANGS } from './i18n.js';
import { openPdf, pdfPageUrl, pdfText, kindOf, attachLens, zoomView } from './viewer.js';
let VIEW = 'list', TS = 260; // vue liste / vignettes et taille des vignettes (réglées plus bas, par appareil)
import { xlsxBlob } from '../ares/xlsx.js';
import { makePdf, textWidth } from '../ares/pdfmini.js';
import { passphraseStrength } from '../ares/crypto.js';

export const VERSION = '1.6.5';
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const ls = { get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* */ } } };

// ── Langue ──
let LANG = ls.get('lgrLang', '') || (LANGS.includes((navigator.language || 'fr').slice(0, 2)) ? navigator.language.slice(0, 2) : 'fr');
const t = (s, ...a) => { let o = tr(s, LANG); a.forEach((v, i) => { o = o.split('{' + i + '}').join(v); }); return o; };
const LOC = { fr: 'fr-FR', en: 'en-GB', de: 'de-DE', it: 'it-IT' };

// ── Thème (par appareil) ──
const THEMES = { verre: 'Bleu nuit & Verre', noir: 'Noir & Or', ivoire: 'Ivoire & Encre' };
const setTheme = (k) => { document.documentElement.dataset.theme = THEMES[k] ? k : 'verre'; ls.set('lgrTheme', k); const m = $('meta[name=theme-color]'); if (m) m.content = { verre: '#0f1c2e', noir: '#0e0e10', ivoire: '#f6f3ec' }[k] || '#0f1c2e'; };
setTheme(ls.get('lgrTheme', 'verre'));

// ── Formats ──
const TYPES = { fac: 'Fac.', dev: 'Dev.', rap: 'Rap.', ass: 'Ass.' };
const TYPE_LONG = { fac: 'Facture', dev: 'Devis', rap: 'Rapport', ass: 'Prise en charge' };
const STATES = { fac: { apayer: 'À payer', payee: 'Payée' }, dev: { attente: 'En attente', accepte: 'Accepté', refuse: 'Refusé' }, rap: {}, ass: { attente: 'En attente', acceptee: 'Acceptée', refusee: 'Refusée', payee: 'Payée' } };
const DEF_ST = { fac: 'apayer', dev: 'attente', rap: '', ass: 'attente' };
const CLI_TYPES = { proprietaire: 'Propriétaire', locataire: 'Locataire', copro: 'Copropriété', autre: 'Autre' };
// compagnies connues (pour reconnaître le nom dans le PDF) ; la liste de l'app se remplit aussi avec celles déjà saisies
const KNOWN_CIES = ['Foyer', 'La Luxembourgeoise', 'Lalux', 'AXA', 'Bâloise', 'Allianz', 'Generali', 'DKV', 'Helvetia', 'Zurich', 'Ethias', 'AG Insurance', 'La Mobilière', 'P&V'];
const SYN_TYPES = { syndic: 'Syndic', gerance: 'Gérance', agence: 'Agence' };
const money = (n) => (n == null || n === '' || isNaN(n)) ? '—' : new Intl.NumberFormat(LOC[LANG] || 'fr-FR', { style: 'currency', currency: 'EUR' }).format(n);
const dmy = (iso) => { if (!iso) return '—'; const [y, m, d] = iso.split('-'); return `${d}/${m}/${y}`; };
const today = () => new Date().toISOString().slice(0, 10);
const parseAmount = (v) => { const s = String(v ?? '').replace(/[\s  ’']/g, '').replace(/€|eur/i, ''); if (!s) return null; const n = parseFloat(/,\d{1,2}$/.test(s) ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '')); return isFinite(n) ? Math.round(n * 100) / 100 : null; };
const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const stLabel = (d) => (STATES[d.type] || {})[d.st] || '';
const stClass = (d) => ({ payee: 'ok', accepte: 'ok', acceptee: 'ok', refuse: 'bad', refusee: 'bad', apayer: 'warn', attente: 'mut' })[d.st] || 'mut';
const synName = (id) => (get('syn', id) || {}).nom || '';
const resName = (id) => (get('res', id) || {}).nom || '';
const cliName = (id) => (get('cli', id) || {}).nom || '';
const dosNo = (id) => { const n = id && (get('dos', id) || {}).no; return n ? (/^LGR-/i.test(n) ? String(n) : 'LGR-DOS-' + n) : ''; };
// avertissement : dire exactement ce qui part à la corbeille et ce qui y est relié (rien d'autre n'est effacé)
const RESTORE_TXT = 'Vous pourrez le restaurer depuis la corbeille.';
function docDelMsg(d) {
  return [t('Mettre ce document à la corbeille ?'), [docTitle(d), dmy(d.date), resName(d.res), d.montant != null ? money(d.montant) : ''].filter(Boolean).join(' · '),
    d.dos ? t('Il fait partie du dossier {0}.', dosNo(d.dos) || '—') : '', t(RESTORE_TXT)].filter(Boolean).join('\n');
}
function entDelMsg(c, r) {
  const all = [...live('doc'), ...live('ass')];
  const docs = all.filter((x) => (c === 'syn' ? x.syn : c === 'res' ? x.res : x.cli) === r.id);
  const nDoc = docs.filter((x) => x.type !== 'ass').length, nAss = docs.length - nDoc;
  const nRes = c === 'syn' ? live('res').filter((x) => x.syn === r.id).length : 0;
  const nCli = c === 'res' ? live('cli').filter((x) => x.res === r.id).length : c === 'syn' ? live('cli').filter((x) => x.res && (get('res', x.res) || {}).syn === r.id).length : 0;
  const parts = [nRes && t('{0} résidence(s)', nRes), nDoc && t('{0} document(s)', nDoc), nAss && t('{0} prise(s) en charge', nAss), nCli && t('{0} client(s)', nCli)].filter(Boolean);
  const what = { syn: 'Mettre à la corbeille le syndic / la gérance « {0} » ?', res: 'Mettre à la corbeille la résidence « {0} » ?', cli: 'Mettre à la corbeille le client « {0} » ?' }[c];
  const sub = c === 'res' ? synName(r.syn) : c === 'cli' ? resName(r.res) : '';
  return [t(what, r.nom), sub ? (c === 'res' ? '🏢 ' : '🏠 ') + sub : '', parts.length ? '⚠️ ' + t('Lié à : {0}.', parts.join(' · ')) : '',
    parts.length ? t('Ces éléments restent dans LGR (rien n’est effacé) ; vous pourrez tout restaurer depuis la corbeille.') : t(RESTORE_TXT)].filter(Boolean).join('\n');
}
const getAny = (id) => get('doc', id) || get('ass', id);
const colOf = (d) => (d && d.type === 'ass' ? 'ass' : 'doc');
const resAddr = (r) => r ? [[r.rue, r.num].filter(Boolean).join(' '), [r.cp, r.ville].filter(Boolean).join(' '), r.pays && r.pays !== 'Luxembourg' ? r.pays : ''].filter(Boolean).join(', ') : '';
const docTitle = (d) => d.type === 'ass' ? `${t('Ass.')} ${d.cie || ''} ${d.no || '—'}`.replace(/\s+/g, ' ') : `${t(TYPES[d.type])} ${d.no || '—'}`;
const fileName = (d) => (d.file && d.file.name) || 'document';

// ── Toast et feuilles (modales) ──
function toast(m, ms = 2800) { const el = $('#toast'); el.textContent = m; el.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('on'), ms); }
const sheets = [];
function sheet(html, { wide = false, onClose } = {}) {
  const el = document.createElement('div'); el.className = 'sheetbg';
  el.innerHTML = `<div class="sheet${wide ? ' wide' : ''}" role="dialog">${html}</div>`;
  document.body.appendChild(el); sheets.push({ el, onClose });
  el.addEventListener('mousedown', (e) => { if (e.target === el) closeSheet(); });
  translate(el);
  const f = el.querySelector('input:not([type=hidden]):not([type=checkbox]):not([type=file]),select,textarea'); if (f && matchMedia('(pointer:fine)').matches) f.focus();
  return el.firstElementChild;
}
function closeSheet() { const s = sheets.pop(); if (s) { s.el.remove(); if (s.onClose) s.onClose(); } }
addEventListener('keydown', (e) => { if (e.key === 'Escape' && sheets.length && !$('.zoomov')) closeSheet(); });
function ask(msg, { ok = 'OK', cancel = 'Annuler', danger = false } = {}) {
  return new Promise((res) => {
    const s = sheet(`<p class="askmsg">${esc(t(msg))}</p><div class="row end"><button class="btn g" data-a="no">${esc(t(cancel))}</button><button class="btn ${danger ? 'danger' : ''}" data-a="yes">${esc(t(ok))}</button></div>`, { onClose: () => res(false) });
    s.addEventListener('click', (e) => { const a = e.target.closest('[data-a]'); if (!a) return; const v = a.dataset.a === 'yes'; sheets.at(-1).onClose = null; closeSheet(); res(v); });
  });
}
// traduction des textes fixes déjà dans le HTML (attribut data-t ou texte des éléments marqués)
function translate(root) {
  if (LANG === 'fr') return;
  $$('[placeholder]', root).forEach((e) => { e.placeholder = t(e.getAttribute('placeholder')); });
  $$('[data-tt]', root).forEach((e) => { e.title = t(e.dataset.tt); });
}

// ── Boot : écran du coffre ──
const app = $('#app');
async function boot() {
  document.documentElement.lang = LANG;
  if (await C.resume()) return start();
  if (await C.hasVault()) return lockScreen('unlock');
  lockScreen('welcome');
}
function langPills() { return `<div class="langs">${LANGS.map((l) => `<button class="pill${l === LANG ? ' on' : ''}" data-lang="${l}">${l.toUpperCase()}</button>`).join('')}</div>`; }
function brandBlock() { return `<div class="lk-brand"><div class="lk-logo">LGR</div><div class="lk-name">Lux Gestion Résidences</div><div class="lk-sub">${esc(t('Résidences & Syndics'))}</div></div>`; }
function lockScreen(mode, extra = {}) {
  document.body.classList.add('locked');
  const errs = { badpass: 'Clé incorrecte.', offline: 'Pas de connexion : impossible de joindre le serveur.', novault: 'Aucun coffre LGR sur le serveur pour l’instant.', locked: 'Trop d’essais : réessayez dans 15 minutes.', server: 'Le serveur ne répond pas correctement. Réessayez.', norecovery: 'Pas de clé de secours pour ce coffre.' };
  let body = '';
  if (mode === 'welcome') body = `<h2>${esc(t('Bienvenue'))}</h2><p class="mut">${esc(t('Votre archive de devis, rapports et factures, chiffrée sur cet appareil et synchronisée entre vos appareils.'))}</p>
    <button class="btn big" data-a="new">🔐 ${esc(t('Créer mon coffre LGR'))}</button>
    <button class="btn g big" data-a="have">☁️ ${esc(t('J’ai déjà un coffre (autre appareil)'))}</button>`;
  if (mode === 'new') body = `<h2>${esc(t('Créer mon coffre'))}</h2><p class="mut">${esc(t('Choisissez une clé d’accès : une phrase longue que vous retenez (au moins 10 caractères). Personne ne peut la retrouver pour vous, nous non plus.'))}</p>
    <form data-f="new"><label>${esc(t('Clé d’accès'))}<input name="p1" type="password" autocomplete="new-password" required minlength="10"></label><div class="meter"><i></i></div>
    <label>${esc(t('Répétez la clé'))}<input name="p2" type="password" autocomplete="new-password" required></label>
    <div class="err"></div><button class="btn big">${esc(t('Créer le coffre'))}</button><button type="button" class="btn g" data-a="back">‹ ${esc(t('Retour'))}</button></form>`;
  if (mode === 'code') body = `<h2>🧩 ${esc(t('Votre clé de secours'))}</h2><p class="mut">${esc(t('Si vous oubliez la clé d’accès, seule cette clé de secours ouvre le coffre. Notez-la ou imprimez-la et gardez-la en lieu sûr.'))}</p>
    <div class="rcode">${esc(extra.code)}</div><div class="row"><button class="btn g" data-a="copy">📋 ${esc(t('Copier'))}</button><button class="btn g" data-a="printcode">🖨️ ${esc(t('Imprimer'))}</button></div>
    <label class="chk"><input type="checkbox" name="noted"> ${esc(t('Je l’ai notée en lieu sûr'))}</label><button class="btn big" data-a="codeok" disabled>${esc(t('Continuer'))} →</button>`;
  if (mode === 'unlock' || mode === 'have' || mode === 'rec') {
    const rec = mode === 'rec';
    body = `<h2>${esc(t(rec ? 'Ouvrir avec la clé de secours' : mode === 'have' ? 'Ouvrir mon coffre' : 'Déverrouiller'))}</h2>
    ${mode === 'have' ? `<p class="mut">${esc(t('Entrez la clé d’accès choisie sur votre autre appareil : le coffre et les documents arrivent du serveur.'))}</p>` : ''}
    <form data-f="unlock" data-rec="${rec ? 1 : ''}"><label>${esc(t(rec ? 'Clé de secours' : 'Clé d’accès'))}<input name="p" type="${rec ? 'text' : 'password'}" autocomplete="${rec ? 'off' : 'current-password'}" required ${rec ? 'placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX"' : ''}></label>
    <label class="chk"><input type="checkbox" name="keep" checked> ${esc(t('Rester connecté sur cet appareil'))}</label>
    <div class="err"></div><button class="btn big">${esc(t('Ouvrir'))}</button></form>
    <div class="row center small">${rec ? `<button class="lnk" data-a="unlock">${esc(t('J’ai ma clé d’accès'))}</button>` : `<button class="lnk" data-a="rec">🧩 ${esc(t('Clé d’accès oubliée ?'))}</button>`}${mode === 'unlock' ? `<button class="lnk" data-a="other">☁️ ${esc(t('Ouvrir un autre coffre (celui du serveur)'))}</button>` : ''}${mode === 'have' ? `<button class="lnk" data-a="back">‹ ${esc(t('Retour'))}</button>` : ''}</div>`;
  }
  app.innerHTML = `<div class="lockwrap"><div class="lockcard">${langPills()}${brandBlock()}${body}</div></div>`;
  translate(app);
  const card = $('.lockcard');
  const busy = (f, on) => { const b = f.querySelector('button:not([type=button])'); if (b) { b.disabled = on; b.classList.toggle('busy', on); } };
  card.onclick = async (e) => {
    const a = e.target.closest('[data-a],[data-lang]'); if (!a) return;
    if (a.dataset.lang) { LANG = a.dataset.lang; ls.set('lgrLang', LANG); document.documentElement.lang = LANG; return lockScreen(mode, extra); }
    const k = a.dataset.a;
    if (k === 'new') lockScreen('new'); else if (k === 'have') lockScreen('have'); else if (k === 'back') lockScreen('welcome');
    else if (k === 'rec') lockScreen('rec'); else if (k === 'unlock') lockScreen((await C.hasVault()) ? 'unlock' : 'have');
    else if (k === 'copy') { navigator.clipboard?.writeText(extra.code).then(() => toast(t('Copié'))); }
    else if (k === 'printcode') printHtml(`<h2>LGR · Lux Gestion Résidences</h2><p>${esc(t('Clé de secours du coffre'))}</p><p style="font:700 22pt monospace;letter-spacing:.05em">${esc(extra.code)}</p><p>${esc(t('À garder en lieu sûr. Elle ouvre le coffre si la clé d’accès est oubliée.'))}</p><p>${dmy(today())}</p>`);
    else if (k === 'codeok') { await C.remember(true); start(); }
    else if (k === 'other') { if (await ask('Le coffre de cet appareil est mis de côté (rien n’est effacé). Ensuite, entrez la clé d’accès du coffre de votre autre appareil : les documents arrivent du serveur.', { ok: 'Continuer' })) { await C.setAsideVault(); lockScreen('have'); } }
  };
  card.onchange = (e) => { if (e.target.name === 'noted') $('[data-a=codeok]').disabled = !e.target.checked; };
  card.oninput = (e) => { if (e.target.name === 'p1') { const s = passphraseStrength(e.target.value); $('.meter i').style.width = (s * 25) + '%'; $('.meter').dataset.s = s; } };
  card.onsubmit = async (e) => {
    e.preventDefault(); const f = e.target, err = f.querySelector('.err'); err.textContent = '';
    if (f.dataset.f === 'new') {
      if (f.p1.value.length < 10) { err.textContent = t('Au moins 10 caractères.'); return; }
      if (f.p1.value !== f.p2.value) { err.textContent = t('Les deux clés ne sont pas identiques.'); return; }
      busy(f, true);
      try { const code = await C.createVault(f.p1.value); lockScreen('code', { code }); } catch (x) { console.error(x); err.textContent = t('Erreur : {0}', x.message); busy(f, false); }
    } else {
      busy(f, true);
      try { await C.unlock(f.p.value.trim() && f.dataset.rec ? f.p.value.trim() : f.p.value, { recovery: !!f.dataset.rec }); await C.remember(f.keep.checked); start(); }
      catch (x) { err.textContent = t(errs[x.message] || 'Erreur : {0}', x.message); busy(f, false); }
    }
  };
}

// ── L'app ouverte ──
let F = ls.get('lgrFilters', null) || {};
F = { q: '', type: '', per: 'all', y: new Date().getFullYear(), from: '', to: '', syn: '', res: '', st: '', ...F, q: '' };
let SEL = '', SORT = ls.get('lgrSort', { k: 'date', d: -1 }), LIMIT = 200;
let started = false;
function start() {
  document.body.classList.remove('locked');
  if (started) { app.innerHTML = shellHtml(); render(); C.sync(); return; }
  started = true;
  app.innerHTML = shellHtml();
  C.onChange((w) => { if (w === 'status') side(); else if (!document.querySelector('.sheetbg')) render(); else side(); });
  addEventListener('hashchange', render);
  app.addEventListener('click', onClick);
  app.addEventListener('input', onInput);
  app.addEventListener('change', onInput);
  dragDrop();
  render();
  C.serverMeta().then(() => { side(); C.sync(); });
}
const shellHtml = () => `<aside class="side"></aside><main class="main" id="main"></main><section class="prev" id="prev"></section>
  <nav class="tabs" id="tabs"></nav><button class="fab" data-a="add" aria-label="＋ Document">＋</button>
  <div class="dropzone" id="drop"><div>📥 ${esc(t('Déposez les fichiers ici'))}</div></div>`;
const route = () => (location.hash.replace(/^#\/?/, '') || 'docs').split('/');
function render() {
  if (document.body.classList.contains('locked') || !$('#main')) return;
  const [r, id] = route();
  document.body.dataset.view = r;
  side(); tabs();
  const main = $('#main');
  if (r === 'dossier' && id) { main.innerHTML = ''; viewDossier(main, id); translate(main); document.body.classList.remove('gridview'); return; }
  if (r === 'doc' && id) { SEL = id; main.innerHTML = ''; viewDoc(main, id); $('#prev').innerHTML = ''; return; }
  VIEW = ls.get('lgrView', 'list'); TS = ls.get('lgrTile', 260);
  const V = { stats: viewStats, relier: viewRelier, import: viewImport, ass: viewAss, clients: viewClients, docs: viewDocs, syndics: viewSyndics, residences: viewResidences, dossiers: viewDossiers, recap: viewRecap, reglages: viewReglages, corbeille: viewTrash }[r] || viewDocs;
  V(main);
  translate(main);
  if ($('[data-th]', main)) loadThumbs(main);
  document.body.classList.toggle('gridview', VIEW === 'grid' && r === 'docs');
  const wantPrev = ((r === 'docs' && VIEW !== 'grid') || r === 'ass') && innerWidth >= 1100, cur = SEL && getAny(SEL);
  if (wantPrev && cur && colOf(cur) === (r === 'ass' ? 'ass' : 'doc')) preview($('#prev'), SEL); else $('#prev').innerHTML = wantPrev ? `<div class="empty">${esc(t('Choisissez un document pour le voir ici.'))}</div>` : '';
}
function side() {
  const s = S.db.soc || {}, el = $('.side'); if (!el) return;
  const r = route()[0];
  const n = (k) => `<a class="nav${r === k || (k === 'docs' && r === 'doc') || (k === 'dossiers' && r === 'dossier') ? ' on' : ''}" href="#/${k}">`;
  el.innerHTML = `<button class="soc" data-a="soc" data-tt="Personnaliser : logo, société, thème">${s.logo ? `<img src="${esc(s.logo)}" alt="">` : `<span class="nologo">${esc(t('Votre logo'))}</span>`}<span class="socn"><b>${esc(s.nom || t('Votre société'))}</b><small>${esc(s.adresse || t('adresse · contact'))}</small></span><span class="pen">✏️</span></button>
    <div class="brand">LGR<small>Lux Gestion Résidences</small></div>
    ${n('docs')}<img class="navimg" src="./icons/docs-96.webp" alt=""> ${esc(t('Documents'))}</a>${n('syndics')}🏢 ${esc(t('Syndics & gérances'))}</a>${n('residences')}<img class="navimg" src="./icons/res-96.webp" alt=""> ${esc(t('Résidences'))}</a>${n('dossiers')}<img class="navimg" src="./icons/dos-96.webp" alt=""> ${esc(t('Dossiers d’intervention'))}</a>${n('relier')}🧩 ${esc(t('À relier'))}${(() => { const k = alone().length; return k ? ` <span class="navc">${k}</span>` : ''; })()}</a>${n('ass')}<img class="navimg" src="./icons/ass-96.webp" alt=""> ${esc(t('Assurances'))}</a>${n('clients')}<img class="navimg" src="./icons/cli-96.webp" alt=""> ${esc(t('Clients'))}</a>${n('import')}📥 ${esc(t('Importer'))}</a>${n('recap')}<img class="navimg" src="./icons/recap-96.webp" alt=""> ${esc(t('Récapitulatifs'))}</a>${n('stats')}<img class="navimg" src="./icons/stats-96.webp" alt=""> ${esc(t('Statistiques'))}</a>
    ${(() => { const syns = live('syn').sort((a, b) => a.nom.localeCompare(b.nom)), cnt = {}, shut = !!ls.get('lgrSynShut', false); live('doc').forEach((d) => { cnt[d.syn] = (cnt[d.syn] || 0) + 1; });
      return `<button class="sec secbtn" data-a="togsyn" aria-expanded="${!shut}"><span class="car">${shut ? '▸' : '▾'}</span> ${esc(t('Mes syndics'))} <span class="mut">· ${syns.length}</span></button>${shut ? '' : `<div class="synlist">${syns.map((x) => `<a class="nav sm${F.syn === x.id && r === 'docs' ? ' on' : ''}" href="#/docs" data-a="fsyn" data-id="${x.id}">${esc(x.nom)} <span class="mut">· ${cnt[x.id] || 0}</span></a>`).join('') || `<div class="mut small pad">${esc(t('Aucun pour l’instant'))}</div>`}</div>`}`; })()}
    <div class="grow"></div>${syncBadge()}${n('reglages')}⚙️ ${esc(t('Réglages'))}</a><button class="nav out" data-a="lock">🚪 ${esc(t('Se déconnecter'))}</button><div class="ver">LGR v${VERSION}</div><div class="ver" style="font-size:9.5px;opacity:.7">Conception · Giovanni Luca Desiati · ALJADY RECORDS LTD</div><button class="mout" data-a="lock" aria-label="${esc(t('Se déconnecter'))}">🚪</button>`;
}
function syncBadge() {
  const m = S.meta || {};
  let txt, cls;
  if (!m.onServer) { txt = S.server === 'none' ? t('Synchronisation à activer') : t('Sur cet appareil seulement'); cls = 'warn'; }
  else if (!S.online) { txt = t('Hors ligne · enregistré ici'); cls = 'warn'; }
  else if (S.err === 'auth') { txt = t('Clé changée ailleurs : reconnectez-vous'); cls = 'bad'; }
  else if (S.err) { txt = t('Synchronisation en attente'); cls = 'warn'; }
  else { txt = S.lastSync ? t('Synchronisé') + ' · ' + new Date(S.lastSync).toLocaleTimeString(LOC[LANG], { hour: '2-digit', minute: '2-digit' }) : t('Synchronisation…'); cls = 'ok'; }
  return `<a class="syncb ${cls}" href="#/reglages">☁️ ${esc(txt)}</a>`;
}
function tabs() {
  const r = route()[0], el = $('#tabs');
  const T = [['docs', '<img class="tabimg" src="./icons/docs-96.webp" alt="">', 'Documents'], ['syndics', '🏢', 'Syndics'], ['residences', '<img class="tabimg" src="./icons/res-96.webp" alt="">', 'Résidences'], ['ass', '<img class="tabimg" src="./icons/ass-96.webp" alt="">', 'Assur.'], ['recap', '<img class="tabimg" src="./icons/recap-96.webp" alt="">', 'Récap.'], ['reglages', '⚙️', 'Réglages']];
  el.innerHTML = T.map(([k, i, l]) => `<a href="#/${k}" class="${r === k || (k === 'docs' && r === 'doc') || (k === 'ass' && r === 'clients') ? 'on' : ''}"><span>${i}</span>${esc(t(l))}</a>`).join('');
}

// ── Filtres et recherche ──
function period(f) {
  const y = +f.y || new Date().getFullYear(), now = new Date();
  const ym = (yy, m) => `${yy}-${String(m).padStart(2, '0')}`;
  const lastDay = (yy, m) => new Date(yy, m, 0).getDate();
  const R = (a, b) => [a, b];
  switch (f.per) {
    case 'm0': return R(ym(now.getFullYear(), now.getMonth() + 1) + '-01', ym(now.getFullYear(), now.getMonth() + 1) + '-' + lastDay(now.getFullYear(), now.getMonth() + 1));
    case 'm1': { const d = new Date(now.getFullYear(), now.getMonth() - 1, 1); return R(ym(d.getFullYear(), d.getMonth() + 1) + '-01', ym(d.getFullYear(), d.getMonth() + 1) + '-' + lastDay(d.getFullYear(), d.getMonth() + 1)); }
    case 'q1': case 'q2': case 'q3': case 'q4': { const q = +f.per[1]; return R(ym(y, q * 3 - 2) + '-01', ym(y, q * 3) + '-' + lastDay(y, q * 3)); }
    case 's1': return R(y + '-01-01', y + '-06-30');
    case 's2': return R(y + '-07-01', y + '-12-31');
    case 'y': return R(y + '-01-01', y + '-12-31');
    case 'custom': return R(f.from || '0000', f.to || '9999');
    default: return null;
  }
}
const perLabel = (f) => {
  const y = f.y; const L = { all: t('Toutes les dates'), m0: t('Ce mois-ci'), m1: t('Le mois dernier'), q1: `${t('T1')} ${y}`, q2: `${t('T2')} ${y}`, q3: `${t('T3')} ${y}`, q4: `${t('T4')} ${y}`, s1: `${t('1er semestre')} ${y}`, s2: `${t('2e semestre')} ${y}`, y: `${t('Année')} ${y}`, custom: `${dmy(f.from)} → ${dmy(f.to)}` };
  return L[f.per] || L.all;
};
const hayCache = new Map();
function hay(d) {
  const dk = d.dos ? (get('dos', d.dos) || {}).u : 0, c = hayCache.get(d.id); if (c && c.u === d.u && c.dk === dk) return c.h;
  const r = get('res', d.res) || {}, s = get('syn', d.syn) || {};
  const h = norm([TYPES[d.type], t(TYPES[d.type]), TYPE_LONG[d.type], t(TYPE_LONG[d.type]), d.no, s.nom, r.nom, resAddr(r), d.objet, d.notes, d.montant != null ? String(d.montant).replace('.', ',') : '', d.montant, dmy(d.date), d.date, stLabel(d), t(stLabel(d)), fileName(d), d.txt, d.cie, d.police, cliName(d.cli), d.dos ? 'dossier ' + dosNo(d.dos) + ' ' + ((get('dos', d.dos) || {}).refAss || '') : '', d.type === 'ass' ? 'assurance prise en charge sinistre' : ''].join(' '));
  hayCache.set(d.id, { u: d.u, dk, h }); return h;
}
function filterDocs(f) {
  const p = period(f), q = norm(f.q).split(/\s+/).filter(Boolean);
  const src = f.type === 'ass' ? live('ass') : f.type ? live('doc') : [...live('doc'), ...live('ass')];
  let out = src.filter((d) => (!f.type || d.type === f.type) && (!f.syn || d.syn === f.syn) && (!f.res || d.res === f.res) && (!f.cli || d.cli === f.cli) && (!f.st || d.st === f.st) && (!p || (d.date >= p[0] && d.date <= p[1])) && (!q.length || q.every((w) => hay(d).includes(w))));
  const k = SORT.k, dir = SORT.d;
  const val = (d) => k === 'montant' ? (d.montant ?? -1) : k === 'no' ? norm(d.no) : k === 'res' ? norm(resName(d.res)) : k === 'type' ? d.type : (d.date || '') + (d.added || '');
  out.sort((a, b) => (val(a) > val(b) ? 1 : val(a) < val(b) ? -1 : 0) * dir);
  return out;
}
function totals(list) {
  const fac = list.filter((d) => d.type === 'fac');
  const sum = (l) => l.reduce((n, d) => n + (d.montant || 0), 0);
  return { n: list.length, fac: sum(fac), apayer: sum(fac.filter((d) => d.st === 'apayer')), payee: sum(fac.filter((d) => d.st === 'payee')), dev: sum(list.filter((d) => d.type === 'dev')), devAcc: sum(list.filter((d) => d.type === 'dev' && d.st === 'accepte')) };
}
function filterBar(f, { prefix = 'f' } = {}) {
  const syns = live('syn').sort((a, b) => a.nom.localeCompare(b.nom));
  const ress = live('res').filter((r) => !f.syn || r.syn === f.syn).sort((a, b) => a.nom.localeCompare(b.nom));
  const years = [...new Set([new Date().getFullYear(), ...live('doc').map((d) => +String(d.date).slice(0, 4)).filter(Boolean)])].sort((a, b) => b - a);
  const stOpts = f.type ? Object.entries(STATES[f.type] || {}) : [...new Map([...Object.entries(STATES.fac), ...Object.entries(STATES.dev), ...Object.entries(STATES.ass)]).entries()];
  const chip = (v, l) => `<button class="chip${f.type === v ? ' on' : ''}" data-a="${prefix}type" data-v="${v}">${esc(t(l))}</button>`;
  return `<div class="chips">${chip('', 'Tous')}${chip('fac', 'Fac.')}${chip('dev', 'Dev.')}${chip('rap', 'Rap.')}${chip('ass', 'Ass.')}
    <select class="chip sel" data-f="${prefix}" name="per">${[['all', 'Toutes les dates'], ['m0', 'Ce mois-ci'], ['m1', 'Le mois dernier'], ['q1', 'T1'], ['q2', 'T2'], ['q3', 'T3'], ['q4', 'T4'], ['s1', '1er semestre'], ['s2', '2e semestre'], ['y', 'Année'], ['custom', 'Du… au…']].map(([v, l]) => `<option value="${v}"${f.per === v ? ' selected' : ''}>📅 ${esc(t(l))}</option>`).join('')}</select>
    ${/^(q|s|y)/.test(f.per) ? `<select class="chip sel" data-f="${prefix}" name="y">${years.map((y) => `<option${+f.y === y ? ' selected' : ''}>${y}</option>`).join('')}</select>` : ''}
    ${f.per === 'custom' ? `<input class="chip sel" type="date" data-f="${prefix}" name="from" value="${esc(f.from)}"><input class="chip sel" type="date" data-f="${prefix}" name="to" value="${esc(f.to)}">` : ''}
    <select class="chip sel" data-f="${prefix}" name="syn"><option value="">🏢 ${esc(t('Tous les syndics'))}</option>${syns.map((s) => `<option value="${s.id}"${f.syn === s.id ? ' selected' : ''}>${esc(s.nom)}</option>`).join('')}</select>
    <select class="chip sel" data-f="${prefix}" name="res"><option value="">🏠 ${esc(t('Toutes les résidences'))}</option>${ress.map((r) => `<option value="${r.id}"${f.res === r.id ? ' selected' : ''}>${esc(r.nom)}</option>`).join('')}</select>
    ${live('cli').length ? `<select class="chip sel" data-f="${prefix}" name="cli"><option value="">👤 ${esc(t('Tous les clients'))}</option>${live('cli').sort((a, b) => a.nom.localeCompare(b.nom)).map((c) => `<option value="${c.id}"${f.cli === c.id ? ' selected' : ''}>${esc(c.nom)}</option>`).join('')}</select>` : ''}
    <select class="chip sel" data-f="${prefix}" name="st"><option value="">● ${esc(t('Tous les états'))}</option>${stOpts.map(([v, l]) => `<option value="${v}"${f.st === v ? ' selected' : ''}>● ${esc(t(l))}</option>`).join('')}</select>
    ${f.type || f.per !== 'all' || f.syn || f.res || f.cli || f.st ? `<button class="chip clr" data-a="${prefix}clear">✕ ${esc(t('Effacer les filtres'))}</button>` : ''}</div>`;
}
const tag = (d) => `<span class="tag t-${d.type}">${esc(t(TYPES[d.type]))}</span>`;
const stTag = (d) => stLabel(d) ? `<span class="st ${stClass(d)}">● ${esc(t(stLabel(d)))}</span>` : '<span class="st mut">—</span>';

// ── Vue : documents ──
function viewDocs(main) {
  const list = filterDocs(F), tot = totals(list);
  const th = (k, l, cls = '') => `<th class="${cls} sortable${SORT.k === k ? ' on' : ''}" data-a="sort" data-k="${k}">${esc(t(l))}${SORT.k === k ? (SORT.d > 0 ? ' ▲' : ' ▼') : ''}</th>`;
  const none = !live('doc').length;
  const nq = norm(F.q).trim();
  const clis = F.cli ? [get('cli', F.cli)].filter(Boolean) : nq.length >= 3 ? live('cli').filter((c) => nq.split(/\s+/).every((w) => norm(c.nom + ' ' + resName(c.res)).includes(w))).slice(0, 3) : [];
  main.innerHTML = `<div class="mhead"><img class="recapav" src="./icons/docs-320.webp" alt=""><h2>${esc(t('Documents'))}</h2><span class="mut small">${esc(perLabel(F))}</span><span class="grow"></span>
    <span class="row viewsw"><button class="chip${VIEW === 'list' ? ' on' : ''}" data-a="view" data-v="list">☰ ${esc(t('Liste'))}</button><button class="chip${VIEW === 'grid' ? ' on' : ''}" data-a="view" data-v="grid">▦ ${esc(t('Vignettes'))}</button></span></div>
  <div class="search"><span>🔍</span><input id="q" type="search" placeholder="Rechercher : client, n°, n° de dossier, résidence, syndic, assurance, mot du document…" value="${esc(F.q)}" autocomplete="off"></div>
  ${filterBar(F)}
  ${clis.map(clientCard).join('')}
  ${none ? emptyDocs() : list.length && VIEW === 'grid' ? tilesHtml(list.slice(0, LIMIT)) + (list.length > LIMIT ? `<button class="btn g wide" data-a="more">${esc(t('Afficher plus ({0} de plus)', list.length - LIMIT))}</button>` : '') : list.length ? `<table class="docs"><thead><tr>${th('type', 'Type')}${th('no', 'N°')}${th('res', 'Résidence · syndic')}${th('date', 'Date')}${th('montant', 'Montant', 'r')}<th>${esc(t('État'))}</th><th class="xc"></th></tr></thead><tbody>
    ${list.slice(0, LIMIT).map((d) => `<tr class="${d.id === SEL ? 'sel' : ''}" data-a="open" data-id="${d.id}"><td>${tag(d)}</td><td><b>${esc(d.no || '—')}</b>${d.dos ? ' <span class="mut" title="dossier">🔗</span>' : ''}</td><td>${esc(resName(d.res) || '—')}<div class="mut small">${esc([cliName(d.cli), synName(d.syn), d.cie].filter(Boolean).join(' · '))}${d.objet ? ' · ' + esc(d.objet) : ''}</div></td><td>${dmy(d.date)}</td><td class="r">${money(d.montant)}</td><td>${stTag(d)}</td><td class="xc"><span class="xdel" role="button" data-a="del" data-id="${d.id}" data-tt="Mettre à la corbeille">✕</span></td></tr>`).join('')}
    </tbody></table>${list.length > LIMIT ? `<button class="btn g wide" data-a="more">${esc(t('Afficher plus ({0} de plus)', list.length - LIMIT))}</button>` : ''}`
    : `<div class="empty">${esc(t('Aucun document ne correspond.'))}</div>`}
  <div class="bar"><span class="small">${esc((tot.n === 1 ? t('1 document') : t('{0} documents', tot.n)))}<br>${esc(t('factures {0} · à payer {1}', money(tot.fac), money(tot.apayer)))}</span>
  <span class="row wrap"><button class="btn g" data-a="xls">⬇️ Excel</button><button class="btn g" data-a="pdf">🖨️ PDF</button><button class="btn" data-a="add">＋ ${esc(t('Document'))}</button>${VIEW === 'grid' ? zoomBar() : ''}</span></div>`;
}
// ── fiche « tout sur un client » (recherche) ──
function clientCard(c) {
  const r = get('res', c.res), sy = r ? get('syn', r.syn) : null;
  const all = [...live('doc'), ...live('ass')];
  const doss = [...new Set(all.filter((d) => d.cli === c.id && d.dos).map((d) => d.dos))];
  const loose = all.filter((d) => d.cli === c.id && !d.dos);
  return `<div class="card clicard"><div class="row between"><div><div class="mut small">👤 ${esc(t('Client'))} · ${esc(t(CLI_TYPES[c.type] || 'Autre'))}</div><div class="cbig">${esc(c.nom)}</div>
    <div class="mut small">${r ? '🏠 ' + esc(r.nom) + (resAddr(r) ? ', ' + esc(resAddr(r)) : '') : ''}${sy ? ' · 🏢 ' + esc(sy.nom) : ''}${c.tel ? ' · 📞 ' + esc(c.tel) : ''}${c.email ? ' · ✉️ ' + esc(c.email) : ''}</div></div>
    <span class="row"><button class="chip on" data-a="cliRecap" data-id="${c.id}">📊 ${esc(t('Récapitulatif du client'))}</button><button class="chip" data-a="acli" data-id="${c.id}">🛡️ ${esc(t('Prises en charge'))}</button></span></div>
    ${doss.map((dos) => { const l = all.filter((x) => x.dos === dos), first = l.find((x) => x.type !== 'ass') || l[0], fac = l.filter((x) => x.type === 'fac'), ass = l.filter((x) => x.type === 'ass');
      return `<div class="clidos">${chain(first)}${ass.map((a) => `<div class="small">🛡️ ${esc(a.cie || t('Assurance'))} ${esc(a.no || '')} : ${esc(t('pris en charge'))} <b>${money(a.montant)}</b> ${stTag(a)}${a.franchise != null ? ` · ${esc(t('Franchise'))} ${money(a.franchise)}` : ''}</div>`).join('')}${fac.map((x) => `<div class="small">💶 ${esc(t('Facture'))} ${esc(x.no)} : <b>${money(x.montant)}</b> ${stTag(x)}</div>`).join('')}</div>`; }).join('')}
    ${loose.length ? `<div class="small mut">${esc(t('Hors dossier'))} : ${loose.map((x) => `<button class="lnk" data-a="go" data-id="${x.id}">${esc(docTitle(x))}</button>`).join(' · ')}</div>` : ''}
    ${!doss.length && !loose.length ? `<div class="small mut">${esc(t('Aucun document lié à ce client pour l’instant.'))}</div>` : ''}</div>`;
}
// ── vignettes 1re page + étiquette ──
// barre de zoom en bas à droite (comme Word) : plus grand = moins de documents par ligne, jusqu'à un seul
const zoomBar = () => `<div class="zoombar"><button data-a="tz" data-v="-1" aria-label="−">−</button><input id="tsize" type="range" min="140" max="1200" step="20" value="${TS}" aria-label="Zoom"><button data-a="tz" data-v="1" aria-label="+">＋</button><span id="tzv">${Math.round(TS / 2.6)} %</span></div>`;
function tilesHtml(list) {
  return `<div class="tiles" style="--tile:${TS}px">${list.map((d) => `<button class="tile${d.id === SEL ? ' sel' : ''}" data-a="big" data-id="${d.id}"><span class="xdel" role="button" data-a="del" data-id="${d.id}" data-tt="Mettre à la corbeille">✕</span><div class="timg"${d.file ? ` data-th="${d.id}"` : ''}><span class="tico">${d.file ? (kindOf(d.file.mime, d.file.name) === 'file' ? (/xls|sheet|csv/i.test(d.file.mime + d.file.name) ? '📊' : '📝') : '⏳') : '—'}</span></div>
    <div class="tlbl">${tag(d.type === 'ass' && d.cie ? { ...d, type: 'ass' } : d)}${d.type === 'ass' && d.cie ? `<b>${esc(d.cie)}</b> ` : ''}<b>${esc(d.no || '—')}</b> · ${dmy(d.date)}<br><span class="mut">${esc([resName(d.res), cliName(d.cli), synName(d.syn)].filter(Boolean).join(' · '))}</span><br>${d.montant != null ? `<b>${money(d.montant)}</b> ` : ''}${stTag(d)}${d.dos ? ` <span class="mut">· 🔗 ${esc(dosNo(d.dos) || '')}</span>` : ''}</div></button>`).join('')}</div>`;
}
const thumbUrls = new Map(); let thumbQ = [], thumbBusy = 0, thumbObs = null;
async function makeThumb(d) {
  const fid = d.file.id;
  if (thumbUrls.has(fid)) return thumbUrls.get(fid);
  let bytes = await C.thumbGet(fid).catch(() => null);
  if (!bytes) {
    const v = await fileView(d);
    if (v.kind === 'file') return '';
    const src = v.kind === 'pdf' ? await pdfPageUrl(v.pdf, 1, 500) : v.raw;
    const img = new Image(); img.src = src; await img.decode();
    const k = Math.min(1, 500 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
    if (v.kind === 'pdf') URL.revokeObjectURL(src);
    bytes = new Uint8Array(await (await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.82))).arrayBuffer());
    C.thumbSet(fid, bytes).catch(() => {});
  }
  const u = URL.createObjectURL(new Blob([bytes], { type: 'image/jpeg' })); thumbUrls.set(fid, u); return u;
}
function pumpThumbs() {
  while (thumbBusy < 2 && thumbQ.length) {
    const el = thumbQ.shift(), d = getAny(el.dataset.th); if (!d || !d.file || !el.isConnected) continue;
    thumbBusy++;
    makeThumb(d).then((u) => { if (u && el.isConnected) el.innerHTML = `<img alt="" src="${u}">`; else if (el.isConnected) el.querySelector('.tico').textContent = '📄'; })
      .catch(() => { if (el.isConnected) el.querySelector('.tico').textContent = '⚠️'; }).finally(() => { thumbBusy--; pumpThumbs(); });
  }
}
function loadThumbs(root) {
  if (thumbObs) thumbObs.disconnect(); thumbQ = [];
  thumbObs = new IntersectionObserver((es) => { es.forEach((e) => { if (e.isIntersecting) { thumbObs.unobserve(e.target); thumbQ.push(e.target); } }); pumpThumbs(); }, { rootMargin: '300px' });
  $$('[data-th]', root).forEach((el) => thumbObs.observe(el));
}
// ── en grand : étiquette en haut, ‹ › pour passer au document suivant ──
const bigLabel = (d) => `${tag(d)}<b>${esc(d.type === 'ass' ? (d.cie || '') + ' ' + (d.no || '') : d.no || '—')}</b> <span class="mut">· ${dmy(d.date)}${resName(d.res) ? ' · ' + esc(resName(d.res)) : ''}${cliName(d.cli) ? ' · ' + esc(cliName(d.cli)) : ''}${synName(d.syn) ? ' · ' + esc(synName(d.syn)) : ''} ·</span> <b>${money(d.montant)}</b> ${stTag(d)}${d.dos ? ` <span class="mut">· 🔗 ${esc(t('Dossier'))} ${esc(dosNo(d.dos))}</span>` : ''}`;
const fileSvg = (d) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="600" height="800"><rect width="600" height="800" fill="#fff"/><text x="300" y="360" font-size="90" text-anchor="middle">${d.file ? '📝' : '—'}</text><text x="300" y="460" font-family="sans-serif" font-size="22" text-anchor="middle" fill="#333">${esc(d.file ? d.file.name : '')}</text></svg>`);
function navIds(id) {
  const r = route()[0];
  const ids = (r === 'ass' ? filterAss(AF) : r === 'docs' ? filterDocs(F) : []).map((x) => x.id);
  return ids.includes(id) ? ids : [id];
}
async function openBig(id, ids = navIds(id), startPage = 1) {
  let i = Math.max(0, ids.indexOf(id));
  const mk = async (d, pg = 1) => {
    let v = null; try { v = d.file ? await fileView(d) : null; } catch { v = null; }
    const pdf = v && v.kind === 'pdf';
    return { src: !v || v.kind === 'file' ? fileSvg(d) : await pageUrl(v, pdf ? pg : 1), label: bigLabel(d), pages: pdf ? v.pages : 1, onPage: pdf ? (p) => pageUrl(v, p) : null, pos: ids.length > 1 ? `${i + 1} / ${ids.length} · ← →` : '', page: pg };
  };
  const first = await mk(getAny(id), startPage);
  translate(document.body);
  zoomView(first.src, { ...first, nav: ids.length > 1 ? async (dir) => { i = (i + dir + ids.length) % ids.length; SEL = ids[i]; return mk(getAny(ids[i])); } : null });
}
function emptyDocs() {
  const s = live('syn').length, r = live('res').length;
  return `<div class="welcome"><h3>${esc(t('Pour commencer'))}</h3><ol>
    <li class="${s ? 'done' : ''}"><button class="lnk" data-a="newsyn">🏢 ${esc(t('Ajoutez un syndic, une gérance ou une agence'))}</button></li>
    <li class="${r ? 'done' : ''}"><button class="lnk" data-a="newres">🏠 ${esc(t('Ajoutez ses résidences'))}</button></li>
    <li><button class="lnk" data-a="add">📄 ${esc(t('Ajoutez vos devis, rapports et factures'))}</button> <span class="mut small">${esc(t('(PDF, photos, Word, Excel — ou glissez-les sur la fenêtre)'))}</span></li>
    <li><button class="lnk" data-a="soc">✏️ ${esc(t('Mettez votre logo et vos coordonnées'))}</button></li></ol></div>`;
}

// ── Aperçu d'un document (panneau de droite ou plein écran sur téléphone) ──
const urls = new Map(); // id du fichier → { url, kind, pdf, pages }
async function fileView(d) {
  if (!d.file) return null;
  const c = urls.get(d.file.id); if (c) return c;
  const bytes = await C.readFile(d.file.id);
  const kind = kindOf(d.file.mime, d.file.name);
  const blob = new Blob([bytes], { type: d.file.mime || 'application/octet-stream' });
  const v = { kind, blob, raw: URL.createObjectURL(blob), pages: 1, pageUrls: {} };
  if (kind === 'pdf') { v.pdf = await openPdf(bytes); v.pages = v.pdf.numPages; }
  urls.set(d.file.id, v);
  if (urls.size > 12) { const [k, o] = urls.entries().next().value; URL.revokeObjectURL(o.raw); Object.values(o.pageUrls).forEach(URL.revokeObjectURL); o.pdf?.destroy(); urls.delete(k); }
  return v;
}
async function pageUrl(v, n) {
  if (v.kind !== 'pdf') return v.raw;
  if (!v.pageUrls[n]) v.pageUrls[n] = await pdfPageUrl(v.pdf, n, 3000);
  return v.pageUrls[n];
}
function chain(d) {
  if (!d.dos) return '';
  const order = { dev: 0, rap: 1, fac: 2, ass: 3 };
  const l = [...live('doc'), ...live('ass')].filter((x) => x.dos === d.dos).sort((a, b) => order[a.type] - order[b.type] || (a.date > b.date ? 1 : -1));
  return `<div class="dosno">🔗 ${esc(t('Dossier n°'))} <b>${esc(dosNo(d.dos) || '—')}</b> <button class="lnk" data-a="dosno" data-dos="${esc(d.dos)}" data-tt="Changer le numéro du dossier">✏️</button> <button class="lnk" data-a="dosopen" data-id="${esc(d.dos)}">📂 ${esc(t('Ouvrir le dossier'))}${dosPhotos(get('dos', d.dos)).length ? ' · 📷 ' + dosPhotos(get('dos', d.dos)).length : ''}</button></div><div class="chain">${l.map((x, i) => `${i ? '<span class="arr">→</span>' : ''}<button class="${x.id === d.id ? 'cur' : ''}" data-a="go" data-id="${x.id}">${esc(t(TYPES[x.type]))} <b>${esc(x.no || '—')}</b></button>`).join('')}</div>`;
}
function docInfo(d) {
  if (d.type === 'ass') return assInfo(d);
  const r = get('res', d.res), s = get('syn', d.syn);
  const sts = Object.entries(STATES[d.type] || {});
  return `<dl class="info"><dt>${esc(t('Syndic'))}</dt><dd>${s ? `<a href="#/docs" data-a="fsyn" data-id="${s.id}">${esc(s.nom)}</a>` : '—'}</dd>
    <dt>${esc(t('Résidence'))}</dt><dd>${r ? `<a href="#/docs" data-a="fres" data-id="${r.id}">${esc(r.nom)}</a><div class="mut small">${esc(resAddr(r))}</div>` : '—'}</dd>
    <dt>${esc(t('Date'))}</dt><dd>${dmy(d.date)}</dd>${d.type !== 'rap' || d.montant != null ? `<dt>${esc(t('Montant'))}</dt><dd><b>${money(d.montant)}</b></dd>` : ''}
    ${d.objet ? `<dt>${esc(t('Objet'))}</dt><dd>${esc(d.objet)}</dd>` : ''}${d.notes ? `<dt>${esc(t('Notes'))}</dt><dd class="pre">${esc(d.notes)}</dd>` : ''}
    ${d.type === 'fac' && d.st === 'payee' && d.payeLe ? `<dt>${esc(t('Payée le'))}</dt><dd>${dmy(d.payeLe)}</dd>` : ''}
    <dt>${esc(t('Fichier'))}</dt><dd class="small">${d.file ? esc(d.file.name) + ' · ' + Math.max(1, Math.round(d.file.size / 1024)) + ' Ko' : '—'}</dd></dl>
    ${sts.length ? `<div class="stbtns">${sts.map(([v, l]) => `<button class="chip${d.st === v ? ' on' : ''}" data-a="setst" data-id="${d.id}" data-v="${v}">${esc(t(l))}</button>`).join('')}</div>` : ''}`;
}
function docActions(d) {
  return `<div class="acts"><button class="btn g" data-a="dprint" data-id="${d.id}">🖨️ ${esc(t('Imprimer'))}</button><button class="btn g" data-a="dshare" data-id="${d.id}">📤 ${esc(t('Envoyer'))}</button><button class="btn g" data-a="ddl" data-id="${d.id}">⬇️ ${esc(t('Télécharger'))}</button>
    <button class="btn g" data-a="link" data-id="${d.id}">🔗 ${esc(t(d.dos ? 'Dossier' : 'Relier'))}</button><button class="btn g" data-a="edit" data-id="${d.id}">✏️ ${esc(t('Modifier'))}</button><button class="btn g" data-a="del" data-id="${d.id}">🗑️</button></div>
    <div class="mut small hint">📤 ${esc(t('E-mail · WhatsApp · SMS (menu Partager)'))}</div>`;
}
async function viewerInto(box, d) {
  box.innerHTML = `<div class="paper loading">⏳</div>`;
  if (!d.file) { box.innerHTML = `<div class="paper nofile">${esc(t('Pas de fichier joint'))}</div>`; return; }
  let v;
  try { v = await fileView(d); } catch (e) { box.innerHTML = `<div class="paper nofile">${esc(t(e.message === 'nofile' ? 'Fichier pas encore arrivé sur le serveur (il est sur l’autre appareil).' : 'Fichier indisponible pour l’instant (hors ligne ?).'))}</div>`; return; }
  if (v.kind === 'file') { box.innerHTML = `<div class="paper nofile"><div class="big">${/xls|sheet|csv/i.test(d.file.mime + d.file.name) ? '📊' : '📝'}</div><b>${esc(d.file.name)}</b><p class="mut">${esc(t('Pas d’aperçu pour ce type de fichier : ouvrez-le ou envoyez-le.'))}</p><button class="btn" data-a="ddl" data-id="${d.id}">⬇️ ${esc(t('Ouvrir / télécharger'))}</button></div>`; return; }
  let n = 1;
  const draw = async () => {
    const u = await pageUrl(v, n);
    box.innerHTML = `<div class="paper img"><img alt="" src="${u}"></div>${v.pages > 1 ? `<div class="pgnav"><button data-pg="-1">‹</button> ${n} / ${v.pages} <button data-pg="1">›</button></div>` : ''}<div class="mut small hint">🔍 ${esc(t('Survol = loupe · double-clic = 3000 × 3000 px'))}</div>`;
    const img = $('img', box);
    img.onerror = () => { box.innerHTML = `<div class="paper nofile">${esc(t('Ce navigateur ne sait pas afficher ce format (HEIC : utilisez Safari).'))}<br><br><button class="btn" data-a="ddl" data-id="${d.id}">⬇️ ${esc(t('Télécharger'))}</button></div>`; };
    attachLens(img);
    img.ondblclick = () => openBig(d.id, navIds(d.id), n);
    let tap = 0; img.addEventListener('touchend', () => { const now = Date.now(); if (now - tap < 350) img.ondblclick(); tap = now; });
  };
  box.onclick = (e) => { const b = e.target.closest('[data-pg]'); if (b) { n = Math.min(v.pages, Math.max(1, n + +b.dataset.pg)); draw(); } };
  await draw();
}
function preview(el, id) {
  const d = getAny(id); if (!d) { el.innerHTML = ''; return; }
  el.innerHTML = `<div class="phead"><b class="ptitle">${esc(docTitle(d))}</b>${stTag(d)}</div><div class="pview"></div>${chain(d)}${docActions(d)}${docInfo(d)}`;
  translate(el);
  viewerInto($('.pview', el), d);
}
function viewDoc(main, id) {
  const d = getAny(id);
  if (!d) { main.innerHTML = `<div class="empty">${esc(t('Document introuvable (peut-être dans la corbeille).'))}</div>`; return; }
  main.innerHTML = `<div class="mhead"><button class="btn g" data-a="back">‹ ${esc(t('Retour'))}</button><h2>${esc(docTitle(d))}</h2>${stTag(d)}</div>
    <div class="docpage"><div class="pview"></div><div>${chain(d)}${docActions(d)}${docInfo(d)}</div></div>`;
  translate(main);
  viewerInto($('.pview', main), d);
}

// ── Ajouter des documents ──
function guess(text, name, d) {
  const T = (text || '') + '\n' + (name || '');
  const g = {};
  if (/devis|offre de prix|quotation|angebot|kostenvoranschlag|preventivo/i.test(T)) g.type = 'dev';
  if (/rapport|report|bericht|expertise|constat|gutachten|relazione/i.test(T)) g.type = g.type || 'rap';
  if (/facture|invoice|rechnung|fattura|note d.honoraires/i.test(T)) g.type = 'fac';
  const nm = T.match(/(?:facture|devis|rapport|invoice|rechnung|offre|n[°ºo]\.?|nr\.?|num[ée]ro)\s*[:#n°º.]*\s*([A-Z]{0,4}[-/ ]?\d[\w\-/.]{1,18})/i) || String(name).match(/([A-Z]{1,4}[-_]?\d{2,4}[-_]\d{1,6})/i);
  if (nm) g.no = nm[1].replace(/[._]+$/, '').trim();
  const dm = T.match(/\b(\d{1,2})[./-](\d{1,2})[./-](20\d{2})\b/);
  if (dm) { const iso = `${dm[3]}-${dm[2].padStart(2, '0')}-${dm[1].padStart(2, '0')}`; if (!isNaN(Date.parse(iso))) g.date = iso; }
  const am = [...T.matchAll(/(?:total|montant|à payer|net à payer|solde|betrag|summe|totale|amount due)[^\d\n]{0,40}?(\d{1,3}(?:[ .’'  ]?\d{3})*,\d{2}|\d+\.\d{2})/gi)];
  if (am.length) g.montant = parseAmount(am[am.length - 1][1]);
  const nt = norm(T);
  const r = live('res').find((x) => x.nom && nt.includes(norm(x.nom))); if (r) { g.res = r.id; g.syn = r.syn; }
  if (!g.syn) { const s = live('syn').find((x) => x.nom && nt.includes(norm(x.nom))); if (s) g.syn = s.id; }
  const c = live('cli').find((x) => x.nom && x.nom.length > 3 && nt.includes(norm(x.nom))); if (c) { g.cli = c.id; if (!g.res && c.res) { g.res = c.res; g.syn = (get('res', c.res) || {}).syn || g.syn; } }
  return g;
}
const ACCEPT = '.pdf,.jpg,.jpeg,.png,.heic,.heif,.webp,.doc,.docx,.xls,.xlsx,.csv,.odt,.ods,application/pdf,image/*';
function addDocs(files, mode = 'doc') {
  if (!files || !files.length) {
    const s = sheet(`<h3>＋ ${esc(t(mode === 'ass' ? 'Ajouter des prises en charge' : 'Ajouter des documents'))}</h3><label class="drop"><input type="file" multiple accept="${ACCEPT}" hidden><div class="big">📥</div><b>${esc(t('Choisir des fichiers'))}</b><div class="mut small">${esc(t('PDF, JPG, PNG, HEIC, Word, Excel · plusieurs à la fois'))}</div><div class="mut small">${esc(t('Sur iMac : glissez-les ici depuis Mail ou le Finder'))}</div></label>
      <p class="mut small">📱 ${esc(t('Sur iPhone / iPad : dans Mail, touchez la pièce jointe → « Enregistrer dans Fichiers », puis choisissez-la ici.'))}</p><div class="row end"><button class="btn g" data-a="x">${esc(t('Annuler'))}</button></div>`);
    $('input', s).onchange = (e) => { const fl = [...e.target.files]; closeSheet(); addDocs(fl, mode); };
    const lab = $('.drop', s);
    lab.ondragover = (e) => { e.preventDefault(); lab.classList.add('over'); }; lab.ondragleave = () => lab.classList.remove('over');
    lab.ondrop = (e) => { e.preventDefault(); const fl = [...e.dataTransfer.files]; closeSheet(); addDocs(fl, mode); };
    s.onclick = (e) => { if (e.target.closest('[data-a=x]')) closeSheet(); };
    return;
  }
  const queue = [...files]; let i = 0, saved = 0;
  const next = async () => {
    if (i >= queue.length) { if (saved) toast(t(mode === 'ass' ? '{0} prise(s) en charge enregistrée(s)' : '{0} document(s) enregistré(s)', saved)); render(); return; }
    const f = queue[i++];
    if (f.size > 30 * 1024 * 1024) { toast(t('« {0} » est trop gros (30 Mo max.)', f.name)); return next(); }
    const bytes = new Uint8Array(await f.arrayBuffer());
    const kind = kindOf(f.type, f.name);
    const txt = kind === 'pdf' ? await pdfText(bytes) : { text: '', pages: 0 };
    if (mode === 'ass') {
      const g = guessAss(txt.text, f.name);
      const d = { type: 'ass', cie: g.cie || '', no: g.no || '', police: g.police || '', date: g.date || today(), dateSin: g.dateSin || '', syn: g.syn || AF.syn || '', res: g.res || AF.res || '', cli: g.cli || AF.cli || '', montant: g.montant ?? null, franchise: g.franchise ?? null, objet: '', notes: '', txt: txt.text, st: 'attente' };
      let thumb = '';
      try { if (kind === 'img') thumb = URL.createObjectURL(f); else if (kind === 'pdf') { const p = await openPdf(bytes); thumb = await pdfPageUrl(p, 1, 900); p.destroy(); } } catch { thumb = ''; }
      return assForm(d, { file: f, bytes, thumb, step: `${i} / ${queue.length}`, guessed: g, onSave: () => { saved++; next(); }, onSkip: next });
    }
    const g = guess(txt.text, f.name);
    const d = { type: g.type || 'fac', no: g.no || '', date: g.date || today(), syn: g.syn || F.syn || '', res: g.res || F.res || '', cli: g.cli || F.cli || '', montant: g.montant ?? null, objet: '', notes: '', txt: txt.text };
    d.st = DEF_ST[d.type];
    let thumb = '';
    try { if (kind === 'img') thumb = URL.createObjectURL(f); else if (kind === 'pdf') { const p = await openPdf(bytes); thumb = await pdfPageUrl(p, 1, 900); p.destroy(); } } catch { thumb = ''; }
    docForm(d, { file: f, bytes, thumb, step: `${i} / ${queue.length}`, guessed: g, onSave: () => { saved++; next(); }, onSkip: next });
  };
  next();
}
function synOptions(sel) { return `<option value="">—</option>${live('syn').sort((a, b) => a.nom.localeCompare(b.nom)).map((s) => `<option value="${s.id}"${s.id === sel ? ' selected' : ''}>${esc(s.nom)}</option>`).join('')}`; }
function resOptions(syn, sel) { return `<option value="">—</option>${live('res').filter((r) => !syn || r.syn === syn).sort((a, b) => a.nom.localeCompare(b.nom)).map((r) => `<option value="${r.id}"${r.id === sel ? ' selected' : ''}>${esc(r.nom)}</option>`).join('')}`; }
function docForm(d, { file, bytes, thumb, step, guessed = {}, onSave, onSkip } = {}) {
  const isNew = !d.id;
  const sg = (k) => guessed[k] != null && guessed[k] !== '' ? ` <span class="sugg" data-tt="Proposé d’après le document : vérifiez">✨</span>` : '';
  const s = sheet(`<h3>${esc(t(isNew ? 'Nouveau document' : 'Modifier le document'))}${step ? ` <span class="mut small">· ${esc(t('fichier {0}', step))}</span>` : ''}</h3>
    <div class="dform">${thumb ? `<div class="thumb"><img src="${thumb}" alt=""></div>` : file ? `<div class="thumb file">📄<br><small>${esc(file.name)}</small></div>` : ''}
    <form data-f="doc"><div class="typepick">${Object.entries(TYPES).filter(([k]) => k !== 'ass').map(([k, l]) => `<label class="chip${d.type === k ? ' on' : ''}"><input type="radio" name="type" value="${k}"${d.type === k ? ' checked' : ''} hidden>${esc(t(l))} <small>${esc(t(TYPE_LONG[k]))}</small></label>`).join('')}${sg('type')}</div>
    <div class="grid2"><label>${esc(t('N°'))}${sg('no')}<input name="no" value="${esc(d.no)}" placeholder="F-2026-118" required></label><label>${esc(t('Date'))}${sg('date')}<input name="date" type="date" value="${esc(d.date)}" required></label></div>
    <div class="grid2"><label>${esc(t('Syndic · gérance · agence'))}${sg('syn')}<span class="row"><select name="syn">${synOptions(d.syn)}</select><button type="button" class="btn g sq" data-a="qsyn" data-tt="Nouveau syndic">＋</button></span></label>
    <label>${esc(t('Résidence'))}${sg('res')}<span class="row"><select name="res">${resOptions(d.syn, d.res)}</select><button type="button" class="btn g sq" data-a="qres" data-tt="Nouvelle résidence">＋</button></span></label></div>
    <label>${esc(t('Client'))}${sg('cli')}<span class="row"><select name="cli">${cliOptions(d.res, d.cli)}</select><button type="button" class="btn g sq" data-a="qcli" data-tt="Nouveau client">＋</button></span></label>${(() => { const cand = !d.cli && d.txt ? namesIn(d.txt).find((x) => !live('cli').some((c) => norm(c.nom) === norm(x.nom))) : null; return cand ? `<button type="button" class="lnk small newcli" data-a="qcliname" data-n="${esc(cand.nom)}" data-ty="${esc(cand.type || '')}">＋ ${esc(t('Créer le client « {0} »', cand.nom))}</button>` : ''; })()}
    <label>${esc(t('Objet / désignation'))}<input name="objet" value="${esc(d.objet)}" placeholder="Remplacement du cylindre, fuite toiture…"></label>
    <div class="grid2"><label>${esc(t('Montant (€)'))}${sg('montant')}<input name="montant" inputmode="decimal" value="${d.montant != null ? esc(String(d.montant).replace('.', ',')) : ''}" placeholder="1 240,00"></label>
    <label class="stsel">${esc(t('État'))}<select name="st"></select></label></div>
    <label>${esc(t('Notes'))}<textarea name="notes" rows="2">${esc(d.notes)}</textarea></label>
    ${!file && isNew ? '' : !isNew ? `<label class="small">${esc(t('Remplacer le fichier'))}<input type="file" name="file" accept="${ACCEPT}"></label>` : ''}
    <div class="err"></div>
    <div class="row end">${onSkip ? `<button type="button" class="btn g" data-a="skip">${esc(t('Ignorer ce fichier'))}</button>` : `<button type="button" class="btn g" data-a="x">${esc(t('Annuler'))}</button>`}<button class="btn">${esc(t('Enregistrer'))}</button></div></form></div>`, { wide: true, onClose: () => { if (thumb) URL.revokeObjectURL(thumb); } });
  const f = $('form', s);
  const fillSt = () => { const ty = f.type.value, cur = d.type === ty ? d.st : DEF_ST[ty]; f.st.innerHTML = Object.entries(STATES[ty]).map(([v, l]) => `<option value="${v}"${v === cur ? ' selected' : ''}>${esc(t(l))}</option>`).join('') || '<option value="">—</option>'; $('.stsel', s).style.visibility = ty === 'rap' ? 'hidden' : ''; };
  fillSt();
  s.addEventListener('change', (e) => {
    if (e.target.name === 'type') { $$('.typepick .chip', s).forEach((c) => c.classList.toggle('on', c.querySelector('input').checked)); fillSt(); }
    if (e.target.name === 'syn') f.res.innerHTML = resOptions(f.syn.value, f.res.value && (get('res', f.res.value) || {}).syn === f.syn.value ? f.res.value : '');
    if (e.target.name === 'res' && f.res.value && !f.syn.value) { const r = get('res', f.res.value); if (r) { f.syn.innerHTML = synOptions(r.syn); f.res.innerHTML = resOptions(r.syn, r.id); } }
    if (e.target.name === 'res' || e.target.name === 'syn') f.cli.innerHTML = cliOptions(f.res.value, f.cli.value);
    if (e.target.name === 'cli' && f.cli.value && !f.res.value) { const c = get('cli', f.cli.value); if (c && c.res) { const rr = get('res', c.res); f.syn.innerHTML = synOptions(rr ? rr.syn : ''); f.res.innerHTML = resOptions(rr ? rr.syn : '', c.res); } }
  });
  s.addEventListener('click', (e) => {
    const a = e.target.closest('[data-a]'); if (!a) return;
    if (a.dataset.a === 'x') closeSheet();
    if (a.dataset.a === 'skip') { closeSheet(); onSkip(); }
    if (a.dataset.a === 'qsyn') synForm({}, (x) => { f.syn.innerHTML = synOptions(x.id); f.res.innerHTML = resOptions(x.id, ''); });
    if (a.dataset.a === 'qres') resForm({ syn: f.syn.value }, (x) => { f.syn.innerHTML = synOptions(x.syn); f.res.innerHTML = resOptions(x.syn, x.id); f.cli.innerHTML = cliOptions(x.id, f.cli.value); });
    if (a.dataset.a === 'qcli') cliForm({ res: f.res.value }, (x) => { f.cli.innerHTML = cliOptions(f.res.value, x.id); });
    if (a.dataset.a === 'qcliname') cliForm({ nom: a.dataset.n, type: a.dataset.ty || 'proprietaire', res: f.res.value }, (x) => { f.cli.innerHTML = cliOptions(f.res.value, x.id); a.remove(); });
  });
  f.onsubmit = async (e) => {
    e.preventDefault();
    const btn = f.querySelector('button:not([type=button])'); btn.disabled = true;
    try {
      const rec = isNew ? { ...d } : get('doc', d.id);
      Object.assign(rec, { type: f.type.value, no: f.no.value.trim(), date: f.date.value, syn: f.syn.value, res: f.res.value, cli: f.cli.value, objet: f.objet.value.trim(), notes: f.notes.value.trim(), montant: parseAmount(f.montant.value), st: f.st.value || '' });
      if (rec.type === 'fac' && rec.st === 'payee' && !rec.payeLe) rec.payeLe = today();
      const nf = f.file && f.file.files[0];
      const src = file || nf;
      if (src) {
        const b = bytes || new Uint8Array(await src.arrayBuffer());
        if (b.length > 30 * 1024 * 1024) throw new Error(t('Fichier trop gros (30 Mo max.)'));
        const old = rec.file;
        rec.file = { id: await C.addFile(b), name: src.name, mime: src.type || '', size: b.length };
        if (old) rec.oldFiles = [...(rec.oldFiles || []), old]; // l'ancien fichier reste (rien ne se perd)
        if (nf && kindOf(src.type, src.name) === 'pdf') rec.txt = (await pdfText(b)).text;
      }
      if (isNew) rec.added = new Date().toISOString();
      put('doc', rec);
      sheets.at(-1).onClose = null; closeSheet();
      if (onSave) onSave(rec); else toast(t('Enregistré'));
      if (thumb) URL.revokeObjectURL(thumb);
    } catch (x) { $('.err', s).textContent = x.message; btn.disabled = false; }
  };
}
function dragDrop() {
  let n = 0; const dz = { classList: { add: (c) => $('#drop')?.classList.add(c), remove: (c) => $('#drop')?.classList.remove(c) } };
  const has = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
  addEventListener('dragenter', (e) => { if (!has(e) || document.querySelector('.sheetbg')) return; n++; dz.classList.add('on'); });
  addEventListener('dragleave', () => { if (--n <= 0) { n = 0; dz.classList.remove('on'); } });
  addEventListener('dragover', (e) => { if (has(e)) e.preventDefault(); });
  addEventListener('drop', (e) => { if (!has(e)) return; e.preventDefault(); n = 0; dz.classList.remove('on'); if (!document.querySelector('.sheetbg')) { const [rr, rid] = route(); if (rr === 'dossier' && rid) addPhotos(rid, [...e.dataTransfer.files]); else addDocs([...e.dataTransfer.files], rr === 'ass' ? 'ass' : 'doc'); } });
}

// ── Syndics, gérances, agences ──
function synForm(x, done) {
  const isNew = !x.id;
  const s = sheet(`<h3>${esc(t(isNew ? 'Nouveau syndic / gérance / agence' : 'Modifier'))}</h3><form data-f="syn">
    <div class="typepick">${Object.entries(SYN_TYPES).map(([k, l]) => `<label class="chip${(x.type || 'syndic') === k ? ' on' : ''}"><input type="radio" name="type" value="${k}"${(x.type || 'syndic') === k ? ' checked' : ''} hidden>${esc(t(l))}</label>`).join('')}</div>
    <label>${esc(t('Nom'))}<input name="nom" value="${esc(x.nom)}" required placeholder="Syndic Horizon"></label>
    <label>${esc(t('Personne de contact'))}<input name="contact" value="${esc(x.contact)}"></label>
    <div class="grid2"><label>${esc(t('E-mail'))}<input name="email" type="email" value="${esc(x.email)}"></label><label>${esc(t('Téléphone'))}<input name="tel" type="tel" value="${esc(x.tel)}"></label></div>
    <label>${esc(t('Adresse'))}<input name="adresse" value="${esc(x.adresse)}"></label><label>${esc(t('Notes'))}<textarea name="notes" rows="2">${esc(x.notes)}</textarea></label>
    <div class="row end"><button type="button" class="btn g" data-a="x">${esc(t('Annuler'))}</button><button class="btn">${esc(t('Enregistrer'))}</button></div></form>`);
  s.addEventListener('change', (e) => { if (e.target.name === 'type') $$('.typepick .chip', s).forEach((c) => c.classList.toggle('on', c.querySelector('input').checked)); });
  s.onclick = (e) => { if (e.target.closest('[data-a=x]')) closeSheet(); };
  $('form', s).onsubmit = (e) => {
    e.preventDefault(); const f = e.target;
    const rec = isNew ? {} : get('syn', x.id);
    Object.assign(rec, { type: f.type.value, nom: f.nom.value.trim(), contact: f.contact.value.trim(), email: f.email.value.trim(), tel: f.tel.value.trim(), adresse: f.adresse.value.trim(), notes: f.notes.value.trim() });
    put('syn', rec); closeSheet(); if (done) done(rec); else render();
  };
}
function resForm(x, done) {
  const isNew = !x.id;
  const s = sheet(`<h3>${esc(t(isNew ? 'Nouvelle résidence' : 'Modifier la résidence'))}</h3><form data-f="res">
    <label>${esc(t('Nom de la résidence'))}<input name="nom" value="${esc(x.nom)}" required placeholder="Résidence Les Tilleuls"></label>
    <label>${esc(t('Syndic · gérance · agence'))}<span class="row"><select name="syn" required>${synOptions(x.syn)}</select><button type="button" class="btn g sq" data-a="qsyn">＋</button></span></label>
    <div class="grid3"><label class="span2">${esc(t('Rue'))}<input name="rue" value="${esc(x.rue)}"></label><label>${esc(t('Numéro'))}<input name="num" value="${esc(x.num)}"></label></div>
    <div class="grid3"><label>${esc(t('Code postal'))}<input name="cp" value="${esc(x.cp)}" placeholder="L-1234"></label><label>${esc(t('Ville'))}<input name="ville" value="${esc(x.ville)}"></label><label>${esc(t('Pays'))}<input name="pays" value="${esc(x.pays || 'Luxembourg')}"></label></div>
    <label>${esc(t('Notes (accès, code, concierge…)'))}<textarea name="notes" rows="2">${esc(x.notes)}</textarea></label>
    <div class="row end"><button type="button" class="btn g" data-a="x">${esc(t('Annuler'))}</button><button class="btn">${esc(t('Enregistrer'))}</button></div></form>`);
  s.onclick = (e) => { const a = e.target.closest('[data-a]'); if (!a) return; if (a.dataset.a === 'x') closeSheet(); if (a.dataset.a === 'qsyn') synForm({}, (y) => { $('select[name=syn]', s).innerHTML = synOptions(y.id); }); };
  $('form', s).onsubmit = (e) => {
    e.preventDefault(); const f = e.target;
    const rec = isNew ? {} : get('res', x.id);
    Object.assign(rec, { nom: f.nom.value.trim(), syn: f.syn.value, rue: f.rue.value.trim(), num: f.num.value.trim(), cp: f.cp.value.trim(), ville: f.ville.value.trim(), pays: f.pays.value.trim() || 'Luxembourg', notes: f.notes.value.trim() });
    put('res', rec); closeSheet(); if (done) done(rec); else render();
  };
}
function viewSyndics(main) {
  const docs = live('doc');
  const list = live('syn').sort((a, b) => a.nom.localeCompare(b.nom));
  main.innerHTML = `<div class="mhead"><h2>${esc(t('Syndics & gérances'))}</h2><button class="btn" data-a="newsyn">＋ ${esc(t('Ajouter'))}</button></div>
  ${list.length ? `<div class="cards">${list.map((s) => {
    const ds = docs.filter((d) => d.syn === s.id), tot = totals(ds), rs = live('res').filter((r) => r.syn === s.id);
    return `<div class="card"><div class="row between"><div><span class="tag">${esc(t(SYN_TYPES[s.type] || 'Syndic'))}</span> <b class="cname">${esc(s.nom)}</b></div><span class="row"><button class="btn g sm" data-a="editsyn" data-id="${s.id}">✏️</button><button class="xdel" data-a="delent" data-c="syn" data-id="${s.id}" data-tt="Mettre à la corbeille">✕</button></span></div>
      <div class="mut small">${esc([s.contact, s.email, s.tel].filter(Boolean).join(' · '))}</div>
      <div class="kpis"><span><b>${rs.length}</b> ${esc(t('résidences'))}</span><span><b>${ds.length}</b> ${esc(t('documents'))}</span><span class="warn"><b>${money(tot.apayer)}</b> ${esc(t('à payer'))}</span></div>
      <div class="row wrap">${rs.map((r) => `<button class="chip" data-a="fres" data-id="${r.id}">🏠 ${esc(r.nom)}</button>`).join('')}<button class="chip" data-a="newres" data-syn="${s.id}">＋ ${esc(t('Résidence'))}</button></div>
      <div class="row wrap"><button class="btn g sm" data-a="fsyn" data-id="${s.id}">🗂️ ${esc(t('Documents'))}</button><button class="btn g sm" data-a="recsyn" data-id="${s.id}">📊 ${esc(t('Récapitulatif'))}</button>${s.email ? `<a class="btn g sm" href="mailto:${esc(s.email)}">✉️</a>` : ''}${s.tel ? `<a class="btn g sm" href="tel:${esc(s.tel)}">📞</a>` : ''}</div></div>`;
  }).join('')}</div>` : `<div class="empty">${esc(t('Aucun syndic pour l’instant.'))}<br><br><button class="btn" data-a="newsyn">＋ ${esc(t('Ajouter un syndic, une gérance ou une agence'))}</button></div>`}`;
}
function viewResidences(main) {
  const docs = live('doc');
  const syns = live('syn').sort((a, b) => a.nom.localeCompare(b.nom));
  const res = live('res');
  const q = norm(F.rq || '');
  const groups = [...syns, { id: '', nom: t('Sans syndic') }].map((s) => ({ s, rs: res.filter((r) => (r.syn || '') === s.id && (!q || norm(r.nom + ' ' + resAddr(r)).includes(q))).sort((a, b) => a.nom.localeCompare(b.nom)) })).filter((g) => g.rs.length);
  main.innerHTML = `<div class="mhead"><img class="recapav" src="./icons/res-320.webp" alt=""><h2>${esc(t('Résidences'))}</h2><button class="btn" data-a="newres">＋ ${esc(t('Ajouter'))}</button></div>
  <div class="search"><span>🔍</span><input id="rq" type="search" placeholder="Nom, rue, ville…" value="${esc(F.rq || '')}"></div>
  ${groups.length ? groups.map((g) => `<h4 class="grp">🏢 ${esc(g.s.nom)}</h4><div class="cards">${g.rs.map((r) => {
    const ds = docs.filter((d) => d.res === r.id);
    return `<div class="card"><div class="row between"><b class="cname">🏠 ${esc(r.nom)}</b><span class="row"><button class="btn g sm" data-a="editres" data-id="${r.id}">✏️</button><button class="xdel" data-a="delent" data-c="res" data-id="${r.id}" data-tt="Mettre à la corbeille">✕</button></span></div><div class="mut small">${esc(resAddr(r))}</div>
      <div class="kpis"><span><b>${ds.filter((d) => d.type === 'dev').length}</b> ${esc(t('Dev.'))}</span><span><b>${ds.filter((d) => d.type === 'rap').length}</b> ${esc(t('Rap.'))}</span><span><b>${ds.filter((d) => d.type === 'fac').length}</b> ${esc(t('Fac.'))}</span></div>
      <div class="row wrap"><button class="btn g sm" data-a="fres" data-id="${r.id}">🗂️ ${esc(t('Documents'))}</button><button class="btn g sm" data-a="adddoc" data-res="${r.id}">＋ ${esc(t('Document'))}</button><button class="btn g sm" data-a="dosnew" data-res="${r.id}">📷 ${esc(t('Photos de réparation'))}</button></div></div>`;
  }).join('')}</div>`).join('') : `<div class="empty">${esc(t('Aucune résidence pour l’instant.'))}</div>`}`;
}
function viewDossiers(main) {
  const O = { dev: 0, rap: 1, fac: 2, ass: 3 }, by = {};
  [...live('doc'), ...live('ass')].forEach((d) => { if (d.dos) (by[d.dos] = by[d.dos] || []).push(d); });
  live('dos').forEach((D) => { if (!by[D.id] && (dosPhotos(D).length || D.res || D.objet)) by[D.id] = []; });
  const last = (id) => [...by[id].map((x) => x.date), (get('dos', id) || {}).created || ''].sort().at(-1) || '';
  const ids = Object.keys(by).sort((a, b) => (last(b) > last(a) ? 1 : -1));
  main.innerHTML = `<div class="mhead"><img class="recapav" src="./icons/dos-320.webp" alt=""><h2>${esc(t('Dossiers d’intervention'))}</h2><span class="grow"></span><button class="btn" data-a="dosnew" data-res="${esc(F.res || '')}">📷 ${esc(t('Nouveau dossier (photos de réparation)'))}</button></div><p class="mut">${esc(t('Un dossier réunit les photos de la réparation, le devis, le rapport, la facture et la réponse de l’assurance. Numéro : LGR-DOS-année-n°.'))}</p>
  ${ids.length ? `<div class="cards">${ids.map((id) => { const I = dosInfo(id), l = by[id].sort((a, b) => O[a.type] - O[b.type]), f = l.find((x) => x.type === 'fac'), nph = dosPhotos(I.D).length;
    return `<div class="card"><div class="row between"><b class="cname">🔗 ${esc(dosNo(id) || '—')}</b><button class="btn g sm" data-a="dosopen" data-id="${id}">📂 ${esc(t('Ouvrir'))}</button></div><div><b>🏠 ${esc(resName(I.res) || '—')}</b></div><div class="mut small">${esc([cliName(I.cli), synName(I.syn), I.objet].filter(Boolean).join(' · '))}</div>
    ${l.length ? `<div class="chain">${l.map((x, i) => `${i ? '<span class="arr">→</span>' : ''}<button data-a="go" data-id="${x.id}">${esc(t(TYPES[x.type]))} <b>${esc(x.no || '—')}</b></button>`).join('')}</div>` : ''}
    <div class="small">📷 ${nph} ${esc(t('photo(s)'))}${I.D.sentAt ? ' · 📤 ' + esc(t('envoyé le {0}', dmy(I.D.sentAt))) : ''}${I.refAss ? ' · ' + esc(t('Réf. assurance')) + ' <b>' + esc(I.refAss) + '</b>' : ''}</div>
    ${f ? `<div class="small">${esc(t('Facture'))} : <b>${money(f.montant)}</b> ${stTag(f)}</div>` : ''}${l.filter((x) => x.type === 'ass').map((x) => `<div class="small">🛡️ ${esc(x.cie || t('Assurance'))} : <b>${money(x.montant)}</b> ${stTag(x)}</div>`).join('')}</div>`; }).join('')}</div>`
    : `<div class="empty">${esc(t('Aucun dossier pour l’instant.'))}</div>`}`;
}
function nextDosNo() {
  const y = new Date().getFullYear(), n = Math.max(0, ...live('dos').map((x) => (String(x.no).replace(/^LGR-DOS-/i, '').match(new RegExp('^' + y + '-(\\d+)$')) || [])[1] || 0).map(Number));
  return `${y}-${String(n + 1).padStart(3, '0')}`;
}
// 🔗 Relier : propositions (même n° cité, même client, résidence, dates proches, même objet, type manquant)
const nNo = (s) => norm(s).replace(/[^a-z0-9]/g, '');
const dayDiff = (a, b) => (a && b ? Math.round((Date.parse(a) - Date.parse(b)) / 864e5) : null);
const TORD = { dev: 0, rap: 1, fac: 2, ass: 1 };
const words = (s) => new Set(norm(s).split(/[^a-z0-9]+/).filter((w) => w.length >= 4));
function linkScore(d, x, present) {
  let s = 0; const why = [];
  const cites = (a, b) => { const no = nNo(b.no); return no.length >= 5 && a.txt && nNo(a.txt).includes(no); };
  if (cites(d, x) || cites(x, d)) { s += 60; why.push(t('même n° cité')); }
  if (d.cli && x.cli === d.cli) { s += 25; why.push(t('même client')); }
  if (d.res && x.res === d.res) { s += 10; why.push(t('même résidence')); }
  const dd = dayDiff(x.date, d.date);
  if (dd !== null && Math.abs(dd) <= 90) {
    s += Math.max(0, 15 - Math.abs(dd) / 6);
    if (TORD[x.type] !== TORD[d.type] && Math.sign(dd) === Math.sign(TORD[x.type] - TORD[d.type])) s += 5;
    why.push(dd === 0 ? t('même jour') : t(dd < 0 ? '{0} jours avant' : '{0} jours après', Math.abs(dd)));
  }
  const wd = words(d.objet), sh = [...words(x.objet)].filter((w) => wd.has(w)).length;
  if (sh) { s += Math.min(16, sh * 8); why.push(t('même objet')); }
  if (!present.has(x.type)) s += 8; else if (x.type !== 'ass') s -= 10;
  return { s, why };
}
function suggest(d, list) {
  const pool = list || [...live('doc'), ...live('ass')];
  const present = new Set(pool.filter((x) => x.id === d.id || (d.dos && x.dos === d.dos)).map((x) => x.type));
  return pool.filter((x) => x.id !== d.id && !(d.dos && x.dos === d.dos) && (!d.res || !x.res || x.res === d.res))
    .map((x) => ({ x, ...linkScore(d, x, present) })).filter((r) => r.s >= 20).sort((a, b) => b.s - a.s);
}
function relate(aId, bId) {
  const o = getAny(bId), me = getAny(aId);
  const dos = me.dos || o.dos || C.uid();
  if (o.dos && me.dos && o.dos !== me.dos) [...live('doc'), ...live('ass')].filter((x) => x.dos === o.dos).forEach((x) => { x.dos = dos; put(colOf(x), x); });
  me.dos = dos; o.dos = dos; if (!me.res && o.res) { me.res = o.res; me.syn = o.syn; } if (!o.res && me.res) { o.res = me.res; o.syn = me.syn; }
  put(colOf(me), me); put(colOf(o), o);
  if (!get('dos', dos)) put('dos', { id: dos, no: nextDosNo() });
  const mem = [...live('doc'), ...live('ass')].filter((x) => x.dos === dos), cl = (mem.find((x) => x.type === 'ass' && x.cli) || mem.find((x) => x.cli) || {}).cli;
  if (cl) mem.filter((x) => !x.cli).forEach((x) => { x.cli = cl; put(colOf(x), x); }); // le client du dossier passe sur tous ses documents
  const DD = get('dos', dos), aa = mem.find((x) => x.type === 'ass' && x.no); if (DD && aa && !DD.refAss) { DD.refAss = aa.no; put('dos', DD); }
}
const pickBtn = (x, why) => `<button class="pick" data-a="pick" data-id="${x.id}" data-free="${x.dos ? 0 : 1}" data-h="${esc(hay(x).slice(0, 300))}">${tag(x)} <b>${esc(x.no || '—')}</b> <span class="mut small">${dmy(x.date)} · ${esc(resName(x.res))} ${x.objet ? '· ' + esc(x.objet) : ''}</span>${x.dos ? ' 🔗' : ''}${why ? `<div class="why">✨ ${esc(why.join(' · '))}</div>` : ''}</button>`;
function linkForm(d) {
  const all = [...live('doc'), ...live('ass')];
  const sug = suggest(d, all).slice(0, 5), sid = new Set(sug.map((r) => r.x.id));
  const cands = all.filter((x) => x.id !== d.id && !sid.has(x.id) && !(d.dos && x.dos === d.dos) && (!d.res || x.res === d.res || !x.res)).sort((a, b) => (b.date > a.date ? 1 : -1)).slice(0, 80);
  const s = sheet(`<h3>🔗 ${esc(t('Dossier d’intervention'))}</h3><p class="mut small">${esc(t('Reliez ce document au devis, au rapport ou à la facture de la même intervention.'))}</p>
    ${d.dos ? chain(d) + `<button class="btn g" data-a="unlink">✂️ ${esc(t('Retirer ce document du dossier'))}</button>` : ''}
    ${sug.length ? `<div class="sec">⭐ ${esc(t('Suggérés'))}</div><div class="picklist sug">${sug.map((r) => pickBtn(r.x, r.why)).join('')}</div>` : ''}
    <div class="row"><div class="search grow"><span>🔍</span><input id="lq" placeholder="N°, objet…"></div><label class="chk"><input type="checkbox" id="lfree" checked> ${esc(t('Seulement non reliés'))}</label></div>
    <div class="picklist all">${cands.map((x) => pickBtn(x)).join('') || (sug.length ? '' : `<div class="mut">${esc(t('Aucun autre document pour cette résidence.'))}</div>`)}</div>
    <div class="row end"><button class="btn g" data-a="x">${esc(t('Fermer'))}</button></div>`, { wide: true });
  const flt = () => { const q = norm($('#lq', s).value), fr = $('#lfree', s).checked; $$('.picklist.all .pick', s).forEach((b) => { b.style.display = (!q || b.dataset.h.includes(q)) && (!fr || b.dataset.free === '1') ? '' : 'none'; }); };
  $('#lq', s).oninput = flt; $('#lfree', s).onchange = flt; flt();
  s.onclick = (e) => {
    const a = e.target.closest('[data-a]'); if (!a) return;
    if (a.dataset.a === 'x') closeSheet();
    if (a.dataset.a === 'unlink') { const r = getAny(d.id); delete r.dos; put(colOf(r), r); closeSheet(); render(); }
    if (a.dataset.a === 'pick') {
      relate(d.id, a.dataset.id);
      closeSheet(); toast(t('Relié')); render();
    }
  };
}
// 🧩 À relier : les documents seuls, avec la meilleure proposition
const alone = () => [...live('doc'), ...live('ass')].filter((x) => !x.dos);
function viewRelier(main) {
  const all = [...live('doc'), ...live('ass')];
  const rows = alone().sort((a, b) => (b.date > a.date ? 1 : -1)).map((d) => ({ d, best: suggest(d, all)[0] }));
  rows.sort((a, b) => (b.best ? b.best.s : -1) - (a.best ? a.best.s : -1));
  main.innerHTML = `<div class="mhead"><h2>🧩 ${esc(t('À relier'))}</h2></div><p class="mut">${esc(t('Les documents qui ne sont dans aucun dossier, avec la proposition la plus probable. Rien n’est relié sans votre clic.'))}</p>
  ${rows.length ? `<div class="rellist">${rows.map(({ d, best }) => `<div class="relrow"><div class="reld" data-a="go" data-id="${d.id}">${tag(d)} <b>${esc(d.no || '—')}</b> <span class="mut small">${dmy(d.date)} · ${esc(resName(d.res) || '—')}${d.objet ? ' · ' + esc(d.objet) : ''}</span></div>
    ${best ? `<div class="relbest">→ ${tag(best.x)} <b>${esc(best.x.no || '—')}</b> <span class="mut small">${dmy(best.x.date)}</span>${best.x.dos ? ' 🔗' : ''}<div class="why">✨ ${esc(best.why.join(' · '))}</div></div><button class="btn sm" data-a="relok" data-id="${d.id}" data-o="${best.x.id}">✓ ${esc(t('Relier'))}</button>` : `<div class="relbest mut small">${esc(t('Aucune proposition'))}</div>`}
    <button class="btn g sm" data-a="link" data-id="${d.id}">🔗 ${esc(t('Autres…'))}</button></div>`).join('')}</div>` : `<div class="empty">✅ ${esc(t('Tous les documents sont dans un dossier.'))}</div>`}`;
}

// ── 📷 Dossier d'intervention : photos de la réparation (JPG / PDF), PDF pour l'assurance, réponse de l'assurance ──
const PH_TAGS = { avant: 'Avant', pendant: 'Pendant', apres: 'Après' };
const dosMembers = (id) => [...live('doc'), ...live('ass')].filter((x) => x.dos === id);
const dosPhotos = (D) => ((D && D.photos) || []).filter((p) => !p.del);
const isoDay = (ms) => { const d = new Date(ms || Date.now()); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
// ce que l'on sait du dossier : la fiche du dossier, sinon ses documents
function dosInfo(id) {
  const D = get('dos', id) || { id }, mem = dosMembers(id), any = (k) => D[k] || (mem.find((x) => x[k]) || {})[k] || '';
  const ass = mem.filter((x) => x.type === 'ass');
  return { D, mem, ass, res: any('res'), syn: any('syn') || (get('res', any('res')) || {}).syn || '', cli: any('cli'), objet: D.objet || '', dateSin: D.dateSin || (ass.find((x) => x.dateSin) || {}).dateSin || '',
    refAss: D.refAss || (ass.find((x) => x.no) || {}).no || '', police: D.police || (ass.find((x) => x.police) || {}).police || '' };
}
function newDossier(res) {
  const r = get('res', res) || {};
  const D = put('dos', { id: C.uid(), no: nextDosNo(), res: res || '', syn: r.syn || '', cli: '', objet: '', dateSin: '', refAss: '', police: '', photos: [], created: today() });
  location.hash = '#/dossier/' + D.id;
}
async function toJpeg(file) {
  let src = null, w0 = 0, h0 = 0;
  try { src = await createImageBitmap(file); w0 = src.width; h0 = src.height; } catch {
    const img = new Image(); img.src = URL.createObjectURL(file);
    try { await img.decode(); src = img; w0 = img.naturalWidth; h0 = img.naturalHeight; } catch { return null; }
  }
  if (!w0) return null;
  const k = Math.min(1, 2400 / Math.max(w0, h0));
  const c = document.createElement('canvas'); c.width = Math.round(w0 * k); c.height = Math.round(h0 * k);
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(src, 0, 0, c.width, c.height);
  const b = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.85)); if (!b) return null;
  return { bytes: new Uint8Array(await b.arrayBuffer()), w: c.width, h: c.height };
}
async function addPhotos(id, files) {
  const D = get('dos', id); if (!D || !files.length) return;
  toast(t('Préparation…')); let n = 0; const bad = [];
  for (const f of files) {
    const day = isoDay(f.lastModified);
    if (/pdf/i.test(f.type) || /\.pdf$/i.test(f.name)) { const fid = await C.addFile(new Uint8Array(await f.arrayBuffer())); (D.photos = D.photos || []).push({ fid, kind: 'pdf', name: f.name, date: day }); n++; continue; }
    const j = await toJpeg(f); if (!j) { bad.push(f.name); continue; }
    const fid = await C.addFile(j.bytes);
    (D.photos = D.photos || []).push({ fid, kind: 'img', name: f.name.replace(/\.[^.]+$/, '') + '.jpg', w: j.w, h: j.h, date: day, tag: '', cap: '' }); n++;
  }
  put('dos', D);
  if (n) toast(t('{0} fichier(s) ajouté(s) au dossier', n));
  if (bad.length) setTimeout(() => toast(t('Format non lisible ici : {0}. Enregistrez la photo en JPG et réessayez.', bad.join(', ')), 6500), n ? 1800 : 0);
}
const phUrls = new Map();
async function phUrl(fid) {
  if (phUrls.has(fid)) return phUrls.get(fid);
  const u = URL.createObjectURL(new Blob([await C.readFile(fid)], { type: 'image/jpeg' })); phUrls.set(fid, u); return u;
}
const phLabel = (p) => [p.tag ? t(PH_TAGS[p.tag]) : '', dmy(p.date), p.cap].filter(Boolean).join(' · ');
function viewDossier(main, id) {
  const I = dosInfo(id), D = I.D;
  if (!get('dos', id) && !I.mem.length) { main.innerHTML = `<div class="empty">${esc(t('Dossier introuvable.'))}</div>`; return; }
  const ph = dosPhotos(D), gone = (D.photos || []).filter((p) => p.del).length, O = { dev: 0, rap: 1, fac: 2, ass: 3 };
  const mem = I.mem.sort((a, b) => O[a.type] - O[b.type] || (a.date > b.date ? 1 : -1));
  main.innerHTML = `<div class="mhead"><a class="btn g" href="#/dossiers">‹ ${esc(t('Dossiers'))}</a><h2>🔗 ${esc(dosNo(id) || '—')}</h2><button class="btn g sm" data-a="dosno" data-dos="${id}" data-tt="Changer le numéro du dossier">✏️</button><span class="grow"></span><button class="btn" data-a="dospdf" data-id="${id}">📄 ${esc(t('PDF pour l’assurance'))}</button></div>
  <div class="dosgrid"><form class="card" data-f="dos">
    <h4>📋 ${esc(t('Le sinistre'))}</h4>
    <label>${esc(t('Résidence'))}<select name="res">${resOptions('', I.res)}</select></label>
    <label>${esc(t('Client / sinistré'))}<span class="row"><select name="cli">${cliOptions(I.res, I.cli)}</select><button type="button" class="btn g sq" data-a="dqcli" data-tt="Nouveau client">＋</button></span></label>
    <label>${esc(t('Ce qui s’est passé'))}<textarea name="objet" rows="3" placeholder="${esc(t('Ex. : dégât des eaux, fuite sous l’évier de la cuisine…'))}">${esc(I.objet)}</textarea></label>
    <div class="grid2"><label>${esc(t('Date du sinistre'))}<input type="date" name="dateSin" value="${esc(I.dateSin)}"></label><label>${esc(t('N° de police'))}<input name="police" value="${esc(I.police)}"></label></div>
    <label>${esc(t('Réf. de l’assurance (leur n° de dossier)'))}<input name="refAss" value="${esc(I.refAss)}" placeholder="${esc(t('arrive avec la prise en charge'))}"></label>
    <div class="row end"><button class="btn">${esc(t('Enregistrer'))}</button></div>
  </form>
  <div class="card"><h4>🛡️ ${esc(t('Assurance'))}</h4>
    ${D.sentAt ? `<div class="sent">📤 ${esc(t('Envoyé à l’assurance le {0}', dmy(D.sentAt)))} <button class="lnk small" data-a="dosunsent" data-id="${id}">${esc(t('annuler'))}</button></div>` : `<div class="mut small">${esc(t('Pas encore envoyé à l’assurance.'))}</div><button class="btn g sm" data-a="dossent" data-id="${id}">✅ ${esc(t('Marquer « envoyé à l’assurance »'))}</button>`}
    ${I.ass.length ? I.ass.map((x) => `<div class="small"><button class="lnk" data-a="go" data-id="${x.id}">🛡️ ${esc(x.cie || t('Assurance'))} <b>${esc(x.no || '—')}</b></button> ${stTag(x)} ${x.montant != null ? money(x.montant) : ''}</div>`).join('') : `<div class="mut small">${esc(t('La prise en charge (ou le refus) arrivera ici : chargez son PDF dans 🛡️ Assurances, puis reliez-le.'))}</div>`}
    <h4>🔗 ${esc(t('Documents du dossier'))}</h4>
    ${mem.length ? `<div class="chain">${mem.map((x, i) => `${i ? '<span class="arr">→</span>' : ''}<button data-a="go" data-id="${x.id}">${esc(t(TYPES[x.type]))} <b>${esc(x.no || '—')}</b></button>`).join('')}</div>` : `<div class="mut small">${esc(t('Aucun document pour l’instant.'))}</div>`}
    <button class="btn g sm" data-a="doslink" data-id="${id}">🔗 ${esc(t('Relier un devis, rapport, facture ou prise en charge'))}</button>
  </div></div>
  <div class="mhead"><h3>📷 ${esc(t('Photos de la réparation'))} <span class="mut">(${ph.length})</span></h3><span class="grow"></span>
    <label class="btn g">📸 ${esc(t('Prendre une photo'))}<input type="file" accept="image/*" capture="environment" hidden data-phin></label>
    <label class="btn">📥 ${esc(t('Ajouter des photos (JPG) ou un PDF'))}<input type="file" accept="image/*,.jpg,.jpeg,.png,.heic,.heif,.pdf,application/pdf" multiple hidden data-phin></label></div>
  ${ph.length ? `<div class="phgrid">${ph.map((p) => `<div class="phc" data-a="phedit" data-id="${id}" data-f="${p.fid}">${p.kind === 'pdf' ? `<div class="phimg pdf">📄<small>${esc(p.name)}</small></div>` : `<div class="phimg"><img alt="" data-ph="${p.fid}"></div>`}${p.tag ? `<span class="phtag t-${p.tag}">${esc(t(PH_TAGS[p.tag]))}</span>` : ''}<span class="xdel" role="button" data-a="phdel" data-id="${id}" data-f="${p.fid}" data-tt="Retirer du dossier">✕</span><div class="phl">${esc(phLabel(p) || p.name)}</div></div>`).join('')}</div>`
    : `<label class="drop">📷 ${esc(t('Déposez ici les photos de la réparation (JPG) ou un PDF, ou touchez pour les choisir.'))}<input type="file" accept="image/*,.jpg,.jpeg,.png,.heic,.heif,.pdf,application/pdf" multiple hidden data-phin></label>`}
  ${gone ? `<button class="lnk small" data-a="phrestore" data-id="${id}">↩️ ${esc(t('Remettre les photos retirées ({0})', gone))}</button>` : ''}`;
  $$('[data-phin]', main).forEach((i) => { i.onchange = (e) => { const f = [...e.target.files]; e.target.value = ''; addPhotos(id, f); }; });
  $$('img[data-ph]', main).forEach((im) => { phUrl(im.dataset.ph).then((u) => { im.src = u; }).catch(() => { im.replaceWith(Object.assign(document.createElement('span'), { textContent: '⏳' })); }); });
  const fm = $('form[data-f=dos]', main);
  fm.res.onchange = () => { const v = fm.cli.value; fm.cli.innerHTML = cliOptions(fm.res.value, v); };
  fm.onsubmit = (e) => {
    e.preventDefault(); const R = get('dos', id) || { id, no: nextDosNo(), photos: [] };
    Object.assign(R, { res: fm.res.value, syn: (get('res', fm.res.value) || {}).syn || R.syn || '', cli: fm.cli.value, objet: fm.objet.value.trim(), dateSin: fm.dateSin.value, police: fm.police.value.trim(), refAss: fm.refAss.value.trim() });
    put('dos', R);
    dosMembers(id).forEach((x) => { let ch = false; if (!x.res && R.res) { x.res = R.res; x.syn = R.syn; ch = true; } if (!x.cli && R.cli) { x.cli = R.cli; ch = true; } if (ch) put(colOf(x), x); });
    toast(t('Enregistré'));
  };
}
// relier un document au dossier (propositions comme pour 🔗 Relier)
function dosLinkForm(id) {
  const I = dosInfo(id), all = [...live('doc'), ...live('ass')];
  const pseudo = { id: '__dos', dos: id, type: 'dos', res: I.res, cli: I.cli, date: I.dateSin || today(), objet: I.objet, txt: I.refAss };
  const sug = suggest(pseudo, all).slice(0, 5), sid = new Set(sug.map((r) => r.x.id));
  const cands = all.filter((x) => x.dos !== id && !sid.has(x.id) && (!I.res || !x.res || x.res === I.res)).sort((a, b) => (b.date > a.date ? 1 : -1)).slice(0, 80);
  const s = sheet(`<h3>🔗 ${esc(dosNo(id))}</h3><p class="mut small">${esc(t('Choisissez le devis, le rapport, la facture ou la prise en charge de cette réparation.'))}</p>
    ${sug.length ? `<div class="sec">⭐ ${esc(t('Suggérés'))}</div><div class="picklist sug">${sug.map((r) => pickBtn(r.x, r.why)).join('')}</div>` : ''}
    <div class="row"><div class="search grow"><span>🔍</span><input id="lq" placeholder="N°, objet…"></div><label class="chk"><input type="checkbox" id="lfree" checked> ${esc(t('Seulement non reliés'))}</label></div>
    <div class="picklist all">${cands.map((x) => pickBtn(x)).join('') || (sug.length ? '' : `<div class="mut">${esc(t('Aucun autre document pour cette résidence.'))}</div>`)}</div>
    <div class="row end"><button class="btn g" data-a="x">${esc(t('Fermer'))}</button></div>`, { wide: true });
  const flt = () => { const q = norm($('#lq', s).value), fr = $('#lfree', s).checked; $$('.picklist.all .pick', s).forEach((b) => { b.style.display = (!q || b.dataset.h.includes(q)) && (!fr || b.dataset.free === '1') ? '' : 'none'; }); };
  $('#lq', s).oninput = flt; $('#lfree', s).onchange = flt; flt();
  s.onclick = (e) => {
    const a = e.target.closest('[data-a]'); if (!a) return;
    if (a.dataset.a === 'x') closeSheet();
    if (a.dataset.a === 'pick') { dosAttach(id, a.dataset.id); closeSheet(); toast(t('Relié')); render(); }
  };
}
function dosAttach(id, xid) {
  const x = getAny(xid), D = get('dos', id) || put('dos', { id, no: nextDosNo(), photos: [] });
  if (x.dos && x.dos !== id) { // l'autre dossier rejoint celui-ci (documents et photos)
    const O = get('dos', x.dos); dosMembers(x.dos).forEach((m) => { m.dos = id; put(colOf(m), m); });
    if (O) { D.photos = [...(D.photos || []), ...(O.photos || [])]; for (const k of ['res', 'syn', 'cli', 'objet', 'dateSin', 'refAss', 'police', 'sentAt']) if (!D[k] && O[k]) D[k] = O[k]; O.photos = []; put('dos', O); trash('dos', O.id); }
  }
  x.dos = id; if (!x.res && D.res) { x.res = D.res; x.syn = D.syn; } if (!x.cli && D.cli) x.cli = D.cli;
  put(colOf(x), x);
  if (!D.res && x.res) { D.res = x.res; D.syn = x.syn; } if (!D.cli && x.cli) D.cli = x.cli;
  if (x.type === 'ass') { if (!D.refAss && x.no) D.refAss = x.no; if (!D.police && x.police) D.police = x.police; if (!D.dateSin && x.dateSin) D.dateSin = x.dateSin; }
  put('dos', D);
  if (D.cli) dosMembers(id).filter((m) => !m.cli).forEach((m) => { m.cli = D.cli; put(colOf(m), m); });
}
function phEditForm(id, fid) {
  const D = get('dos', id), p = (D.photos || []).find((q) => q.fid === fid); if (!p) return;
  const s = sheet(`<h3>📷 ${esc(p.kind === 'pdf' ? p.name : t('Photo'))}</h3>${p.kind === 'pdf' ? '' : `<div class="phbig"><img alt=""></div>`}
    <form data-f="ph"><div class="typepick">${[['', '—'], ...Object.entries(PH_TAGS)].map(([k, l]) => `<label class="chip${(p.tag || '') === k ? ' on' : ''}"><input type="radio" name="tag" value="${k}"${(p.tag || '') === k ? ' checked' : ''} hidden>${esc(t(l))}</label>`).join('')}</div>
    <div class="grid2"><label>${esc(t('Date'))}<input type="date" name="date" value="${esc(p.date || '')}"></label><label>${esc(t('Légende'))}<input name="cap" value="${esc(p.cap || '')}" placeholder="${esc(t('Ex. : tuyau percé sous l’évier'))}"></label></div>
    <div class="row end">${p.kind === 'pdf' ? `<button type="button" class="btn g" data-a="phopen">📄 ${esc(t('Ouvrir'))}</button>` : ''}<button type="button" class="btn g" data-a="x">${esc(t('Annuler'))}</button><button class="btn">${esc(t('Enregistrer'))}</button></div></form>`, { wide: p.kind !== 'pdf' });
  if (p.kind !== 'pdf') { const im = $('.phbig img', s); phUrl(fid).then((u) => { im.src = u; attachLens(im); }).catch(() => {}); }
  s.addEventListener('change', (e) => { if (e.target.name === 'tag') $$('.typepick .chip', s).forEach((c) => c.classList.toggle('on', c.querySelector('input').checked)); });
  s.onclick = async (e) => {
    const a = e.target.closest('[data-a]'); if (!a) return;
    if (a.dataset.a === 'x') closeSheet();
    if (a.dataset.a === 'phopen') { const b = new Blob([await C.readFile(fid)], { type: 'application/pdf' }); const u = URL.createObjectURL(b); if (!window.open(u, '_blank')) download(b, p.name); }
  };
  $('form', s).onsubmit = (e) => { e.preventDefault(); const f = e.target; p.tag = f.tag.value; p.date = f.date.value; p.cap = f.cap.value.trim(); put('dos', D); closeSheet(); render(); };
}
// 📄 le PDF pour l'assurance : page 1 = le sinistre, puis les photos (2 ou 4 par page) avec étiquette, date et légende
async function dosPdf(id, per = 4) {
  const I = dosInfo(id), D = I.D, s = S.db.soc || {}, P = makePdf(), M = 40, W = P.W, H = P.H, ink = [0.106, 0.18, 0.294], grey = [0.4, 0.4, 0.4], logo = await logoJpeg();
  const r = get('res', I.res) || {}, c = get('cli', I.cli), ph = dosPhotos(D), imgs = ph.filter((p) => p.kind === 'img'), pdfs = ph.filter((p) => p.kind === 'pdf');
  let y = M, x0 = M;
  if (logo) { const h = 46, w = Math.min(120, logo.w * h / logo.h); P.image(M, y, w, h, logo.bytes, logo.w, logo.h); x0 = M + w + 12; }
  P.text(x0, y + 12, clean(s.nom || ''), { size: 12, bold: true, color: ink });
  P.text(x0, y + 26, clean(s.adresse || ''), { size: 8.5 });
  P.text(x0, y + 37, clean([s.email, s.tel, s.tva].filter(Boolean).join(' · ')), { size: 8.5 });
  P.text(W - M, y + 12, clean(t('Dossier photos')), { size: 9, align: 'right', color: grey });
  P.text(W - M, y + 26, dmy(today()), { size: 9, align: 'right', color: grey });
  y += 62; P.line(M, y, W - M, y, { w: 1.4, color: ink }); y += 24;
  y += P.wrap(M, y, clean(t('Demande de prise en charge — photos de la réparation')), W - 2 * M, { size: 14, bold: true, color: ink }) + 10;
  const rows = [[t('Notre dossier'), dosNo(id)], [t('Votre référence'), I.refAss], [t('N° de police'), I.police], [t('Résidence'), [r.nom, resAddr(r)].filter(Boolean).join(' — ')], [t('Syndic / gérance'), synName(I.syn)],
    [t('Sinistré'), c ? [c.nom, t(CLI_TYPES[c.type] || ''), c.tel, c.email].filter(Boolean).join(' · ') : ''], [t('Date du sinistre'), I.dateSin ? dmy(I.dateSin) : ''], [t('Photos'), String(imgs.length)],
    [t('Pièces jointes (PDF)'), pdfs.map((p) => p.name).join(', ')]].filter(([, v]) => v);
  for (const [l, v] of rows) { P.text(M, y, clean(l), { size: 9.5, bold: true, color: grey }); y += P.wrap(M + 150, y, clean(v), W - 2 * M - 150, { size: 10.5, bold: l === t('Notre dossier') }) + 6; }
  if (I.objet) { y += 6; P.text(M, y, clean(t('Description')), { size: 9.5, bold: true, color: grey }); y += 16; y += P.wrap(M, y, clean(I.objet), W - 2 * M, { size: 10.5 }) + 6; }
  const cols = per === 4 ? 2 : 1, rowsN = 2, gap = 14, capH = 30, top = M + 10, bot = H - M - 30;
  const cw = (W - 2 * M - gap * (cols - 1)) / cols, ch = (bot - top - gap * (rowsN - 1)) / rowsN - capH;
  for (let i = 0; i < imgs.length; i++) {
    const k = i % (cols * rowsN); if (k === 0) P.page();
    const cx = M + (k % cols) * (cw + gap), cy = top + Math.floor(k / cols) * (ch + capH + gap), p = imgs[i];
    const bytes = await C.readFile(p.fid), sc = Math.min(cw / p.w, ch / p.h), w = p.w * sc, h = p.h * sc;
    P.rect(cx, cy, cw, ch, { fill: [0.96, 0.96, 0.96] });
    P.image(cx + (cw - w) / 2, cy + (ch - h) / 2, w, h, bytes, p.w, p.h);
    P.text(cx, cy + ch + 13, clean(`${t('Photo')} ${i + 1}` + (p.tag ? ' · ' + t(PH_TAGS[p.tag]) : '') + (p.date ? ' · ' + dmy(p.date) : '')), { size: 9, bold: true, color: ink });
    if (p.cap) { let v = clean(p.cap); while (v && textWidth(v, 8.5) > cw) v = v.slice(0, -1); P.text(cx, cy + ch + 25, v.length < clean(p.cap).length ? v.slice(0, -1) + '…' : v, { size: 8.5 }); }
  }
  const n = P.count();
  for (let i = 0; i < n; i++) { P.onPage(i); P.text(M, H - 24, clean(`${s.nom || 'LGR · Lux Gestion Résidences'} — ${t('Notre dossier')} ${dosNo(id)}`), { size: 7.5, color: [0.5, 0.5, 0.5] }); P.text(W - M, H - 24, `${t('Page')} ${i + 1} / ${n}`, { size: 7.5, align: 'right', color: [0.5, 0.5, 0.5] }); }
  return new Blob([P.bytes()], { type: 'application/pdf' });
}
function dosPdfForm(id) {
  const D = get('dos', id) || {}, ph = dosPhotos(D), nImg = ph.filter((p) => p.kind === 'img').length, pdfs = ph.filter((p) => p.kind === 'pdf');
  const name = `${dosNo(id)}-photos.pdf`;
  const s = sheet(`<h3>📄 ${esc(t('PDF pour l’assurance'))}</h3><p class="mut small">${esc(t('Page 1 : votre société, la résidence, le sinistré, la date et la description. Puis les photos avec leur étiquette, leur date et leur légende.'))}</p>
    ${nImg ? '' : `<p class="err">${esc(t('Pas encore de photo dans ce dossier.'))}</p>`}
    <div class="typepick"><label class="chip"><input type="radio" name="per" value="2" hidden>${esc(t('2 photos par page'))}</label><label class="chip on"><input type="radio" name="per" value="4" checked hidden>${esc(t('4 photos par page'))}</label></div>
    ${pdfs.length ? `<p class="small">📎 ${esc(t('Les PDF du dossier partent avec : {0}', pdfs.map((p) => p.name).join(', ')))}</p>` : ''}
    <div class="row end wrap"><button class="btn g" data-a="x">${esc(t('Fermer'))}</button><button class="btn g" data-a="dl">⬇️ ${esc(t('Télécharger'))}</button><button class="btn g" data-a="pr">🖨️ ${esc(t('Imprimer'))}</button><button class="btn" data-a="send">📤 ${esc(t('Envoyer'))}</button></div>`);
  s.addEventListener('change', (e) => { if (e.target.name === 'per') $$('.typepick .chip', s).forEach((c) => c.classList.toggle('on', c.querySelector('input').checked)); });
  s.onclick = async (e) => {
    const a = e.target.closest('[data-a]'); if (!a) return;
    if (a.dataset.a === 'x') return closeSheet();
    const per = Number($('[name=per]:checked', s).value);
    a.disabled = true; toast(t('Préparation…'));
    try {
      const blob = await dosPdf(id, per);
      if (a.dataset.a === 'dl') download(blob, name);
      if (a.dataset.a === 'pr') { const u = URL.createObjectURL(blob); if (!window.open(u, '_blank')) download(blob, name); }
      if (a.dataset.a === 'send') {
        const att = await Promise.all(pdfs.map(async (p) => [new Blob([await C.readFile(p.fid)], { type: 'application/pdf' }), p.name]));
        await share([[blob, name], ...att], t('Dossier {0} — photos de la réparation', dosNo(id)));
        const R = get('dos', id); if (R && !R.sentAt) { R.sentAt = today(); put('dos', R); }
        closeSheet(); render();
      }
    } catch (x) { console.error(x); toast(t('Erreur : {0}', x.message)); }
    a.disabled = false;
  };
}

// ── 📈 Statistiques : les chiffres des documents de LGR (pas une comptabilité officielle) ──
// pastilles : 🔴 clignote = urgent, 🟡 pulse = à surveiller, 🟢 = tout va bien ; au survol, les documents concernés s'allument
let ST = { y: new Date().getFullYear(), q: '', ...(ls.get('lgrStats', null) || {}) };
const dayDiff2 = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
const dot = (c, title) => `<i class="dot ${c}"${title ? ` title="${esc(title)}"` : ''}></i>`;
function statsData() {
  const y = +ST.y, from = ST.q ? `${y}-${String(ST.q * 3 - 2).padStart(2, '0')}-01` : `${y}-01-01`, to = ST.q ? `${y}-${String(ST.q * 3).padStart(2, '0')}-31` : `${y}-12-31`;
  const inP = (d) => d.date && d.date >= from && d.date <= to;
  const docs = live('doc').filter(inP), ass = live('ass').filter(inP), now = today();
  const fac = docs.filter((d) => d.type === 'fac'), paid = fac.filter((d) => d.st === 'payee'), unpaid = fac.filter((d) => d.st !== 'payee');
  const late = live('doc').filter((d) => d.type === 'fac' && d.st !== 'payee' && d.date && dayDiff2(d.date, now) > 30);
  const sum = (l) => l.reduce((n, d) => n + (Number(d.montant) || 0), 0);
  // dossiers ouverts (aujourd'hui) : pas de facture, ou facture pas encore payée
  const by = {}; [...live('doc'), ...live('ass')].forEach((d) => { if (d.dos) (by[d.dos] = by[d.dos] || []).push(d); });
  live('dos').forEach((D) => { if (!by[D.id] && dosPhotos(D).length) by[D.id] = []; });
  const open = Object.keys(by).filter((id) => { const f = by[id].filter((x) => x.type === 'fac'); return !f.length || f.some((x) => x.st !== 'payee'); });
  const noFacPhotos = Object.keys(by).filter((id) => dosPhotos(get('dos', id)).length && !by[id].some((x) => x.type === 'fac'));
  const devWait = live('doc').filter((d) => d.type === 'dev' && (d.st || 'attente') === 'attente' && d.date && dayDiff2(d.date, now) > 15);
  const assWait = live('ass').filter((d) => (d.st || 'attente') === 'attente' && d.date && dayDiff2(d.date, now) > 30);
  return { y, from, to, docs, ass, fac, paid, unpaid, late, sum, open, noFacPhotos, devWait, assWait, by };
}
const rel = (l) => `data-rel="${l.map((x) => (typeof x === 'string' ? x : x.id)).join(' ')}"`;
function viewStats(main) {
  const S2 = statsData(), { fac, paid, unpaid, late, sum, open } = S2;
  const years = [...new Set([...live('doc'), ...live('ass')].map((d) => +String(d.date || '').slice(0, 4)).filter(Boolean).concat([new Date().getFullYear()]))].sort((a, b) => b - a);
  const lateIds = new Set(late.map((d) => d.id));
  const apDot = unpaid.some((d) => lateIds.has(d.id)) ? dot('r blink', t('Factures en retard (plus de 30 jours)')) : unpaid.length ? dot('y pulse', t('Factures à payer')) : dot('g');
  // par mois
  const months = Array.from({ length: 12 }, (_, m) => { const k = `${S2.y}-${String(m + 1).padStart(2, '0')}`; const l = live('doc').filter((d) => d.type === 'fac' && String(d.date || '').startsWith(k)); return { m, l, f: sum(l), p: sum(l.filter((d) => d.st === 'payee')) }; });
  const mx = Math.max(1, ...months.map((x) => x.f)), mName = (m) => new Date(2000, m, 1).toLocaleDateString(LOC[LANG], { month: 'short' });
  const chart = `<svg class="chart" viewBox="0 0 600 220" role="img">${months.map(({ m, l, f, p }) => { const x = 14 + m * 48, hf = Math.round(170 * f / mx), hp = Math.round(170 * p / mx), off = ST.q && Math.ceil((m + 1) / 3) !== +ST.q;
    return `<g class="mo${off ? ' off' : ''}" ${rel(l)}><title>${esc(mName(m))} : ${esc(t('facturé'))} ${esc(money(f))} · ${esc(t('encaissé'))} ${esc(money(p))}</title><rect x="${x - 4}" y="0" width="46" height="200" class="mbg"/><rect x="${x}" y="${190 - hf}" width="18" height="${hf}" class="bf"/><rect x="${x + 20}" y="${190 - hp}" width="18" height="${hp}" class="bp"/><text x="${x + 19}" y="210" text-anchor="middle">${esc(mName(m))}</text></g>`; }).join('')}</svg>`;
  // par syndic
  const syn = live('syn').map((s) => { const l = fac.filter((d) => d.syn === s.id), p = l.filter((d) => d.st === 'payee' && d.payeLe), days = p.length ? Math.round(p.reduce((n, d) => n + dayDiff2(d.date, d.payeLe), 0) / p.length) : null;
    return { s, l, f: sum(l), p: sum(l.filter((d) => d.st === 'payee')), a: sum(l.filter((d) => d.st !== 'payee')), days, late: l.filter((d) => lateIds.has(d.id)).length }; }).filter((r) => r.l.length).sort((a, b) => b.a - a.a || b.f - a.f);
  // par résidence
  const res = live('res').map((r) => { const l = S2.docs.filter((d) => d.res === r.id), dos = Object.keys(S2.by).filter((id) => (get('dos', id) || {}).res === r.id || S2.by[id].some((x) => x.res === r.id));
    return { r, l, n: l.length, f: sum(l.filter((d) => d.type === 'fac')), dos }; }).filter((x) => x.n || x.dos.length).sort((a, b) => b.f - a.f || b.n - a.n);
  // assurances
  const AS = Object.entries(STATES.ass).map(([k, lab]) => { const l = S2.ass.filter((d) => (d.st || 'attente') === k); return { k, lab, l, m: sum(l) }; });
  // à faire
  const todo = [
    ['r blink', t('Factures en retard (plus de 30 jours, pas payées)'), late, sum(late)],
    ['y pulse', t('Devis sans réponse depuis plus de 15 jours'), S2.devWait, sum(S2.devWait)],
    ['y pulse', t('Prises en charge en attente depuis plus de 30 jours'), S2.assWait, null],
    ['y pulse', t('Dossiers avec photos mais sans facture'), S2.noFacPhotos, null]].filter((x) => x[2].length);
  const chips = [...S2.docs, ...S2.ass].sort((a, b) => (a.date > b.date ? -1 : 1));
  const dosChips = Object.keys(S2.by).filter((id) => dosPhotos(get('dos', id)).length || S2.by[id].some((x) => chips.includes(x)));
  main.innerHTML = `<div class="stats"><div class="mhead"><img class="recapav" src="./icons/stats-320.webp" alt=""><h2>${esc(t('Statistiques'))}</h2><span class="grow"></span>
    <select class="chip sel" data-st="y">${years.map((y) => `<option${y === +ST.y ? ' selected' : ''}>${y}</option>`).join('')}</select>
    <select class="chip sel" data-st="q"><option value="">${esc(t('Toute l’année'))}</option>${[1, 2, 3, 4].map((q) => `<option value="${q}"${String(q) === String(ST.q) ? ' selected' : ''}>T${q}</option>`).join('')}</select></div>
  <p class="mut small">${esc(t('Les sommes et les nombres des documents enregistrés dans LGR. Ce n’est pas une comptabilité officielle.'))} · ${dot('r blink')} ${esc(t('urgent'))} ${dot('y pulse')} ${esc(t('à surveiller'))} ${dot('g')} ${esc(t('tout va bien'))}</p>
  <div class="kgrid">
    <div class="kbox" ${rel(fac)}><small>${esc(t('Facturé'))}</small><b>${money(sum(fac))}</b><span class="mut small">${fac.length} ${esc(t('factures'))}</span></div>
    <div class="kbox" ${rel(paid)}>${dot('g')}<small>${esc(t('Encaissé'))}</small><b>${money(sum(paid))}</b><span class="mut small">${paid.length} ${esc(t('payées'))}</span></div>
    <div class="kbox" ${rel(unpaid)}>${apDot}<small>${esc(t('À payer'))}</small><b>${money(sum(unpaid))}</b><span class="mut small">${unpaid.length} ${esc(t('factures'))}${late.length ? ` · ${late.length} ${esc(t('en retard'))}` : ''}</span></div>
    <div class="kbox" ${rel(open)}>${open.length ? dot('y pulse') : dot('g')}<small>${esc(t('Dossiers ouverts'))}</small><b>${open.length}</b><span class="mut small">${esc(t('aujourd’hui'))}</span></div>
  </div>
  <div class="card"><h4>📅 ${esc(t('Par mois'))} · ${S2.y} <span class="leg"><i class="lf"></i>${esc(t('facturé'))} <i class="lp"></i>${esc(t('encaissé'))}</span></h4>${chart}</div>
  <div class="card"><h4>🚦 ${esc(t('À faire'))}</h4>${todo.length ? todo.map(([c, l, items, m]) => `<div class="todo" ${rel(items)}>${dot(c)} <b>${items.length}</b> ${esc(l)}${m ? ` · <b>${money(m)}</b>` : ''}</div>`).join('') : `<div class="todo">${dot('g')} ${esc(t('Rien d’urgent : tout est en ordre.'))}</div>`}</div>
  <div class="card"><div class="row between"><h4>🏢 ${esc(t('Par syndic / gérance'))}</h4><span class="row"><button class="btn g sm" data-a="stx" data-t="syn">⬇️ Excel</button><button class="btn g sm" data-a="stp" data-t="syn">🖨️ PDF</button></span></div>
    ${syn.length ? `<table class="docs st"><thead><tr><th></th><th>${esc(t('Syndic'))}</th><th class="r">${esc(t('Factures'))}</th><th class="r">${esc(t('Facturé'))}</th><th class="r">${esc(t('Encaissé'))}</th><th class="r">${esc(t('À payer'))}</th><th class="r">${esc(t('Jours pour payer'))}</th></tr></thead><tbody>
    ${syn.map((x) => `<tr ${rel(x.l)} data-a="fsyn" data-id="${x.s.id}"><td>${x.late ? dot('r blink') : x.a ? dot('y pulse') : dot('g')}</td><td><b>${esc(x.s.nom)}</b></td><td class="r">${x.l.length}</td><td class="r">${money(x.f)}</td><td class="r">${money(x.p)}</td><td class="r">${money(x.a)}</td><td class="r">${x.days == null ? '—' : x.days + ' ' + esc(t('j'))}</td></tr>`).join('')}</tbody></table>` : `<div class="mut small">${esc(t('Aucune facture sur cette période.'))}</div>`}</div>
  <div class="card"><div class="row between"><h4>🏠 ${esc(t('Par résidence'))}</h4><span class="row"><button class="btn g sm" data-a="stx" data-t="res">⬇️ Excel</button><button class="btn g sm" data-a="stp" data-t="res">🖨️ PDF</button></span></div>
    ${res.length ? `<table class="docs st"><thead><tr><th>${esc(t('Résidence'))}</th><th>${esc(t('Syndic'))}</th><th class="r">${esc(t('Documents'))}</th><th class="r">${esc(t('Dossiers'))}</th><th class="r">${esc(t('Facturé'))}</th></tr></thead><tbody>
    ${res.map((x) => `<tr ${rel([...x.l, ...x.dos])} data-a="fres" data-id="${x.r.id}"><td><b>${esc(x.r.nom)}</b></td><td>${esc(synName(x.r.syn))}</td><td class="r">${x.n}</td><td class="r">${x.dos.length}</td><td class="r">${money(x.f)}</td></tr>`).join('')}</tbody></table>` : `<div class="mut small">${esc(t('Aucun document sur cette période.'))}</div>`}</div>
  <div class="card"><h4>🛡️ ${esc(t('Assurances'))}</h4><div class="kgrid small4">${AS.map((x) => `<div class="kbox" ${rel(x.l)}>${x.k === 'refusee' && x.l.length ? dot('r') : x.k === 'attente' && x.l.length ? dot('y pulse') : x.l.length ? dot('g') : ''}<small>${esc(t(x.lab))}</small><b>${x.l.length}</b><span class="mut small">${money(x.m)}</span></div>`).join('')}</div></div>
  <div class="card"><h4>🗂️ ${esc(t('Documents et dossiers concernés'))} <span class="mut small">${esc(t('(passez la souris sur un chiffre : ils s’allument)'))}</span></h4>
    <div class="dchips">${chips.map((d) => `<button class="dchip" data-doc="${d.id}" data-a="go" data-id="${d.id}">${tag(d)} <b>${esc(d.no || '—')}</b> <span class="mut">${dmy(d.date)}</span></button>`).join('')}${dosChips.map((id) => `<button class="dchip" data-doc="${id}" data-a="dosopen" data-id="${id}">🔗 <b>${esc(dosNo(id))}</b>${dosPhotos(get('dos', id)).length ? ` <span class="mut">📷 ${dosPhotos(get('dos', id)).length}</span>` : ''}</button>`).join('') || `<span class="mut small">—</span>`}</div></div></div>`;
  const W2 = $('.stats', main);
  $$('[data-st]', W2).forEach((s) => { s.onchange = () => { ST[s.dataset.st] = s.value; ls.set('lgrStats', ST); render(); }; });
  let on = null;
  const lit = (el) => { if (el === on) return; on = el; W2.classList.toggle('hl', !!el); $$('.lit', W2).forEach((x) => x.classList.remove('lit')); if (!el) return; el.classList.add('lit'); const ids = new Set(el.dataset.rel.split(' ').filter(Boolean)); $$('[data-doc]', W2).forEach((c) => { if (ids.has(c.dataset.doc)) c.classList.add('lit'); }); };
  W2.addEventListener('mouseover', (e) => lit(e.target.closest('[data-rel]')));
  W2.addEventListener('mouseleave', () => lit(null));
  W2.addEventListener('click', async (e) => {
    const a = e.target.closest('[data-a=stx],[data-a=stp]'); if (!a) return;
    const isS = a.dataset.t === 'syn', name = `LGR-${isS ? 'syndics' : 'residences'}-${S2.y}${ST.q ? '-T' + ST.q : ''}`;
    const head = isS ? [t('Syndic'), t('Factures'), t('Facturé'), t('Encaissé'), t('À payer'), t('Jours pour payer')] : [t('Résidence'), t('Syndic'), t('Documents'), t('Dossiers'), t('Facturé')];
    const rows = isS ? syn.map((x) => [x.s.nom, x.l.length, x.f, x.p, x.a, x.days ?? '']) : res.map((x) => [x.r.nom, synName(x.r.syn), x.n, x.dos.length, x.f]);
    const title = `${t('Statistiques')} · ${isS ? t('Par syndic / gérance') : t('Par résidence')} · ${S2.y}${ST.q ? ' T' + ST.q : ''}`;
    if (a.dataset.a === 'stx') download(await xlsxBlob(head, rows, t('Statistiques')), name + '.xlsx');
    else {
      const cols = isS ? [[head[0], 175], [head[1], 50, true], [head[2], 75, true], [head[3], 75, true], [head[4], 75, true], [head[5], 65, true]] : [[head[0], 170], [head[1], 130], [head[2], 55, true], [head[3], 55, true], [head[4], 105, true]];
      const fmt = (r) => isS ? [r[0], String(r[1]), money(r[2]), money(r[3]), money(r[4]), r[5] === '' ? '—' : r[5] + ' ' + t('j')] : [r[0], r[1], String(r[2]), String(r[3]), money(r[4])];
      download(await tablePdf(title, cols, rows.map(fmt), []), name + '.pdf');
    }
  });
}

// ── 🛡️ Assurances : prises en charge (PDF) liées au syndic / à la résidence / au client et au dossier d'intervention ──
let AF = { q: '', per: 'all', y: new Date().getFullYear(), from: '', to: '', syn: '', res: '', cli: '', cie: '', st: '', ...(ls.get('lgrAss', null) || {}), q: '' };
const saveA = () => ls.set('lgrAss', { ...AF, q: '' });
const cieList = () => [...new Set([...live('ass').map((a) => a.cie).filter(Boolean), ...KNOWN_CIES])].sort((a, b) => a.localeCompare(b));
function cliOptions(res, sel) { return `<option value="">—</option>${live('cli').filter((c) => !res || !c.res || c.res === res || c.id === sel).sort((a, b) => a.nom.localeCompare(b.nom)).map((c) => `<option value="${c.id}"${c.id === sel ? ' selected' : ''}>${esc(c.nom)}</option>`).join('')}`; }
function guessAss(text, name) {
  const T = (text || '') + '\n' + (name || ''), g = {}, nt = norm(T);
  const cie = cieList().find((c) => nt.includes(norm(c))); if (cie) g.cie = cie;
  const sn = T.match(/(?:sinistre|dossier|schaden(?:nummer)?|claim|r[ée]f[ée]rence)\s*(?:n[°ºo]\.?|nr\.?|num[ée]ro)?\s*[:#]?\s*([A-Z0-9][A-Z0-9\-/.]{3,24})/i); if (sn) g.no = sn[1].replace(/[.]+$/, '');
  const po = T.match(/(?:police|contrat|polizza|policy|vertrag)\s*(?:n[°ºo]\.?|nr\.?|num[ée]ro)?\s*[:#]?\s*([A-Z0-9][A-Z0-9\-/.]{3,24})/i); if (po) g.police = po[1].replace(/[.]+$/, '');
  const dates = [...T.matchAll(/\b(\d{1,2})[./-](\d{1,2})[./-](20\d{2})\b/g)].map((m) => `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`).filter((d) => !isNaN(Date.parse(d)));
  if (dates.length) g.date = dates[0];
  const ds = T.match(/(?:date du sinistre|survenu le|sinistre du|schadentag|data del sinistro)[^\d]{0,20}(\d{1,2})[./-](\d{1,2})[./-](20\d{2})/i); if (ds) g.dateSin = `${ds[3]}-${ds[2].padStart(2, '0')}-${ds[1].padStart(2, '0')}`;
  const amt = (re) => { const m = [...T.matchAll(re)]; return m.length ? parseAmount(m[m.length - 1][1]) : null; };
  const AM = '(\\d{1,3}(?:[ .’\'\\u00a0\\u202f]?\\d{3})*,\\d{2}|\\d+\\.\\d{2})';
  const pc = amt(new RegExp('(?:pris en charge|prise en charge|indemnit[ée]|montant accord[ée]|nous prenons en charge|remboursement)[^\\d\\n]{0,50}?' + AM, 'gi')); if (pc != null) g.montant = pc;
  const fr = amt(new RegExp('(?:franchise|selbstbeteiligung|franchigia)[^\\d\\n]{0,30}?' + AM, 'gi')); if (fr != null) g.franchise = fr;
  const r = live('res').find((x) => x.nom && nt.includes(norm(x.nom))); if (r) { g.res = r.id; g.syn = r.syn; }
  if (!g.syn) { const s = live('syn').find((x) => x.nom && nt.includes(norm(x.nom))); if (s) g.syn = s.id; }
  const c = live('cli').find((x) => x.nom && x.nom.length > 3 && nt.includes(norm(x.nom))); if (c) { g.cli = c.id; if (!g.res && c.res) { g.res = c.res; g.syn = (get('res', c.res) || {}).syn || g.syn; } }
  return g;
}
function assInfo(d) {
  const r = get('res', d.res), s = get('syn', d.syn), c = get('cli', d.cli);
  return `<dl class="info"><dt>${esc(t('Compagnie'))}</dt><dd><b>${esc(d.cie || '—')}</b></dd>
    <dt>${esc(t('N° de sinistre'))}</dt><dd>${esc(d.no || '—')}</dd>${d.police ? `<dt>${esc(t('N° de police'))}</dt><dd>${esc(d.police)}</dd>` : ''}
    <dt>${esc(t('Syndic'))}</dt><dd>${s ? `<a href="#/docs" data-a="fsyn" data-id="${s.id}">${esc(s.nom)}</a>` : '—'}</dd>
    <dt>${esc(t('Résidence'))}</dt><dd>${r ? `<a href="#/docs" data-a="fres" data-id="${r.id}">${esc(r.nom)}</a><div class="mut small">${esc(resAddr(r))}</div>` : '—'}</dd>
    <dt>${esc(t('Client'))}</dt><dd>${c ? `<a href="#/ass" data-a="acli" data-id="${c.id}">${esc(c.nom)}</a> <span class="mut small">· ${esc(t(CLI_TYPES[c.type] || ''))}</span>` : '—'}</dd>
    <dt>${esc(t('Date'))}</dt><dd>${dmy(d.date)}</dd>${d.dateSin ? `<dt>${esc(t('Date du sinistre'))}</dt><dd>${dmy(d.dateSin)}</dd>` : ''}
    <dt>${esc(t('Pris en charge'))}</dt><dd><b>${money(d.montant)}</b></dd>${d.franchise != null ? `<dt>${esc(t('Franchise'))}</dt><dd>${money(d.franchise)}</dd>` : ''}
    ${d.st === 'payee' && d.payeLe ? `<dt>${esc(t('Payée le'))}</dt><dd>${dmy(d.payeLe)}</dd>` : ''}
    ${d.objet ? `<dt>${esc(t('Sinistre'))}</dt><dd>${esc(d.objet)}</dd>` : ''}${d.notes ? `<dt>${esc(t('Notes'))}</dt><dd class="pre">${esc(d.notes)}</dd>` : ''}
    <dt>${esc(t('Fichier'))}</dt><dd class="small">${d.file ? esc(d.file.name) + ' · ' + Math.max(1, Math.round(d.file.size / 1024)) + ' Ko' : '—'}</dd></dl>
    <div class="stbtns">${Object.entries(STATES.ass).map(([v, l]) => `<button class="chip${d.st === v ? ' on' : ''}" data-a="setst" data-id="${d.id}" data-v="${v}">${esc(t(l))}</button>`).join('')}</div>`;
}
// fichier joint (nouveau ou remplacé) : chiffré, gardé sur l'appareil puis envoyé ; l'ancien reste dans oldFiles (rien ne se perd)
async function attachFile(rec, src, bytes) {
  const b = bytes || new Uint8Array(await src.arrayBuffer());
  if (b.length > 30 * 1024 * 1024) throw new Error(t('Fichier trop gros (30 Mo max.)'));
  const old = rec.file;
  rec.file = { id: await C.addFile(b), name: src.name, mime: src.type || '', size: b.length };
  if (old) rec.oldFiles = [...(rec.oldFiles || []), old];
  if (!bytes && kindOf(src.type, src.name) === 'pdf') rec.txt = (await pdfText(b)).text;
}
function assForm(d, { file, bytes, thumb, step, guessed = {}, onSave, onSkip } = {}) {
  const isNew = !d.id;
  const sg = (k) => guessed[k] != null && guessed[k] !== '' ? ` <span class="sugg" data-tt="Proposé d’après le document : vérifiez">✨</span>` : '';
  const amount = (v) => v != null ? esc(String(v).replace('.', ',')) : '';
  const s = sheet(`<h3>🛡️ ${esc(t(isNew ? 'Nouvelle prise en charge' : 'Modifier la prise en charge'))}${step ? ` <span class="mut small">· ${esc(t('fichier {0}', step))}</span>` : ''}</h3>
    <div class="dform">${thumb ? `<div class="thumb"><img src="${thumb}" alt=""></div>` : file ? `<div class="thumb file">📄<br><small>${esc(file.name)}</small></div>` : ''}
    <form data-f="ass"><datalist id="cies">${cieList().map((c) => `<option value="${esc(c)}">`).join('')}</datalist>
    <div class="grid2"><label>${esc(t('Compagnie d’assurance'))}${sg('cie')}<input name="cie" list="cies" value="${esc(d.cie)}" required placeholder="Foyer, La Luxembourgeoise, AXA…"></label><label>${esc(t('N° de sinistre'))}${sg('no')}<input name="no" value="${esc(d.no)}"></label></div>
    <div class="grid3"><label>${esc(t('N° de police'))}${sg('police')}<input name="police" value="${esc(d.police)}"></label><label>${esc(t('Date'))}${sg('date')}<input name="date" type="date" value="${esc(d.date)}" required></label><label>${esc(t('Date du sinistre'))}${sg('dateSin')}<input name="dateSin" type="date" value="${esc(d.dateSin)}"></label></div>
    <div class="grid2"><label>${esc(t('Syndic · gérance · agence'))}${sg('syn')}<span class="row"><select name="syn">${synOptions(d.syn)}</select><button type="button" class="btn g sq" data-a="qsyn">＋</button></span></label>
    <label>${esc(t('Résidence'))}${sg('res')}<span class="row"><select name="res">${resOptions(d.syn, d.res)}</select><button type="button" class="btn g sq" data-a="qres">＋</button></span></label></div>
    <label>${esc(t('Client'))}${sg('cli')}<span class="row"><select name="cli">${cliOptions(d.res, d.cli)}</select><button type="button" class="btn g sq" data-a="qcli" data-tt="Nouveau client">＋</button></span></label>${(() => { const cand = !d.cli && d.txt ? namesIn(d.txt).find((x) => !live('cli').some((c) => norm(c.nom) === norm(x.nom))) : null; return cand ? `<button type="button" class="lnk small newcli" data-a="qcliname" data-n="${esc(cand.nom)}" data-ty="${esc(cand.type || '')}">＋ ${esc(t('Créer le client « {0} »', cand.nom))}</button>` : ''; })()}
    <label>${esc(t('Sinistre (nature)'))}<input name="objet" value="${esc(d.objet)}" placeholder="Dégât des eaux, bris de vitre…"></label>
    <div class="grid3"><label>${esc(t('Pris en charge (€)'))}${sg('montant')}<input name="montant" inputmode="decimal" value="${amount(d.montant)}" placeholder="1 240,00"></label><label>${esc(t('Franchise (€)'))}${sg('franchise')}<input name="franchise" inputmode="decimal" value="${amount(d.franchise)}"></label>
    <label>${esc(t('État'))}<select name="st">${Object.entries(STATES.ass).map(([v, l]) => `<option value="${v}"${(d.st || 'attente') === v ? ' selected' : ''}>${esc(t(l))}</option>`).join('')}</select></label></div>
    <label>${esc(t('Notes'))}<textarea name="notes" rows="2">${esc(d.notes)}</textarea></label>
    ${!isNew ? `<label class="small">${esc(t('Remplacer le fichier'))}<input type="file" name="file" accept="${ACCEPT}"></label>` : ''}
    <div class="err"></div>
    <div class="row end">${onSkip ? `<button type="button" class="btn g" data-a="skip">${esc(t('Ignorer ce fichier'))}</button>` : `<button type="button" class="btn g" data-a="x">${esc(t('Annuler'))}</button>`}<button class="btn">${esc(t('Enregistrer'))}</button></div></form></div>`, { wide: true, onClose: () => { if (thumb) URL.revokeObjectURL(thumb); } });
  const f = $('form', s);
  s.addEventListener('change', (e) => {
    if (e.target.name === 'syn') { f.res.innerHTML = resOptions(f.syn.value, f.res.value && (get('res', f.res.value) || {}).syn === f.syn.value ? f.res.value : ''); f.cli.innerHTML = cliOptions(f.res.value, f.cli.value); }
    if (e.target.name === 'res') { if (f.res.value && !f.syn.value) { const r = get('res', f.res.value); if (r) { f.syn.innerHTML = synOptions(r.syn); f.res.innerHTML = resOptions(r.syn, r.id); } } f.cli.innerHTML = cliOptions(f.res.value, f.cli.value); }
    if (e.target.name === 'cli' && f.cli.value && !f.res.value) { const c = get('cli', f.cli.value); if (c && c.res) { const r = get('res', c.res); f.syn.innerHTML = synOptions(r ? r.syn : ''); f.res.innerHTML = resOptions(r ? r.syn : '', c.res); } }
  });
  s.addEventListener('click', (e) => {
    const a = e.target.closest('[data-a]'); if (!a) return;
    if (a.dataset.a === 'x') closeSheet();
    if (a.dataset.a === 'skip') { closeSheet(); onSkip(); }
    if (a.dataset.a === 'qsyn') synForm({}, (x) => { f.syn.innerHTML = synOptions(x.id); f.res.innerHTML = resOptions(x.id, ''); });
    if (a.dataset.a === 'qres') resForm({ syn: f.syn.value }, (x) => { f.syn.innerHTML = synOptions(x.syn); f.res.innerHTML = resOptions(x.syn, x.id); f.cli.innerHTML = cliOptions(x.id, f.cli.value); });
    if (a.dataset.a === 'qcli') cliForm({ res: f.res.value }, (x) => { f.cli.innerHTML = cliOptions(f.res.value, x.id); });
    if (a.dataset.a === 'qcliname') cliForm({ nom: a.dataset.n, type: a.dataset.ty || 'proprietaire', res: f.res.value }, (x) => { f.cli.innerHTML = cliOptions(f.res.value, x.id); a.remove(); });
  });
  f.onsubmit = async (e) => {
    e.preventDefault();
    const btn = f.querySelector('button:not([type=button])'); btn.disabled = true;
    try {
      const rec = isNew ? { ...d } : get('ass', d.id);
      Object.assign(rec, { type: 'ass', cie: f.cie.value.trim(), no: f.no.value.trim(), police: f.police.value.trim(), date: f.date.value, dateSin: f.dateSin.value, syn: f.syn.value, res: f.res.value, cli: f.cli.value, objet: f.objet.value.trim(), montant: parseAmount(f.montant.value), franchise: parseAmount(f.franchise.value), st: f.st.value, notes: f.notes.value.trim() });
      if (rec.st === 'payee' && !rec.payeLe) rec.payeLe = today();
      const nf = f.file && f.file.files[0];
      if (file || nf) await attachFile(rec, file || nf, file ? bytes : null);
      if (isNew) rec.added = new Date().toISOString();
      put('ass', rec);
      sheets.at(-1).onClose = null; closeSheet();
      if (onSave) onSave(rec); else toast(t('Enregistré'));
      if (thumb) URL.revokeObjectURL(thumb);
    } catch (x) { $('.err', s).textContent = x.message; btn.disabled = false; }
  };
}
function filterAss(f) {
  const p = period(f), q = norm(f.q).split(/\s+/).filter(Boolean);
  return live('ass').filter((d) => (!f.cie || norm(d.cie) === norm(f.cie)) && (!f.syn || d.syn === f.syn) && (!f.res || d.res === f.res) && (!f.cli || d.cli === f.cli) && (!f.st || d.st === f.st) && (!p || (d.date >= p[0] && d.date <= p[1])) && (!q.length || q.every((w) => hay(d).includes(w))))
    .sort((a, b) => ((b.date || '') + (b.added || '')).localeCompare((a.date || '') + (a.added || '')));
}
function assTotals(list) {
  const sum = (l, k = 'montant') => l.reduce((n, d) => n + (d[k] || 0), 0);
  return { n: list.length, pris: sum(list.filter((d) => d.st !== 'refusee')), franchise: sum(list.filter((d) => d.st !== 'refusee'), 'franchise'), payee: sum(list.filter((d) => d.st === 'payee')), attente: sum(list.filter((d) => d.st === 'attente' || d.st === 'acceptee')) };
}
const assTotRows = (tot) => [[t('Total pris en charge'), tot.pris], [t('dont payé'), tot.payee], [t('dont à recevoir'), tot.attente], [t('Franchises'), tot.franchise]];
function assTitle(f) {
  return [t('Prises en charge'), f.cie, synName(f.syn), resName(f.res), cliName(f.cli), perLabel(f), f.st ? t(STATES.ass[f.st]) : ''].filter(Boolean).join(' · ');
}
const assFname = (f, ext) => ('LGR-' + assTitle(f)).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w.-]+/g, '_').replace(/_+/g, '_').slice(0, 90) + '.' + ext;
function assFilterBar(f) {
  const years = [...new Set([new Date().getFullYear(), ...live('ass').map((d) => +String(d.date).slice(0, 4)).filter(Boolean)])].sort((a, b) => b - a);
  const opt = (name, items, all) => `<select class="chip sel" data-f="a" name="${name}"><option value="">${esc(all)}</option>${items.map(([v, l]) => `<option value="${esc(v)}"${f[name] === v ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
  return `<div class="chips">${opt('st', Object.entries(STATES.ass).map(([v, l]) => [v, '● ' + t(l)]), '● ' + t('Tous les états'))}
    ${opt('cie', [...new Set(live('ass').map((d) => d.cie).filter(Boolean))].sort().map((c) => [c, c]), '🛡️ ' + t('Toutes les compagnies'))}
    <select class="chip sel" data-f="a" name="per">${[['all', 'Toutes les dates'], ['m0', 'Ce mois-ci'], ['m1', 'Le mois dernier'], ['q1', 'T1'], ['q2', 'T2'], ['q3', 'T3'], ['q4', 'T4'], ['s1', '1er semestre'], ['s2', '2e semestre'], ['y', 'Année'], ['custom', 'Du… au…']].map(([v, l]) => `<option value="${v}"${f.per === v ? ' selected' : ''}>📅 ${esc(t(l))}</option>`).join('')}</select>
    ${/^(q|s|y)/.test(f.per) ? `<select class="chip sel" data-f="a" name="y">${years.map((y) => `<option${+f.y === y ? ' selected' : ''}>${y}</option>`).join('')}</select>` : ''}
    ${f.per === 'custom' ? `<input class="chip sel" type="date" data-f="a" name="from" value="${esc(f.from)}"><input class="chip sel" type="date" data-f="a" name="to" value="${esc(f.to)}">` : ''}
    ${opt('syn', live('syn').sort((a, b) => a.nom.localeCompare(b.nom)).map((x) => [x.id, x.nom]), '🏢 ' + t('Tous les syndics'))}
    ${opt('res', live('res').filter((r) => !f.syn || r.syn === f.syn).sort((a, b) => a.nom.localeCompare(b.nom)).map((x) => [x.id, x.nom]), '🏠 ' + t('Toutes les résidences'))}
    ${opt('cli', live('cli').sort((a, b) => a.nom.localeCompare(b.nom)).map((x) => [x.id, x.nom]), '👤 ' + t('Tous les clients'))}
    ${f.per !== 'all' || f.syn || f.res || f.cli || f.cie || f.st ? `<button class="chip clr" data-a="aclear">✕ ${esc(t('Effacer les filtres'))}</button>` : ''}</div>`;
}
function viewAss(main) {
  const list = filterAss(AF), tot = assTotals(list);
  main.innerHTML = `<div class="mhead"><img class="recapav" src="./icons/ass-320.webp" alt=""><h2>${esc(t('Assurances'))}</h2><span class="mut small">${esc(perLabel(AF))}</span><a class="btn g" href="#/clients">👤 ${esc(t('Clients'))}</a></div>
  <p class="mut small" style="margin:0 0 10px">${esc(t('Les prises en charge des assurances (PDF), liées au syndic, à la résidence, au client et au dossier d’intervention.'))}</p>
  <div class="search"><span>🔍</span><input id="aq" type="search" placeholder="Rechercher : compagnie, n° de sinistre, client, résidence…" value="${esc(AF.q)}" autocomplete="off"></div>
  ${assFilterBar(AF)}
  ${!live('ass').length ? `<div class="welcome"><h3>${esc(t('Pour commencer'))}</h3><ol><li><button class="lnk" data-a="newcli">👤 ${esc(t('Ajoutez vos clients (propriétaires, locataires, copropriétés)'))}</button></li><li><button class="lnk" data-a="addass">🛡️ ${esc(t('Ajoutez les prises en charge reçues des assurances (PDF)'))}</button></li><li class="mut small">🔗 ${esc(t('Puis reliez-les au devis, au rapport et à la facture : Dev. → Rap. → Fac. → Ass.'))}</li></ol></div>`
  : list.length ? `<table class="docs"><thead><tr><th>${esc(t('Compagnie'))}</th><th>${esc(t('N° de sinistre'))}</th><th>${esc(t('Résidence · client'))}</th><th>${esc(t('Date'))}</th><th class="r">${esc(t('Pris en charge'))}</th><th>${esc(t('État'))}</th><th class="xc"></th></tr></thead><tbody>
    ${list.slice(0, LIMIT).map((d) => `<tr class="${d.id === SEL ? 'sel' : ''}" data-a="open" data-id="${d.id}"><td><span class="tag t-ass">${esc(d.cie || t('Ass.'))}</span></td><td><b>${esc(d.no || '—')}</b>${d.dos ? ' <span class="mut">🔗</span>' : ''}</td><td>${esc(resName(d.res) || '—')}<div class="mut small">${esc([cliName(d.cli), synName(d.syn)].filter(Boolean).join(' · '))}${d.objet ? ' · ' + esc(d.objet) : ''}</div></td><td>${dmy(d.date)}</td><td class="r">${money(d.montant)}</td><td>${stTag(d)}</td><td class="xc"><span class="xdel" role="button" data-a="del" data-id="${d.id}" data-tt="Mettre à la corbeille">✕</span></td></tr>`).join('')}
    </tbody></table>` : `<div class="empty">${esc(t('Aucune prise en charge ne correspond.'))}</div>`}
  <div class="bar"><span class="small">${esc(t('{0} prise(s) en charge', tot.n))}<br>${esc(t('pris en charge {0} · à recevoir {1}', money(tot.pris), money(tot.attente)))}</span>
  <span class="row wrap"><button class="btn g" data-a="axls">⬇️ Excel</button><button class="btn g" data-a="apdf">⬇️ PDF</button><button class="btn g" data-a="aprint">🖨️ ${esc(t('Imprimer'))}</button><button class="btn g" data-a="ashare">📤 ${esc(t('Envoyer'))}</button><button class="btn" data-a="addass">＋ ${esc(t('Prise en charge'))}</button></span></div>`;
}
function assXlsx(f) {
  const list = filterAss({ ...f, q: '' }), O = { dev: 0, rap: 1, fac: 2, ass: 3 };
  const head = [t('Compagnie'), t('N° de sinistre'), t('N° de police'), t('Date'), t('Date du sinistre'), t('Syndic'), t('Résidence'), t('Adresse'), t('Client'), t('Sinistre'), t('Pris en charge (€)'), t('Franchise (€)'), t('État'), t('Payée le'), t('Dossier'), t('Fichier')];
  const rows = list.map((d) => [d.cie || '', d.no || '', d.police || '', dmy(d.date), d.dateSin ? dmy(d.dateSin) : '', synName(d.syn), resName(d.res), resAddr(get('res', d.res)), cliName(d.cli), d.objet || '', d.montant ?? '', d.franchise ?? '', t(stLabel(d)), d.payeLe ? dmy(d.payeLe) : '',
    d.dos ? [...live('doc'), ...live('ass')].filter((x) => x.dos === d.dos).sort((a, b) => O[a.type] - O[b.type]).map((x) => TYPES[x.type] + ' ' + (x.no || '')).join(' → ') : '', fileName(d)]);
  rows.push([]); assTotRows(assTotals(list)).forEach(([l, v]) => rows.push(['', '', '', '', '', '', '', '', '', l, v]));
  return xlsxBlob(head, rows, t('Prises en charge'));
}
async function assPdf(f) {
  const list = filterAss({ ...f, q: '' });
  return tablePdf(assTitle(f), [[t('Compagnie'), 72], [t('N° de sinistre'), 72], [t('Date'), 56], [t('Résidence'), 92], [t('Client'), 82], [t('Pris en charge'), 70, true], [t('État'), 71]],
    list.map((d) => [d.cie, d.no, dmy(d.date), resName(d.res), cliName(d.cli), money(d.montant), t(stLabel(d))]), assTotRows(assTotals(list)));
}
function assPrintHtml(f) {
  const list = filterAss({ ...f, q: '' }), s = S.db.soc || {};
  return `<div class="rhead"><div class="rsoc">${s.logo ? `<img src="${esc(s.logo)}" alt="">` : ''}<div><b>${esc(s.nom || '')}</b><div class="small">${esc([s.adresse, s.email, s.tel].filter(Boolean).join(' · '))}</div></div></div><div class="rtitle"><div class="small mut">${esc(t('Récapitulatif'))} · ${dmy(today())}</div><b>${esc(assTitle(f))}</b></div></div>
  <table class="docs"><thead><tr><th>${esc(t('Compagnie'))}</th><th>${esc(t('N° de sinistre'))}</th><th>${esc(t('Date'))}</th><th>${esc(t('Résidence'))}</th><th>${esc(t('Client'))}</th><th class="r">${esc(t('Pris en charge'))}</th><th>${esc(t('État'))}</th></tr></thead><tbody>
  ${list.map((d) => `<tr><td>${esc(d.cie)}</td><td><b>${esc(d.no)}</b></td><td>${dmy(d.date)}</td><td>${esc(resName(d.res))}</td><td>${esc(cliName(d.cli))}</td><td class="r">${money(d.montant)}</td><td>${esc(t(stLabel(d)))}</td></tr>`).join('')}</tbody>
  <tfoot>${assTotRows(assTotals(list)).map(([l, v]) => `<tr><td colspan="5"><b>${esc(l)}</b></td><td class="r"><b>${money(v)}</b></td><td></td></tr>`).join('')}</tfoot></table>`;
}
// ── 👤 Clients (propriétaires, locataires, copropriétés…) ──
function cliForm(x, done) {
  const isNew = !x.id, ty = x.type || 'proprietaire';
  const s = sheet(`<h3>👤 ${esc(t(isNew ? 'Nouveau client' : 'Modifier le client'))}</h3><form data-f="cli">
    <div class="typepick">${Object.entries(CLI_TYPES).map(([k, l]) => `<label class="chip${ty === k ? ' on' : ''}"><input type="radio" name="type" value="${k}"${ty === k ? ' checked' : ''} hidden>${esc(t(l))}</label>`).join('')}</div>
    <label>${esc(t('Nom'))}<input name="nom" value="${esc(x.nom)}" required></label>
    <label>${esc(t('Résidence'))}<select name="res">${resOptions('', x.res)}</select></label>
    <div class="grid2"><label>${esc(t('Téléphone'))}<input name="tel" type="tel" value="${esc(x.tel)}"></label><label>${esc(t('E-mail'))}<input name="email" type="email" value="${esc(x.email)}"></label></div>
    <label>${esc(t('Notes'))}<textarea name="notes" rows="2">${esc(x.notes)}</textarea></label>
    <div class="dupwarn" hidden></div>
    <div class="row end"><button type="button" class="btn g" data-a="x">${esc(t('Annuler'))}</button><button class="btn">${esc(t('Enregistrer'))}</button></div></form>`);
  s.addEventListener('change', (e) => { if (e.target.name === 'type') $$('.typepick .chip', s).forEach((c) => c.classList.toggle('on', c.querySelector('input').checked)); });
  let force = false, dup = null;
  s.onclick = (e) => {
    const a = e.target.closest('[data-a]'); if (!a) return;
    if (a.dataset.a === 'x') closeSheet();
    if (a.dataset.a === 'dupopen') { closeSheet(); if (done) done(dup); else cliForm(dup); }
    if (a.dataset.a === 'dupforce') { force = true; $('form', s).requestSubmit(); }
  };
  $('form', s).onsubmit = (e) => {
    e.preventDefault(); const f = e.target;
    dup = force ? null : live('cli').find((c) => c.id !== x.id && sameCli(c, { nom: f.nom.value, res: f.res.value }));
    if (dup) {
      const w = $('.dupwarn', s); w.hidden = false;
      w.innerHTML = `⚠️ <b>${esc(t('Ce client existe déjà'))}</b> : ${esc(dup.nom)}${dup.res ? ' · ' + esc(resName(dup.res)) : ''}<div class="row end"><button type="button" class="btn g sm" data-a="dupforce">${esc(t('Créer quand même'))}</button><button type="button" class="btn sm" data-a="dupopen">${esc(t('Ouvrir l’existant'))}</button></div>`;
      return;
    }
    const rec = isNew ? {} : get('cli', x.id);
    Object.assign(rec, { type: f.type.value, nom: f.nom.value.trim(), res: f.res.value, tel: f.tel.value.trim(), email: f.email.value.trim(), notes: f.notes.value.trim() });
    put('cli', rec); closeSheet(); if (done) done(rec); else render();
  };
}
const cliKey = (n) => norm(n).replace(/[^a-z0-9]+/g, ' ').trim();
const sameCli = (a, b) => cliKey(a.nom) && cliKey(a.nom) === cliKey(b.nom) && (!a.res || !b.res || a.res === b.res);
const cliLinks = (id) => [...live('doc'), ...live('ass')].filter((x) => x.cli === id);
const dupsOf = (c) => live('cli').filter((o) => o.id !== c.id && sameCli(o, c));
async function mergeCli(id) {
  const c = get('cli', id), grp = [c, ...dupsOf(c)];
  grp.sort((a, b) => cliLinks(b.id).length - cliLinks(a.id).length || (a.u || 0) - (b.u || 0));
  const keep = grp[0], others = grp.slice(1), n = others.reduce((k, o) => k + cliLinks(o.id).length, 0);
  if (!(await ask(t('Fusionner {0} fiches « {1} » en une seule ? {2} document(s) passent sur la fiche gardée, le doublon va dans la corbeille.', grp.length, keep.nom, n), { ok: '🔀 Fusionner' }))) return;
  for (const o of others) {
    cliLinks(o.id).forEach((x) => { x.cli = keep.id; put(colOf(x), x); });
    for (const k of ['res', 'tel', 'email', 'notes', 'type']) if (!keep[k] && o[k]) keep[k] = o[k];
    trash('cli', o.id);
  }
  put('cli', keep); toast(t('Fusionné')); render();
}
function viewClients(main) {
  const ass = live('ass');
  const list = live('cli').sort((a, b) => a.nom.localeCompare(b.nom));
  main.innerHTML = `<div class="mhead"><img class="recapav" src="./icons/cli-320.webp" alt=""><h2>${esc(t('Clients'))}</h2><span class="grow"></span><label class="btn g">📥 ${esc(t('Importer (Excel, CSV, PDF)'))}<input type="file" hidden accept=".xlsx,.csv,.txt,.pdf" id="impcli"></label><button class="btn g" data-a="scancli">🔎 ${esc(t('Trouver dans les PDF'))}</button><button class="btn" data-a="newcli">＋ ${esc(t('Client'))}</button></div>
  ${list.length ? `<div class="cards">${list.map((c) => { const l = ass.filter((a) => a.cli === c.id), tot = assTotals(l); return `<div class="card"><div class="row between"><div><span class="tag">${esc(t(CLI_TYPES[c.type] || 'Autre'))}</span> <b class="cname">${esc(c.nom)}</b></div><span class="row"><button class="btn g sm" data-a="editcli" data-id="${c.id}">✏️</button><button class="xdel" data-a="delent" data-c="cli" data-id="${c.id}" data-tt="Mettre à la corbeille">✕</button></span></div>${dupsOf(c).length ? `<div class="dupwarn small">⚠️ ${esc(t('Doublon possible'))} <button class="btn sm" data-a="mergecli" data-id="${c.id}">🔀 ${esc(t('Fusionner'))}</button></div>` : ''}
    <div class="mut small">${esc([resName(c.res), c.tel, c.email].filter(Boolean).join(' · '))}</div>
    <div class="kpis"><span><b>${l.length}</b> ${esc(t('prise(s) en charge'))}</span><span><b>${money(tot.pris)}</b> ${esc(t('pris en charge'))}</span></div>
    <div class="row wrap"><button class="btn g sm" data-a="acli" data-id="${c.id}">🛡️ ${esc(t('Prises en charge'))}</button>${c.email ? `<a class="btn g sm" href="mailto:${esc(c.email)}">✉️</a>` : ''}${c.tel ? `<a class="btn g sm" href="tel:${esc(c.tel)}">📞</a>` : ''}</div></div>`; }).join('')}</div>`
  : `<div class="empty">${esc(t('Aucun client pour l’instant.'))}<br><br><button class="btn" data-a="newcli">＋ ${esc(t('Ajouter un client'))}</button></div>`}`;
  const ic = $('#impcli', main); if (ic) ic.onchange = (e) => { const f = e.target.files[0]; if (f) importClients(f); };
}

// ── 📥 Importer : documents, prises en charge, listes de clients (Excel, CSV, PDF), clients trouvés dans les PDF ──
const IMPORT_KINDS = [
  { k: 'doc', ic: '📄', t: 'Devis, rapports, factures', f: 'PDF · JPG · PNG · HEIC · Word (.doc, .docx) · Excel (.xls, .xlsx) · plusieurs à la fois', acc: ACCEPT },
  { k: 'ass', ic: '🛡️', t: 'Prises en charge des assurances', f: 'PDF · JPG · PNG · HEIC · plusieurs à la fois', acc: '.pdf,.jpg,.jpeg,.png,.heic,.heif,.webp,application/pdf,image/*' },
  { k: 'cli', ic: '👤', t: 'Liste de clients', f: 'Excel (.xlsx) · CSV (.csv) · PDF (une liste) · texte (.txt)', acc: '.xlsx,.csv,.txt,.pdf,text/csv,application/pdf' },
];
function viewImport(main) {
  main.innerHTML = `<div class="mhead"><h2>📥 ${esc(t('Importer'))}</h2></div><p class="mut">${esc(t('Choisissez ce que vous importez, puis déposez les fichiers (ou touchez pour les choisir). Rien n’est enregistré sans votre confirmation.'))}</p>
  <div class="impgrid">${IMPORT_KINDS.map((x) => `<label class="drop impbox" data-imp="${x.k}"><input type="file" multiple accept="${x.acc}" hidden data-imp="${x.k}"><div class="big">${x.ic}</div><b>${esc(t(x.t))}</b><div class="fmt">${esc(t(x.f))}</div></label>`).join('')}
  <div class="drop impbox" data-a="scancli"><div class="big">🔎</div><b>${esc(t('Trouver les clients dans les PDF'))}</b><div class="fmt">${esc(t('Lit les PDF déjà chargés (ceux qui contiennent du texte) et propose les clients trouvés, avec leurs documents.'))}</div></div>
  <a class="drop impbox" href="#/reglages"><div class="big">📦</div><b>${esc(t('Sauvegarde LGR'))}</b><div class="fmt">${esc(t('Fichier .lgr (dans Réglages → Sauvegarde chiffrée)'))}</div></a></div>
  <p class="mut small">⚠️ ${esc(t('Les PDF scannés (photo d’une feuille) et les photos ne contiennent pas de texte : l’app ne peut pas y lire les noms ni les numéros.'))}</p>`;
  $$('.impbox[data-imp]', main).forEach((box) => {
    const go = (files) => { const k = box.dataset.imp; if (!files.length) return; if (k === 'cli') importClients(files[0]); else addDocs(files, k); };
    box.querySelector('input').onchange = (e) => go([...e.target.files]);
    box.ondragover = (e) => { e.preventDefault(); e.stopPropagation(); box.classList.add('over'); }; box.ondragleave = () => box.classList.remove('over');
    box.ondrop = (e) => { e.preventDefault(); e.stopPropagation(); box.classList.remove('over'); go([...e.dataTransfer.files]); };
  });
}
// petit lecteur .xlsx (ZIP + XML), sans bibliothèque : première feuille
async function readXlsx(u8) {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength); let e = u8.length - 22;
  while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('xlsx');
  const n = dv.getUint16(e + 10, true); let o = dv.getUint32(e + 16, true); const files = {};
  for (let i = 0; i < n; i++) {
    const m = dv.getUint16(o + 10, true), cs = dv.getUint32(o + 20, true), nl = dv.getUint16(o + 28, true), xl = dv.getUint16(o + 30, true), cl = dv.getUint16(o + 32, true), lo = dv.getUint32(o + 42, true);
    const name = new TextDecoder().decode(u8.subarray(o + 46, o + 46 + nl));
    const start = lo + 30 + dv.getUint16(lo + 26, true) + dv.getUint16(lo + 28, true);
    files[name] = { m, data: u8.subarray(start, start + cs) }; o += 46 + nl + xl + cl;
  }
  const txt = async (name) => { const f = files[name]; if (!f) return ''; const b = f.m === 0 ? f.data : new Uint8Array(await new Response(new Blob([f.data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()); return new TextDecoder().decode(b); };
  const xml = (s) => new DOMParser().parseFromString(s, 'application/xml');
  const tags = (d, tg) => [...d.getElementsByTagNameNS('*', tg)];
  const ss = tags(xml(await txt('xl/sharedStrings.xml') || '<sst/>'), 'si').map((si) => tags(si, 't').map((x) => x.textContent).join(''));
  const sheet = Object.keys(files).filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/.test(k)).sort()[0];
  if (!sheet) throw new Error('xlsx');
  const colIdx = (r) => { let c = 0; for (const ch of r.replace(/\d+/g, '')) c = c * 26 + ch.charCodeAt(0) - 64; return c - 1; };
  return tags(xml(await txt(sheet)), 'row').map((row) => { const out = []; tags(row, 'c').forEach((c) => { const ty = c.getAttribute('t'), v = tags(c, 'v')[0]; out[colIdx(c.getAttribute('r') || 'A1')] = ty === 's' ? ss[+(v ? v.textContent : 0)] : ty === 'inlineStr' ? tags(c, 't').map((x) => x.textContent).join('') : v ? v.textContent : ''; }); return [...out].map((x) => (x ?? '').toString().trim()); });
}
function readCsv(text) {
  const first = text.split(/\r?\n/)[0] || '', sep = [';', '\t', ','].sort((a, b) => first.split(b).length - first.split(a).length)[0];
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
    else if (c === '"') q = true; else if (c === sep) { row.push(cur.trim()); cur = ''; } else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cur.trim()); rows.push(row); row = []; cur = ''; } else cur += c;
  }
  if (cur || row.length) { row.push(cur.trim()); rows.push(row); }
  return rows.filter((r) => r.some(Boolean));
}
const COLS_CLI = { nom: /^(nom|name|client|clients|raison sociale|soci[ée]t[ée]|nom et pr[ée]nom|nom complet|denomination|d[ée]nomination)$/, prenom: /^(pr[ée]nom|first ?name)$/, type: /^(type|qualit[ée]|statut|r[ôo]le)$/, res: /^(r[ée]sidence|immeuble|b[âa]timent|building|copropri[ée]t[ée]|palazzo)$/, adr: /^(adresse|address|rue)$/, tel: /^(t[ée]l[ée]?phone|t[ée]l\.?|gsm|mobile|portable|phone)$/, email: /^(e-?mail|mail|courriel)$/, notes: /^(notes?|remarques?|commentaires?)$/ };
const typeOf = (v) => { const n = norm(v); return /copro/.test(n) ? 'copro' : /locat|tenant|mieter|inquilin/.test(n) ? 'locataire' : /propri|owner|eigent/.test(n) ? 'proprietaire' : ''; };
function matchRes(v) { const n = norm(v); if (!n) return ''; const r = live('res').find((x) => { const a = norm(x.nom), b = norm(resAddr(x)); return (a && (n.includes(a) || a.includes(n))) || (b && n.length > 6 && (b.includes(n) || n.includes(norm([x.rue, x.num].filter(Boolean).join(' '))))); }); return r ? r.id : ''; }
function rowsToClients(rows) {
  let head = (rows[0] || []).map((h) => norm(h).replace(/[:*]/g, '').trim()), map = {};
  head.forEach((h, i) => { for (const [k, re] of Object.entries(COLS_CLI)) if (re.test(h) && map[k] == null) map[k] = i; });
  const hasHead = map.nom != null; if (!hasHead) map = { nom: 0 };
  return rows.slice(hasHead ? 1 : 0).map((r) => {
    const nom = [r[map.prenom], r[map.nom]].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
    const resTxt = [r[map.res], r[map.adr]].filter(Boolean).join(' ');
    return { nom, type: typeOf(r[map.type] || '') || typeOf(nom), res: matchRes(resTxt) || matchRes(nom), tel: r[map.tel] || '', email: r[map.email] || '', notes: [r[map.notes], !matchRes(resTxt) && r[map.adr] ? r[map.adr] : ''].filter(Boolean).join(' · ') };
  }).filter((c) => c.nom && c.nom.length > 1 && c.nom.length < 90);
}
async function importClients(file) {
  let rows = [];
  try {
    const u8 = new Uint8Array(await file.arrayBuffer());
    if (/\.xlsx$/i.test(file.name) || (u8[0] === 0x50 && u8[1] === 0x4b)) rows = await readXlsx(u8);
    else if (/\.pdf$/i.test(file.name) || file.type === 'application/pdf') rows = (await pdfText(u8, 60)).text.split('\n').map((l) => l.split(/\s{3,}|\t|;/).map((x) => x.trim()));
    else rows = readCsv(new TextDecoder().decode(u8));
  } catch { return toast(t('Fichier non reconnu.')); }
  const list = rowsToClients(rows);
  if (!list.length) return toast(t('Aucun client trouvé dans ce fichier.'));
  previewClients(list.map((c) => ({ ...c, docs: [] })), t('Clients du fichier « {0} »', file.name));
}
// proposition à confirmer : chaque ligne avec case, nom, type, résidence ; les clients déjà là sont décochés (rien en double)
function previewClients(list, title) {
  const ex = new Map(live('cli').map((c) => [norm(c.nom), c]));
  const s = sheet(`<h3>👤 ${esc(title)}</h3><p class="mut small">${esc(t('Vérifiez, corrigez si besoin, décochez ce qui ne va pas, puis importez.'))}</p>
    <div class="impl"><table class="docs"><thead><tr><th></th><th>${esc(t('Nom'))}</th><th>${esc(t('Type'))}</th><th>${esc(t('Résidence'))}</th><th>${esc(t('Documents'))}</th></tr></thead><tbody>
    ${list.map((c, i) => { const old = ex.get(norm(c.nom)); return `<tr data-i="${i}"><td><input type="checkbox" name="ok"${old && !c.docs.length ? '' : ' checked'}></td><td><input name="nom" value="${esc(c.nom)}">${old ? `<div class="small mut">✓ ${esc(t('déjà dans vos clients'))}</div>` : ''}<div class="small mut">${esc([c.tel, c.email].filter(Boolean).join(' · '))}</div></td>
      <td><select name="type">${Object.entries(CLI_TYPES).map(([k, l]) => `<option value="${k}"${(c.type || (old && old.type) || 'proprietaire') === k ? ' selected' : ''}>${esc(t(l))}</option>`).join('')}</select></td>
      <td><select name="res">${resOptions('', c.res || (old && old.res) || '')}</select></td><td class="small">${c.docs.map((d) => tag(d) + ' ' + esc(d.no || '')).join('<br>') || '—'}</td></tr>`; }).join('')}</tbody></table></div>
    <div class="row end"><button class="btn g" data-a="x">${esc(t('Annuler'))}</button><button class="btn" data-a="go">${esc(t('Importer et relier'))}</button></div>`, { wide: true });
  s.onclick = (e) => {
    const a = e.target.closest('[data-a]'); if (!a) return;
    if (a.dataset.a === 'x') return closeSheet();
    if (a.dataset.a !== 'go') return;
    let nc = 0, nd = 0;
    $$('tbody tr', s).forEach((tr) => {
      if (!tr.querySelector('[name=ok]').checked) return;
      const c = list[+tr.dataset.i], nom = tr.querySelector('[name=nom]').value.trim(); if (!nom) return;
      let rec = ex.get(norm(nom));
      if (!rec) { rec = put('cli', { nom, type: tr.querySelector('[name=type]').value, res: tr.querySelector('[name=res]').value, tel: c.tel || '', email: c.email || '', notes: c.notes || '' }); ex.set(norm(nom), rec); nc++; }
      for (const d of c.docs) { const x = getAny(d.id); if (x && !x.cli) { x.cli = rec.id; if (!x.res && rec.res) x.res = rec.res; put(colOf(x), x); nd++; } }
    });
    closeSheet(); toast(t('{0} client(s) créé(s) · {1} document(s) relié(s)', nc, nd)); render();
  };
}
// noms de clients dans le texte d'un PDF (client, propriétaire, locataire, sinistré, copropriété, Madame / Monsieur…)
function namesIn(text) {
  const T = String(text || ''), out = [];
  const skip = new Set([...live('syn').map((x) => norm(x.nom)), norm((S.db.soc || {}).nom || ''), ...KNOWN_CIES.map(norm)].filter(Boolean));
  const add = (raw, kind) => {
    let n = String(raw).replace(/\s+/g, ' ').replace(/^(?:[:\-–—]\s*)/, '').replace(/[\s.,;:–—-]+$/, '').trim();
    n = n.split(/\s+[—–-]\s+|\s{2,}|,\s*(?=\d)|\s+(?:n[°º]|tél|tel|gsm|e-?mail|adresse|rue)\b/i)[0].trim();
    if (n.length < 3 || n.length > 60 || /^\d/.test(n) || skip.has(norm(n)) || [...skip].some((x) => x && norm(n).includes(x))) return;
    out.push({ nom: n, type: kind });
  };
  for (const m of T.matchAll(/(?:^|\n|\s)(client|propri[ée]taire|locataire|copropri[ée]taire|sinistr[ée]|assur[ée]|ma[îi]tre d.ouvrage|destinataire|occupant)\s*:\s*([^\n]{3,80})/gi)) add(m[2], typeOf(m[1]) || (/sinistr|assur/i.test(m[1]) ? '' : 'proprietaire'));
  for (const m of T.matchAll(/\b(Copropri[ée]t[ée]\s+(?:de\s+la\s+|du\s+|des\s+|de\s+l.)?[A-ZÉÈÀ][^\n,;:]{2,40})/g)) add(m[1], 'copro');
  for (const m of T.matchAll(/\b(Madame|Monsieur|Mme|M\.|Mr\.?|Mrs\.?|Herr|Frau|Sig\.(?:ra)?)\s+([A-ZÉÈÀ][\wÀ-ÿ'’-]+(?:\s+[A-ZÉÈÀ][\wÀ-ÿ'’-]+){0,3})/g)) add(m[1] + ' ' + m[2], '');
  const seen = new Set(), uniq = out.filter((x) => { const k = norm(x.nom); if (seen.has(k)) return false; seen.add(k); return true; });
  // « Madame Anna Prova » et « Madame Anna Prova Fuite » (mot de la ligne suivante) : on garde le plus court
  return uniq.filter((x) => !uniq.some((y) => y !== x && norm(x.nom).startsWith(norm(y.nom) + ' ')));
}
function scanClients() {
  const groups = new Map();
  for (const d of [...live('doc'), ...live('ass')]) {
    if (!d.txt) continue;
    for (const c of namesIn(d.txt)) {
      const k = norm(c.nom); if (!groups.has(k)) groups.set(k, { nom: c.nom, type: c.type, docs: [], resCount: {} });
      const g = groups.get(k); g.docs.push(d); if (!g.type && c.type) g.type = c.type; if (d.res) g.resCount[d.res] = (g.resCount[d.res] || 0) + 1;
    }
  }
  const ex = new Map(live('cli').map((c) => [norm(c.nom), c]));
  const list = [...groups.values()].map((g) => ({ nom: g.nom, type: g.type, res: Object.entries(g.resCount).sort((a, b) => b[1] - a[1])[0]?.[0] || '', docs: g.docs.filter((d) => !d.cli) }))
    .filter((g) => !ex.has(norm(g.nom)) || g.docs.length).sort((a, b) => b.docs.length - a.docs.length);
  if (!list.length) return toast(t('Aucun nouveau client trouvé dans les PDF.'), 4000);
  previewClients(list, t('Clients trouvés dans vos PDF'));
}

// ── Récapitulatifs ──
let R = ls.get('lgrRecap', null) || { type: 'fac', per: 'q' + (Math.floor(new Date().getMonth() / 3) + 1), y: new Date().getFullYear(), syn: '', res: '', st: '', from: '', to: '' };
function viewRecap(main) {
  const list = filterDocs({ ...R, q: '' }), tot = totals(list);
  main.innerHTML = `<div class="mhead"><img class="recapav" src="./icons/recap-320.webp" alt=""><h2>${esc(t('Récapitulatifs'))}</h2><span class="grow"></span><a class="btn g" href="#/stats"><img class="navimg" src="./icons/stats-96.webp" alt=""> ${esc(t('Statistiques'))}</a></div><p class="mut">${esc(t('Pour les secrétaires des syndics : choisissez le syndic et la période, puis envoyez le récapitulatif en Excel ou en PDF.'))}</p>
  ${filterBar(R, { prefix: 'r' })}
  <div class="recapbox"><div class="rhead">${recapHeadHtml(R)}</div>
  ${list.length ? `<table class="docs rec"><thead><tr><th>${esc(t('Type'))}</th><th>${esc(t('N°'))}</th><th>${esc(t('Date'))}</th><th>${esc(t('Résidence'))}</th><th>${esc(t('Objet'))}</th><th class="r">${esc(t('Montant'))}</th><th>${esc(t('État'))}</th></tr></thead><tbody>
  ${list.map((d) => `<tr data-a="go" data-id="${d.id}"><td>${tag(d)}</td><td><b>${esc(d.no)}</b></td><td>${dmy(d.date)}</td><td>${esc(resName(d.res))}</td><td class="small">${esc(d.objet)}</td><td class="r">${money(d.montant)}</td><td>${stTag(d)}</td></tr>`).join('')}</tbody>
  <tfoot>${recapTotals(R, tot).map(([l, v]) => `<tr><td colspan="5"><b>${esc(l)}</b></td><td class="r"><b>${money(v)}</b></td><td></td></tr>`).join('')}</tfoot></table>` : `<div class="empty">${esc(t('Aucun document pour ce choix.'))}</div>`}</div>
  <div class="bar"><span class="small">${esc((tot.n === 1 ? t('1 document') : t('{0} documents', tot.n)))}</span><span class="row wrap"><button class="btn g" data-a="rxls">⬇️ Excel</button><button class="btn g" data-a="rpdf">⬇️ PDF</button><button class="btn g" data-a="rprint">🖨️ ${esc(t('Imprimer'))}</button><button class="btn" data-a="rshare">📤 ${esc(t('Envoyer'))}</button></span></div>
  <div class="mut small hint">📤 ${esc(t('E-mail · WhatsApp · SMS (menu Partager) : le PDF et le fichier Excel sont joints.'))}</div>`;
}
function recapTitle(f) {
  const parts = [f.type ? t({ fac: 'Factures', dev: 'Devis', rap: 'Rapports' }[f.type]) : t('Documents')];
  if (f.syn) parts.push(synName(f.syn)); if (f.res) parts.push(resName(f.res)); if (f.cli) parts.push(cliName(f.cli));
  parts.push(perLabel(f)); if (f.st) parts.push(t((STATES.fac[f.st] || STATES.dev[f.st] || STATES.ass[f.st] || '')));
  return parts.join(' · ');
}
function recapHeadHtml(f) {
  const s = S.db.soc || {};
  return `<div class="rsoc">${s.logo ? `<img src="${esc(s.logo)}" alt="">` : ''}<div><b>${esc(s.nom || '')}</b><div class="small">${esc([s.adresse, s.email, s.tel].filter(Boolean).join(' · '))}</div>${s.tva ? `<div class="small">${esc(s.tva)}</div>` : ''}</div></div><div class="rtitle"><div class="small mut">${esc(t('Récapitulatif'))} · ${dmy(today())}</div><b>${esc(recapTitle(f))}</b></div>`;
}
function recapTotals(f, tot) {
  const out = [];
  if (!f.type || f.type === 'fac') { out.push([t('Total des factures'), tot.fac]); if (!f.st) { out.push([t('dont payées'), tot.payee]); out.push([t('dont à payer'), tot.apayer]); } }
  if (!f.type || f.type === 'dev') { out.push([t('Total des devis'), tot.dev]); if (!f.st) out.push([t('dont acceptés'), tot.devAcc]); }
  return out;
}
const fname = (f, ext) => ('LGR-' + recapTitle(f)).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w.-]+/g, '_').replace(/_+/g, '_').slice(0, 90) + '.' + ext;
function recapXlsx(f) {
  const list = filterDocs({ ...f, q: '' });
  const head = [t('Type'), t('N°'), t('Date'), t('Syndic'), t('Résidence'), t('Adresse'), t('Objet'), t('Montant (€)'), t('État'), t('Payée le'), t('Dossier'), t('Fichier')];
  const order = { dev: 0, rap: 1, fac: 2 };
  const rows = list.map((d) => [t(TYPE_LONG[d.type]), d.no, dmy(d.date), synName(d.syn), resName(d.res), resAddr(get('res', d.res)), d.objet || '', d.montant ?? '', t(stLabel(d)), d.payeLe ? dmy(d.payeLe) : '', d.dos ? live('doc').filter((x) => x.dos === d.dos).sort((a, b) => order[a.type] - order[b.type]).map((x) => TYPES[x.type] + ' ' + x.no).join(' → ') : '', fileName(d)]);
  rows.push([]); recapTotals(f, totals(list)).forEach(([l, v]) => rows.push(['', '', '', '', '', '', l, v]));
  return xlsxBlob(head, rows, t('Récapitulatif'));
}
async function logoJpeg() {
  const s = S.db.soc || {}; if (!s.logo) return null;
  const img = new Image(); img.src = s.logo; await img.decode().catch(() => {});
  if (!img.naturalWidth) return null;
  const k = Math.min(1, 400 / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
  const b = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.9));
  return { bytes: new Uint8Array(await b.arrayBuffer()), w: c.width, h: c.height };
}
const clean = (s) => String(s ?? '').replace(/[\u{1F000}-\u{1FFFF}☀-➿️]/gu, '').trim();
// tableau A4 : en-tête de la société (logo), titre, colonnes [libellé, largeur, à droite ?], lignes, totaux, « Page x / N »
async function tablePdf(title, cols, rows, tots) {
  const s = S.db.soc || {}, P = makePdf(), M = 40, W = P.W, logo = await logoJpeg(), ink = [0.106, 0.18, 0.294];
  let x = M; const C2 = cols.map(([l, w, right]) => { const c = { l, w, right, x }; x += w; return c; });
  const fit = (str, w, size = 8.5) => { let v = clean(str); while (v && textWidth(v, size) > w - 4) v = v.slice(0, -1); return v.length < clean(str).length ? v.slice(0, -1) + '…' : v; };
  const num = (v) => clean(v).replace(/[\u00a0\u202f]/g, ' ');
  let y;
  const header = (first) => {
    y = M;
    if (first) {
      let x0 = M;
      if (logo) { const h = 46, w = Math.min(120, logo.w * h / logo.h); P.image(M, y, w, h, logo.bytes, logo.w, logo.h); x0 = M + w + 12; }
      P.text(x0, y + 12, clean(s.nom || ''), { size: 12, bold: true, color: ink });
      P.text(x0, y + 26, clean(s.adresse || ''), { size: 8.5 });
      P.text(x0, y + 37, clean([s.email, s.tel, s.tva].filter(Boolean).join(' · ')), { size: 8.5 });
      P.text(W - M, y + 12, clean(t('Récapitulatif')), { size: 9, align: 'right', color: [0.4, 0.4, 0.4] });
      P.text(W - M, y + 26, dmy(today()), { size: 9, align: 'right', color: [0.4, 0.4, 0.4] });
      y += 62; P.line(M, y, W - M, y, { w: 1.4, color: ink }); y += 20;
      y += P.wrap(M, y, clean(title), W - 2 * M, { size: 13, bold: true, color: ink }) + 8;
    }
    P.rect(M, y - 11, W - 2 * M, 16, { fill: [0.95, 0.94, 0.92] });
    C2.forEach((c) => P.text(c.right ? c.x + c.w - 4 : c.x + 2, y, clean(c.l), { size: 8, bold: true, align: c.right ? 'right' : 'left' }));
    y += 16;
  };
  header(true);
  for (const row of rows) {
    if (y > P.H - 70) { P.page(); header(false); }
    C2.forEach((c, i) => { if (c.right) P.text(c.x + c.w - 4, y, num(row[i]), { size: 8.5, align: 'right' }); else P.text(c.x + 2, y, fit(row[i], c.w), { size: 8.5, bold: i === 1 }); });
    y += 5; P.line(M, y, W - M, y, { w: 0.3 }); y += 11;
  }
  y += 6;
  const money0 = C2.find((c) => c.right) || C2[C2.length - 1];
  for (const [l, v] of tots) { if (y > P.H - 50) { P.page(); y = M; } P.text(money0.x - 10, y, clean(l), { size: 9, bold: true, align: 'right' }); P.text(money0.x + money0.w - 4, y, num(money(v)), { size: 9, bold: true, align: 'right' }); y += 14; }
  const n = P.count();
  for (let i = 0; i < n; i++) { P.onPage(i); P.text(M, P.H - 24, clean(`LGR · ${s.nom || 'Lux Gestion Résidences'}`), { size: 7.5, color: [0.5, 0.5, 0.5] }); P.text(W - M, P.H - 24, `${t('Page')} ${i + 1} / ${n}`, { size: 7.5, align: 'right', color: [0.5, 0.5, 0.5] }); }
  return new Blob([P.bytes()], { type: 'application/pdf' });
}
async function recapPdf(f) {
  const list = filterDocs({ ...f, q: '' });
  return tablePdf(recapTitle(f), [[t('Type'), 50], [t('N°'), 80], [t('Date'), 58], [t('Résidence'), 110], [t('Objet'), 92], [t('Montant'), 66, true], [t('État'), 58]],
    list.map((d) => [t(TYPES[d.type]), d.no, dmy(d.date), resName(d.res), d.objet, money(d.montant), t(stLabel(d))]), recapTotals(f, totals(list)));
}
function recapPrintHtml(f) {
  const list = filterDocs({ ...f, q: '' }), tot = totals(list);
  return `<div class="rhead">${recapHeadHtml(f)}</div><table class="docs"><thead><tr><th>${esc(t('Type'))}</th><th>${esc(t('N°'))}</th><th>${esc(t('Date'))}</th><th>${esc(t('Résidence'))}</th><th>${esc(t('Objet'))}</th><th class="r">${esc(t('Montant'))}</th><th>${esc(t('État'))}</th></tr></thead><tbody>
  ${list.map((d) => `<tr><td>${esc(t(TYPES[d.type]))}</td><td><b>${esc(d.no)}</b></td><td>${dmy(d.date)}</td><td>${esc(resName(d.res))}</td><td>${esc(d.objet)}</td><td class="r">${money(d.montant)}</td><td>${esc(t(stLabel(d)))}</td></tr>`).join('')}</tbody>
  <tfoot>${recapTotals(f, tot).map(([l, v]) => `<tr><td colspan="5"><b>${esc(l)}</b></td><td class="r"><b>${money(v)}</b></td><td></td></tr>`).join('')}</tfoot></table>`;
}

// ── Imprimer, télécharger, partager ──
function printHtml(html) {
  let p = $('#print'); if (!p) { p = document.createElement('div'); p.id = 'print'; document.body.appendChild(p); }
  p.innerHTML = html;
  const imgs = $$('img', p);
  Promise.all(imgs.map((i) => i.complete ? 0 : new Promise((ok) => { i.onload = i.onerror = ok; }))).then(() => setTimeout(() => { window.print(); }, 150));
}
function download(blob, name) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
async function share(files, text) {
  const fl = files.map(([b, n]) => new File([b], n, { type: b.type }));
  if (navigator.canShare && navigator.canShare({ files: fl })) {
    try { await navigator.share({ files: fl, title: text, text }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  fl.forEach((f) => download(f, f.name));
  toast(t('Fichier(s) téléchargé(s) : joignez-les à votre e-mail ou message.'), 4500);
}
async function docBlob(d) { const bytes = await C.readFile(d.file.id); return new Blob([bytes], { type: d.file.mime || 'application/octet-stream' }); }
async function printDoc(d) {
  if (!d.file) return toast(t('Pas de fichier joint'));
  toast(t('Préparation…'));
  const v = await fileView(d);
  if (v.kind === 'file') return download(v.blob, d.file.name);
  const pages = [];
  for (let i = 1; i <= v.pages; i++) pages.push(await pageUrl(v, i));
  printHtml(pages.map((u) => `<img class="ppage" src="${u}">`).join(''));
}

// ── Ma société, thème (crayon ✏️) ──
function socForm() {
  const s = { ...(S.db.soc || {}) };
  const sh = sheet(`<h3>✏️ ${esc(t('Ma société'))}</h3><p class="mut small">${esc(t('Le logo et ces données apparaissent dans l’app et en tête des récapitulatifs imprimés et envoyés.'))}</p>
    <form data-f="soc"><div class="logopick"><label class="logobox">${s.logo ? `<img src="${esc(s.logo)}" alt="">` : `＋<br>${esc(t('Logo'))}<br><small>PNG · JPG</small>`}<input type="file" accept="image/*" hidden name="logo"></label>${s.logo ? `<button type="button" class="lnk" data-a="nologo">${esc(t('Retirer le logo'))}</button>` : ''}</div>
    <label>${esc(t('Nom de la société'))}<input name="nom" value="${esc(s.nom)}"></label><label>${esc(t('Adresse'))}<input name="adresse" value="${esc(s.adresse)}"></label>
    <div class="grid2"><label>${esc(t('E-mail'))}<input name="email" type="email" value="${esc(s.email)}"></label><label>${esc(t('Téléphone'))}<input name="tel" value="${esc(s.tel)}"></label></div>
    <label>${esc(t('N° TVA / RCS (facultatif)'))}<input name="tva" value="${esc(s.tva)}"></label>
    <div class="lab">${esc(t('Thème (un clic)'))}</div><div class="themes">${Object.entries(THEMES).map(([k, l]) => `<button type="button" class="themeb th-${k}${document.documentElement.dataset.theme === k ? ' on' : ''}" data-a="theme" data-v="${k}"><i></i>${esc(l)}${k === 'verre' ? `<small>${esc(t('par défaut'))}</small>` : ''}</button>`).join('')}</div>
    <div class="row end"><button type="button" class="btn g" data-a="x">${esc(t('Annuler'))}</button><button class="btn">${esc(t('Enregistrer'))}</button></div></form>`, { wide: true });
  const f = $('form', sh);
  f.logo.onchange = async () => {
    const file = f.logo.files[0]; if (!file) return;
    const img = new Image(); img.src = URL.createObjectURL(file); await img.decode().catch(() => {});
    const k = Math.min(1, 360 / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(img.src);
    s.logo = c.toDataURL('image/png'); $('.logobox', sh).innerHTML = `<img src="${s.logo}" alt="">`;
  };
  sh.onclick = (e) => {
    const a = e.target.closest('[data-a]'); if (!a) return;
    if (a.dataset.a === 'x') closeSheet();
    if (a.dataset.a === 'nologo') { s.logo = ''; $('.logobox', sh).innerHTML = `＋<br>${esc(t('Logo'))}`; a.remove(); }
    if (a.dataset.a === 'theme') { setTheme(a.dataset.v); $$('.themeb', sh).forEach((b) => b.classList.toggle('on', b === a)); }
  };
  f.onsubmit = (e) => { e.preventDefault(); Object.assign(s, { nom: f.nom.value.trim(), adresse: f.adresse.value.trim(), email: f.email.value.trim(), tel: f.tel.value.trim(), tva: f.tva.value.trim() }); put('soc', s); closeSheet(); toast(t('Enregistré')); render(); };
}

// ── Réglages ──
function viewReglages(main) {
  const m = S.meta || {};
  const srv = { ok: 'Serveur prêt', none: 'Serveur prêt, synchronisation pas encore activée', old: 'Le Worker n’est pas encore à jour (le titulaire doit le republier)', off: 'Hors ligne' }[S.server] || '…';
  main.innerHTML = `<div class="mhead"><h2>⚙️ ${esc(t('Réglages'))}</h2></div><div class="setgrid">
  <div class="card"><h4>✏️ ${esc(t('Ma société'))}</h4><p class="mut small">${esc(t('Logo, nom, adresse, contact, thème.'))}</p><button class="btn g" data-a="soc">✏️ ${esc(t('Personnaliser'))}</button></div>
  <div class="card"><h4>🌐 ${esc(t('Langue'))}</h4>${langPills()}</div>
  <div class="card"><h4>☁️ ${esc(t('Synchronisation'))}</h4><p class="small">${esc(t(m.onServer ? 'Activée : vos appareils partagent le même coffre chiffré.' : 'Pas encore activée : tout reste sur cet appareil.'))}</p><p class="mut small">${esc(t(srv))}</p>
    ${m.onServer ? `<button class="btn g" data-a="syncnow">🔄 ${esc(t('Synchroniser maintenant'))}</button>${S.err === 'auth' ? `<button class="btn" data-a="relogin">🔑 ${esc(t('Se reconnecter'))}</button>` : ''}` : `<button class="btn" data-a="enablesync">☁️ ${esc(t('Activer la synchronisation'))}</button>`}
    <p class="mut small" id="pend"></p></div>
  <div class="card"><h4>🔐 ${esc(t('Sécurité'))}</h4><div class="col"><button class="btn g" data-a="lock">🔒 ${esc(t('Verrouiller maintenant'))}</button><button class="btn g" data-a="chpass">🔑 ${esc(t('Changer la clé d’accès'))}</button><button class="btn g" data-a="newrec">🧩 ${esc(t('Nouvelle clé de secours'))}</button></div></div>
  <div class="card"><h4>📦 ${esc(t('Sauvegarde chiffrée'))}</h4><p class="mut small">${esc(t('Un fichier .lgr illisible sans votre clé. À garder sur une clé USB ou un disque.'))}</p><div class="col"><button class="btn g" data-a="bk1">📦 ${esc(t('Fiches seulement (léger)'))}</button><button class="btn g" data-a="bk2">📦 ${esc(t('Tout, avec les fichiers'))}</button><a class="btn g" href="../guides/lgr/manuel-lgr-fr.pdf" target="_blank" rel="noopener">📄 ${esc(t('Mode d’emploi (PDF)'))}</a><a class="btn g" href="#/import">📥 ${esc(t('Importer des documents ou des clients'))}</a><label class="btn g">📥 ${esc(t('Importer une sauvegarde'))}<input type="file" accept=".lgr" hidden id="imp"></label></div></div>
  <div class="card"><h4>🗑️ ${esc(t('Corbeille'))}</h4><p class="mut small">${esc(t('{0} élément(s) supprimé(s), à restaurer si besoin.', ['doc', 'ass', 'syn', 'res', 'cli'].reduce((n, c) => n + Object.values(S.db[c]).filter((r) => r.del).length, 0)))}</p><a class="btn g" href="#/corbeille">🗑️ ${esc(t('Ouvrir la corbeille'))}</a></div>
  <div class="card"><h4>📲 ${esc(t('Installer l’app'))}</h4><p class="small">${esc(t('iMac (Safari) : menu Fichier → « Ajouter au Dock ». iPhone / iPad : bouton Partager → « Sur l’écran d’accueil ».'))}</p></div>
  <div class="card"><h4>ℹ️ ${esc(t('À propos'))}</h4><p class="small">LGR · Lux Gestion Résidences — ${esc(t('Résidences & Syndics'))} · v${VERSION}</p><p class="mut small">${esc(t('Données chiffrées sur l’appareil (AES-256) avant tout envoi : le serveur ne peut pas les lire.'))}</p></div></div>`;
  C.pendingCount().then((n) => { const el = $('#pend'); if (el && n) el.textContent = t('{0} fichier(s) en attente d’envoi', n); });
  $('#imp').onchange = async (e) => { const fl = e.target.files[0]; if (!fl) return; try { const r = await C.importBackup(await fl.text()); toast(t('Importé : {0} documents, {1} fichiers', r.docs, r.files)); render(); } catch (x) { toast(t(x.message === 'otherkey' ? 'Cette sauvegarde vient d’un autre coffre.' : 'Fichier non reconnu.')); } };
}
function viewTrash(main) {
  const rows = [];
  for (const [c, l] of [['doc', '📄'], ['ass', '🛡️'], ['syn', '🏢'], ['res', '🏠'], ['cli', '👤']]) Object.values(S.db[c]).filter((r) => r.del).forEach((r) => rows.push({ c, l, r }));
  rows.sort((a, b) => b.r.del - a.r.del);
  main.innerHTML = `<div class="mhead"><a class="btn g" href="#/reglages">‹ ${esc(t('Réglages'))}</a><h2>🗑️ ${esc(t('Corbeille'))}</h2></div><p class="mut">${esc(t('Rien n’est effacé pour de bon : restaurez ce que vous voulez.'))}</p>
  ${rows.length ? `<div class="cards">${rows.map(({ c, l, r }) => `<div class="card row between"><span>${l} <b>${esc(c === 'doc' || c === 'ass' ? docTitle(r) : r.nom)}</b> <span class="mut small">· ${esc(t('supprimé le {0}', new Date(r.del).toLocaleDateString(LOC[LANG])))}</span></span><button class="btn g sm" data-a="restore" data-c="${c}" data-id="${r.id}">↩️ ${esc(t('Restaurer'))}</button></div>`).join('')}</div>` : `<div class="empty">${esc(t('La corbeille est vide.'))}</div>`}`;
}
function passForm(title, fields, onOk) {
  const s = sheet(`<h3>${esc(t(title))}</h3><form>${fields.map(([n, l, ty]) => `<label>${esc(t(l))}<input name="${n}" type="${ty || 'password'}" required></label>`).join('')}<div class="err"></div><div class="row end"><button type="button" class="btn g" data-a="x">${esc(t('Annuler'))}</button><button class="btn">OK</button></div></form>`);
  s.onclick = (e) => { if (e.target.closest('[data-a=x]')) closeSheet(); };
  $('form', s).onsubmit = async (e) => { e.preventDefault(); const b = e.target.querySelector('button:not([type=button])'); b.disabled = true; try { await onOk(e.target, s); } catch (x) { $('.err', s).textContent = t({ badpass: 'Clé incorrecte.', badcode: 'Code de configuration incorrect.', exists: 'Un coffre LGR existe déjà sur le serveur : ouvrez-le depuis l’écran d’accueil (« J’ai déjà un coffre »).', nocode: 'Le code de configuration n’est pas encore dans le Worker (secret LGR_SETUP_CODE).', server: 'Le serveur ne répond pas correctement. Réessayez.', offline: 'Pas de connexion.' }[x.message] || x.message); b.disabled = false; } };
}
function showCode(code) {
  const s = sheet(`<h3>🧩 ${esc(t('Votre nouvelle clé de secours'))}</h3><p class="mut small">${esc(t('L’ancienne ne marche plus. Notez-la ou imprimez-la et gardez-la en lieu sûr.'))}</p><div class="rcode">${esc(code)}</div><div class="row end"><button class="btn g" data-a="p">🖨️ ${esc(t('Imprimer'))}</button><button class="btn" data-a="x">OK</button></div>`);
  s.onclick = (e) => { const a = e.target.closest('[data-a]'); if (!a) return; if (a.dataset.a === 'x') closeSheet(); if (a.dataset.a === 'p') printHtml(`<h2>LGR · Lux Gestion Résidences</h2><p>${esc(t('Clé de secours du coffre'))}</p><p style="font:700 22pt monospace">${esc(code)}</p><p>${dmy(today())}</p>`); };
}

// ── Clics et saisies ──
async function onClick(e) {
  if (document.body.classList.contains('locked')) return;
  const a = e.target.closest('[data-a],[data-lang]'); if (!a) return;
  if (a.dataset.lang) { LANG = a.dataset.lang; ls.set('lgrLang', LANG); document.documentElement.lang = LANG; hayCache.clear(); return render(); }
  const k = a.dataset.a, id = a.dataset.id;
  const saveF = () => ls.set('lgrFilters', { ...F, q: '' }), saveR = () => ls.set('lgrRecap', R);
  switch (k) {
    case 'open': SEL = id; if (innerWidth >= 1100 && (route()[0] === 'docs' || route()[0] === 'ass')) { $$('tr.sel').forEach((r) => r.classList.remove('sel')); a.classList.add('sel'); preview($('#prev'), id); } else location.hash = '#/doc/' + id; break;
    case 'go': if (innerWidth >= 1100 && route()[0] === (colOf(getAny(id)) === 'ass' ? 'ass' : 'docs')) { SEL = id; render(); } else location.hash = '#/doc/' + id; break;
    case 'back': history.length > 1 ? history.back() : (location.hash = '#/docs'); break;
    case 'add': addDocs(); break;
    case 'adddoc': F.res = a.dataset.res; F.syn = (get('res', F.res) || {}).syn || ''; saveF(); addDocs(); break;
    case 'more': LIMIT += 300; render(); break;
    case 'sort': SORT = { k: a.dataset.k, d: SORT.k === a.dataset.k ? -SORT.d : (a.dataset.k === 'date' || a.dataset.k === 'montant' ? -1 : 1) }; ls.set('lgrSort', SORT); render(); break;
    case 'ftype': F.type = a.dataset.v; if (F.st && !(STATES[F.type] || {})[F.st]) F.st = ''; saveF(); render(); break;
    case 'fclear': F = { ...F, type: '', per: 'all', syn: '', res: '', cli: '', st: '' }; saveF(); render(); break;
    case 'rtype': R.type = a.dataset.v; if (R.st && !(STATES[R.type] || {})[R.st]) R.st = ''; saveR(); render(); break;
    case 'rclear': R = { ...R, type: '', per: 'all', syn: '', res: '', cli: '', st: '' }; saveR(); render(); break;
    case 'fsyn': e.preventDefault(); F = { ...F, syn: id, res: '' }; saveF(); location.hash = '#/docs'; render(); break;
    case 'fres': e.preventDefault(); F = { ...F, res: id, syn: (get('res', id) || {}).syn || '' }; saveF(); location.hash = '#/docs'; render(); break;
    case 'recsyn': R = { ...R, syn: id, res: '' }; saveR(); location.hash = '#/recap'; break;
    case 'xls': download(recapXlsx({ ...F }), fname(F, 'xlsx')); break;
    case 'pdf': download(await recapPdf({ ...F }), fname(F, 'pdf')); break;
    case 'rxls': download(recapXlsx(R), fname(R, 'xlsx')); break;
    case 'rpdf': download(await recapPdf(R), fname(R, 'pdf')); break;
    case 'rprint': printHtml(recapPrintHtml(R)); break;
    case 'rshare': share([[await recapPdf(R), fname(R, 'pdf')], [recapXlsx(R), fname(R, 'xlsx')]], recapTitle(R)); break;
    case 'newsyn': synForm({}); break;
    case 'editsyn': synForm(get('syn', id)); break;
    case 'newres': resForm({ syn: a.dataset.syn || F.syn || '' }); break;
    case 'editres': resForm(get('res', id)); break;
    case 'soc': socForm(); break;
    case 'addass': addDocs(null, 'ass'); break;
    case 'scancli': scanClients(); break;
    case 'relok': relate(id, a.dataset.o); toast(t('Relié')); render(); break;
    case 'tz': setTile(TS + (+a.dataset.v) * (TS < 400 ? 40 : 100)); break;
    case 'view': VIEW = a.dataset.v; ls.set('lgrView', VIEW); render(); break;
    case 'big': SEL = id; $$('.tile.sel').forEach((x) => x.classList.remove('sel')); a.classList.add('sel'); openBig(id); break;
    case 'cliRecap': R = { ...R, type: '', per: 'all', syn: '', res: '', st: '', cli: id }; ls.set('lgrRecap', R); location.hash = '#/recap'; break;
    case 'dosno': { const dos = a.dataset.dos, cur = get('dos', dos) || { id: dos, no: '' }; passForm('Numéro du dossier', [['no', 'N° du dossier (le vôtre ou celui de la gérance)', 'text']], async (f) => { const no = f.no.value.trim(); if (!no) throw new Error(t('Numéro vide')); put('dos', { ...cur, id: dos, no }); closeSheet(); render(); }); const inp = $('.sheet [name=no]'); if (inp) inp.value = cur.no || nextDosNo(); break; }
    case 'newcli': cliForm({ res: a.dataset.res || '' }); break;
    case 'editcli': cliForm(get('cli', id)); break;
    case 'mergecli': mergeCli(id); break;
    case 'togsyn': ls.set('lgrSynShut', !ls.get('lgrSynShut', false)); side(); break;
    case 'dosnew': newDossier(a.dataset.res || ''); break;
    case 'dosopen': location.hash = '#/dossier/' + id; break;
    case 'dospdf': dosPdfForm(id); break;
    case 'doslink': dosLinkForm(id); break;
    case 'dossent': case 'dosunsent': { const R = get('dos', id); if (R) { R.sentAt = k === 'dossent' ? today() : ''; put('dos', R); } break; }
    case 'dqcli': { const fm = $('form[data-f=dos]'); cliForm({ res: fm.res.value }, (x) => { fm.cli.innerHTML = cliOptions(fm.res.value, x.id); }); break; }
    case 'phedit': phEditForm(id, a.dataset.f); break;
    case 'phdel': if (await ask('Retirer cette photo du dossier ? (vous pourrez la remettre)', { ok: 'Retirer', danger: true })) { const R = get('dos', id), q = (R.photos || []).find((x) => x.fid === a.dataset.f); if (q) { q.del = Date.now(); put('dos', R); } } break;
    case 'phrestore': { const R = get('dos', id); (R.photos || []).forEach((x) => { delete x.del; }); put('dos', R); break; }
    case 'acli': e.preventDefault(); AF = { ...AF, cli: id }; saveA(); location.hash = '#/ass'; render(); break;
    case 'aclear': AF = { ...AF, per: 'all', y: new Date().getFullYear(), syn: '', res: '', cli: '', cie: '', st: '' }; saveA(); render(); break;
    case 'axls': download(assXlsx(AF), assFname(AF, 'xlsx')); break;
    case 'apdf': download(await assPdf(AF), assFname(AF, 'pdf')); break;
    case 'aprint': printHtml(assPrintHtml(AF)); break;
    case 'ashare': share([[await assPdf(AF), assFname(AF, 'pdf')], [assXlsx(AF), assFname(AF, 'xlsx')]], assTitle(AF)); break;
    case 'edit': { const d = getAny(id); if (d.type === 'ass') assForm({ ...d }); else docForm({ ...d }); break; }
    case 'link': linkForm(getAny(id)); break;
    case 'setst': { const d = getAny(id); d.st = a.dataset.v; if (d.type === 'fac' || d.type === 'ass') d.payeLe = d.st === 'payee' ? (d.payeLe || today()) : ''; put(colOf(d), d); break; }
    case 'delent': { const r = get(a.dataset.c, id); if (r && await ask(entDelMsg(a.dataset.c, r), { ok: 'Mettre à la corbeille', danger: true })) { trash(a.dataset.c, id); toast(t('Dans la corbeille')); render(); } } break;
    case 'del': if (await ask(docDelMsg(getAny(id)), { ok: 'Mettre à la corbeille', danger: true })) { trash(colOf(getAny(id)), id); SEL = ''; if (route()[0] === 'doc') location.hash = '#/docs'; toast(t('Dans la corbeille')); } break;
    case 'restore': restore(a.dataset.c, id); toast(t('Restauré')); break;
    case 'dprint': printDoc(getAny(id)).catch(() => toast(t('Fichier indisponible pour l’instant (hors ligne ?).'))); break;
    case 'ddl': { const d = getAny(id); try { download(await docBlob(d), fileName(d)); } catch { toast(t('Fichier indisponible pour l’instant (hors ligne ?).')); } break; }
    case 'dshare': { const d = getAny(id); if (!d.file) return toast(t('Pas de fichier joint')); try { share([[await docBlob(d), fileName(d)]], `${t(TYPE_LONG[d.type])} ${d.no} · ${resName(d.res)} · ${money(d.montant)}`); } catch { toast(t('Fichier indisponible pour l’instant (hors ligne ?).')); } break; }
    case 'syncnow': toast(t('Synchronisation…')); await C.sync(); toast(S.err ? t('Synchronisation en attente') : t('Synchronisé')); render(); break;
    case 'relogin': await C.forgetMeta(); lockScreen('have'); break;
    case 'lock': await C.lock(); location.hash = ''; lockScreen('unlock'); break;
    case 'enablesync': passForm('Activer la synchronisation', [['code', 'Code de configuration (donné par le titulaire du Worker)', 'text']], async (f) => { await C.enableSync(f.code.value.trim()); closeSheet(); toast(t('Synchronisation activée')); render(); }); break;
    case 'chpass': passForm('Changer la clé d’accès', [['old', 'Clé d’accès actuelle'], ['p1', 'Nouvelle clé (au moins 10 caractères)'], ['p2', 'Répétez la nouvelle clé']], async (f) => { if (f.p1.value.length < 10) throw new Error(t('Au moins 10 caractères.')); if (f.p1.value !== f.p2.value) throw new Error(t('Les deux clés ne sont pas identiques.')); await C.changePass(f.old.value, f.p1.value); closeSheet(); toast(t('Clé d’accès changée')); }); break;
    case 'newrec': passForm('Nouvelle clé de secours', [['p', 'Clé d’accès']], async (f) => { const code = await C.newRecovery(f.p.value); closeSheet(); showCode(code); }); break;
    case 'bk1': case 'bk2': toast(t('Préparation…')); download(await C.backupBlob(k === 'bk2'), `LGR-sauvegarde-${today()}${k === 'bk2' ? '-complete' : ''}.lgr`); break;
  }
}
function setTile(v) {
  TS = Math.max(140, Math.min(1200, v)); ls.set('lgrTile', TS);
  const g = $('.tiles'); if (g) g.style.setProperty('--tile', TS + 'px');
  const i = $('#tsize'); if (i && +i.value !== TS) i.value = TS; const z = $('#tzv'); if (z) z.textContent = Math.round(TS / 2.6) + ' %';
}
function onInput(e) {
  const el = e.target;
  if (el.id === 'q') { F.q = el.value; LIMIT = 200; clearTimeout(onInput.t); onInput.t = setTimeout(() => { const pos = el.selectionStart; render(); const q = $('#q'); if (q) { q.focus(); try { q.setSelectionRange(pos, pos); } catch { /* */ } } }, 180); return; }
  if (el.id === 'tsize') { setTile(+el.value); return; }
  if (el.id === 'aq') { AF.q = el.value; clearTimeout(onInput.t); onInput.t = setTimeout(() => { const pos = el.selectionStart; render(); const q = $('#aq'); if (q) { q.focus(); try { q.setSelectionRange(pos, pos); } catch { /* */ } } }, 180); return; }
  if (el.id === 'rq') { F.rq = el.value; clearTimeout(onInput.t); onInput.t = setTimeout(() => { render(); const q = $('#rq'); if (q) { q.focus(); q.setSelectionRange(q.value.length, q.value.length); } }, 180); return; }
  if (e.type !== 'change' || !el.dataset.f) return;
  if (el.dataset.f === 'a') { AF[el.name] = el.name === 'y' ? +el.value : el.value; if (el.name === 'syn' && AF.res && (get('res', AF.res) || {}).syn !== AF.syn) AF.res = ''; if (el.name === 'res' && AF.res) AF.syn = (get('res', AF.res) || {}).syn || AF.syn; saveA(); render(); return; }
  const o = el.dataset.f === 'r' ? R : F;
  o[el.name] = el.name === 'y' ? +el.value : el.value;
  if (el.name === 'syn' && o.res && (get('res', o.res) || {}).syn !== o.syn) o.res = '';
  if (el.name === 'res' && o.res) o.syn = (get('res', o.res) || {}).syn || o.syn;
  ls.set(el.dataset.f === 'r' ? 'lgrRecap' : 'lgrFilters', el.dataset.f === 'r' ? R : { ...F, q: '' });
  render();
}
addEventListener('resize', () => { clearTimeout(onInput.r); onInput.r = setTimeout(() => { if (!document.body.classList.contains('locked') && !document.querySelector('.sheetbg') && (route()[0] === 'docs' || route()[0] === 'ass')) render(); }, 250); });

if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
boot();
