// LGR · Lux Gestion Résidences — essai complet : WORKER_MJS=<copie de hit-counter.js en .mjs> node lgr-test.mjs
// Prova completa di LGR : iMac (crea il coffre, syndic, residenze, documenti, ricerca, dossier, riepiloghi, sync) + iPhone (stesso coffre dal server)
import { chromium } from 'playwright';
import { readFile } from 'node:fs/promises';
import { writeFileSync } from 'node:fs';
const { env, store, routeCtx } = await import('./harness.mjs');
const { makePdf } = await import('../../ares/pdfmini.js');
env.LGR_SETUP_CODE = 'code-lgr-prova';
const R = new URL('../..', import.meta.url).pathname.replace(/\/$/, ''), D = (await import('node:fs')).mkdtempSync((await import('node:os')).tmpdir() + '/lgr-') + '/', U = 'http://localhost:8765/LGR-residences/';
const MIME = { html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', json: 'application/json', webmanifest: 'application/manifest+json', png: 'image/png', woff2: 'font/woff2' };
// fichiers d'essai (inventés)
{ const { writeFileSync, mkdirSync, copyFileSync } = await import('node:fs'); mkdirSync(D + 'shots', { recursive: true });
  const mk = (lines, name) => { const p = makePdf(); let y = 60; for (const l of lines) { p.text(50, y, l, { size: l.startsWith('#') ? 16 : 11, bold: l.startsWith('#') }); y += 22; } writeFileSync(D + name, p.bytes()); };
  mk(['# FACTURE', 'Facture n° F-2026-118', 'Date : 14/11/2026', 'Client : Gérance Alpha', 'Chantier : Résidence Les Tilleuls, 12 rue des Prés, Luxembourg', 'Remplacement du cylindre de la porte d’entrée', 'Total à payer : 1 240,00 €'], 'facture-F-2026-118.pdf');
  mk(['# DEVIS', 'Devis n° D-2026-090', 'Date : 28/10/2026', 'Résidence Les Tilleuls', 'Remplacement du cylindre', 'Montant total : 1 240,00 €'], 'devis-D-2026-090.pdf');
  mk(['# RAPPORT D’INTERVENTION', 'Rapport n° R-2026-077', 'Date : 10/11/2026', 'Résidence Les Tilleuls', 'Travaux terminés, cylindre remplacé.'], 'rapport-R-2026-077.pdf');
  mk(['# FACTURE', 'Facture n° F-2026-117', 'Date : 08/11/2026', 'Le Belvédère', 'Débouchage colonne', 'Total : 685,50 €'], 'facture-F-2026-117.pdf');
  mk(['# FOYER ASSURANCES', 'Prise en charge', 'Sinistre n° S-2026-4455', 'Police n° P-778899', 'Luxembourg, le 18/11/2026', 'Date du sinistre : 02/11/2026', 'Résidence Les Tilleuls — client : Copropriété Tilleuls', 'Dégât des eaux', 'Montant pris en charge : 1 100,00 €', 'Franchise : 140,00 €'], 'foyer-S-2026-4455.pdf');
  mk(['# RAPPORT D’INTERVENTION', 'Rapport n° R-2026-080', 'Date : 21/11/2026', 'Le Belvédère', 'Locataire : Madame Anna Prova', 'Fuite réparée sous l’évier.'], 'rapport-R-2026-080.pdf');
  writeFileSync(D + 'clients.csv', 'Nom;Type;Résidence;Téléphone;E-mail\nMadame Claire Exemple;Locataire;Le Belvédère;+352 000 000;claire@exemple.example\nCopropriété Tilleuls;Copropriété;Les Tilleuls;;\n');
  { const { xlsxBlob } = await import('../../ares/xlsx.js'); writeFileSync(D + 'clients.xlsx', Buffer.from(await xlsxBlob(['Nom', 'Résidence', 'GSM'], [['Monsieur Paul Essai', 'Résidence Les Tilleuls', '+352 111']], 'Clients').arrayBuffer())); }
  writeFileSync(D + 'devis-excel.xlsx', Buffer.from('PK essai')); copyFileSync(R + '/LGR-residences/icons/lgr-192.png', D + 'logo.png'); console.log('captures :', D + 'shots'); }
const PASS = 'Une phrase assez longue 2026';
let fails = 0; const ok = (c, m) => { console.log((c ? '✔ ' : '✘ ') + m); if (!c) fails++; };
const b = await chromium.launch();
async function ctx(vp, extra = {}) {
  const c = await b.newContext({ viewport: vp, acceptDownloads: true, locale: 'fr-FR', ...extra });
  await routeCtx(c);
  await c.route('http://localhost:8765/**', async (r) => { let f = decodeURIComponent(new URL(r.request().url()).pathname); if (f.endsWith('/')) f += 'index.html'; try { r.fulfill({ status: 200, contentType: MIME[f.split('.').pop()] || 'application/octet-stream', body: await readFile(R + f) }); } catch { r.fulfill({ status: 404, body: '' }); } });
  const p = await c.newPage(); p.errs = []; p.on('pageerror', (e) => p.errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) p.errs.push('console: ' + m.text()); });
  return { c, p };
}
const N = (x) => String(x).replace(/[\u00a0\u202f]/g, ' ');
const shot = (p, n) => p.screenshot({ path: D + 'shots/' + n + '.png' });
const W = (p, ms = 400) => p.waitForTimeout(ms);

// ── iMac ──
const { c: mac, p } = await ctx({ width: 1440, height: 900 });
await p.goto(U); await p.waitForSelector('[data-a=new]');
await shot(p, '01-welcome');
await p.click('[data-a=new]'); await p.fill('[name=p1]', PASS); await p.fill('[name=p2]', PASS); await p.click('form button:not([type=button])');
await p.waitForSelector('.rcode', { timeout: 30000 }); const code = (await p.textContent('.rcode')).trim();
ok(/^[A-Z0-9]{4}(-[A-Z0-9]{4}){5}$/.test(code), 'clé de secours : ' + code);
await shot(p, '02-code');
await p.check('[name=noted]'); await p.click('[data-a=codeok]'); await p.waitForSelector('.welcome');
ok(/appareil|activer/.test(await p.textContent('.syncb')), 'sync : pas encore activée (' + (await p.textContent('.syncb')).trim() + ')');
await shot(p, '02b-empty');
// syndics + résidences
await p.click('.welcome [data-a=newsyn]'); await p.fill('.sheet [name=nom]', 'Gérance Alpha'); await p.click('.sheet label.chip:has-text("Gérance")'); await p.fill('.sheet [name=email]', 'compta@alpha.example'); await p.click('.sheet button:not([type=button])'); await W(p);
await p.click('[href="#/syndics"]'); await p.click('[data-a=newsyn]'); await p.fill('.sheet [name=nom]', 'Syndic Horizon'); await p.click('.sheet button:not([type=button])'); await W(p);
await p.click('.card:has-text("Gérance Alpha") [data-a=newres]'); await p.fill('.sheet [name=nom]', 'Résidence Les Tilleuls'); await p.fill('.sheet [name=rue]', 'rue des Prés'); await p.fill('.sheet [name=num]', '12'); await p.fill('.sheet [name=cp]', 'L-1234'); await p.fill('.sheet [name=ville]', 'Luxembourg'); await p.click('.sheet button:not([type=button])'); await W(p);
await p.click('.card:has-text("Syndic Horizon") [data-a=newres]'); await p.fill('.sheet [name=nom]', 'Le Belvédère'); await p.fill('.sheet [name=ville]', 'Strassen'); await p.click('.sheet button:not([type=button])'); await W(p);
ok((await p.$$('.card')).length === 2 && (await p.textContent('.main')).includes('Les Tilleuls'), 'syndics et résidences créés');
await shot(p, '03-syndics');
// documents
await p.click('[href="#/docs"]'); await p.click('.bar [data-a=add]');
await p.setInputFiles('.sheet input[type=file]', ['facture-F-2026-118.pdf', 'devis-D-2026-090.pdf', 'rapport-R-2026-077.pdf', 'facture-F-2026-117.pdf', 'devis-excel.xlsx'].map((f) => D + f));
await p.waitForSelector('.sheet form[data-f=doc]', { timeout: 20000 }); await W(p, 800);
const v = async (n) => p.$eval(`.sheet [name=${n}]`, (e) => e.value);
ok(await v('no') === 'F-2026-118' && await v('date') === '2026-11-14' && await v('montant') === '1240' && (await p.$eval('.sheet [name=type]:checked', (e) => e.value)) === 'fac', 'suggestions facture : n°, date, montant, type');
ok((await p.$eval('.sheet [name=res]', (e) => e.selectedOptions[0].text)) === 'Résidence Les Tilleuls' && (await p.$eval('.sheet [name=syn]', (e) => e.selectedOptions[0].text)) === 'Gérance Alpha', 'suggestions : résidence et syndic trouvés dans le PDF');
await shot(p, '04-form');
await p.fill('.sheet [name=objet]', 'Remplacement du cylindre'); await p.click('.sheet button:not([type=button])');
await p.waitForFunction(() => document.querySelector('.sheet [name=no]')?.value === 'D-2026-090', null, { timeout: 15000 });
ok((await p.$eval('.sheet [name=type]:checked', (e) => e.value)) === 'dev', 'suggestion devis : type Dev.');
await p.selectOption('.sheet [name=st]', 'accepte'); await p.click('.sheet button:not([type=button])');
await p.waitForFunction(() => document.querySelector('.sheet [name=no]')?.value === 'R-2026-077', null, { timeout: 15000 });
ok((await p.$eval('.sheet [name=type]:checked', (e) => e.value)) === 'rap', 'suggestion rapport : type Rap.');
await p.click('.sheet button:not([type=button])');
await p.waitForFunction(() => document.querySelector('.sheet [name=no]')?.value === 'F-2026-117', null, { timeout: 15000 });
ok(await v('montant') === '685,5' || await v('montant') === '685.5' || await v('montant') === '685,50', 'montant 685,50 suggéré (' + await v('montant') + ')');
await p.selectOption('.sheet [name=syn]', { label: 'Syndic Horizon' }); await W(p, 200); await p.selectOption('.sheet [name=res]', { label: 'Le Belvédère' });
await p.selectOption('.sheet [name=st]', 'payee'); await p.click('.sheet button:not([type=button])');
await p.waitForSelector('.sheet .thumb.file', { timeout: 15000 });
await p.click('.sheet label.chip:has-text("Dev.")'); await p.fill('.sheet [name=no]', 'D-2026-131'); await p.selectOption('.sheet [name=syn]', { label: 'Syndic Horizon' }); await W(p, 200); await p.selectOption('.sheet [name=res]', { label: 'Le Belvédère' }); await p.fill('.sheet [name=montant]', '3 860,00');
await p.click('.sheet button:not([type=button])'); await W(p, 1200);
ok((await p.$$('table.docs tbody tr')).length === 5, '5 documents dans la liste');
ok(N(await p.textContent('.bar')).includes('1 240,00'), 'total à payer 1 240,00 €');
// recherche
await p.fill('#q', 'tilleuls 118'); await W(p, 600);
ok((await p.$$('table.docs tbody tr')).length === 1, 'recherche « tilleuls 118 » → 1 document');
await p.fill('#q', 'cylindre'); await W(p, 600);
ok((await p.$$('table.docs tbody tr')).length === 3, 'recherche plein texte « cylindre » → 3 (objet + texte des PDF)');
await p.fill('#q', ''); await W(p, 600);
// aperçu
await p.click('table.docs tbody tr:has-text("F-2026-118")'); await p.waitForSelector('#prev .paper.img img', { timeout: 20000 }); await W(p, 800);
const nat = await p.$eval('#prev .paper.img img', (i) => [i.naturalWidth, i.naturalHeight]);
ok(Math.max(...nat) === 3000, 'aperçu PDF rendu à 3000 px (' + nat.join('×') + ')');
await p.hover('#prev .paper.img img'); await p.mouse.move(1200, 260); await W(p, 200);
ok(await p.$eval('.lens', (l) => getComputedStyle(l).display === 'block').catch(() => false), 'loupe au survol');
await shot(p, '05-docs-preview');
await p.dblclick('#prev .paper.img img'); await p.waitForSelector('.zoomov'); await W(p, 500); await p.click('.zoomov [data-z=in]'); await W(p, 300);
await shot(p, '06-zoom'); await p.click('.zoomov [data-z=close]');
// dossier : relier la facture au devis et au rapport
await p.click('#prev [data-a=link]'); await W(p, 300);
{ const sg = await p.$$eval('.sheet .picklist.sug .pick', (x) => x.map((e) => e.textContent));
  ok(sg.length >= 2 && sg.slice(0, 2).some((x) => x.includes('D-2026-090')) && sg.slice(0, 2).some((x) => x.includes('R-2026-077')) && sg[0].includes('même résidence'), 'Relier : ⭐ suggérés = devis et rapport de la même résidence (' + sg.length + ')'); }
await shot(p, '23-relier-suggeres');
await p.click('.sheet .pick:has-text("D-2026-090")'); await W(p, 500);
await p.click('#prev [data-a=link]'); await p.click('.sheet .pick:has-text("R-2026-077")'); await W(p, 500);
const ch = await p.textContent('#prev .chain');
ok(/D-2026-090.*R-2026-077.*F-2026-118/.test(ch), 'dossier Dev. → Rap. → Fac. : ' + ch.replace(/\s+/g, ' '));
// filtres
await p.selectOption('.chips [name=syn]', { label: 'Syndic Horizon' }); await W(p, 400);
ok((await p.$$('table.docs tbody tr')).length === 2, 'filtre syndic Horizon → 2');
await p.click('[data-a=fclear]'); await W(p, 300);
// ✏️ société + thème
await p.click('.side .soc'); await p.setInputFiles('.sheet input[name=logo]', D + 'logo.png'); await W(p, 600);
await p.fill('.sheet [name=nom]', 'Société Démo s.a.'); await p.fill('.sheet [name=adresse]', '1, rue Exemple, L-0000 Luxembourg'); await p.fill('.sheet [name=email]', 'info@demo.example');
await p.click('.sheet [data-v=ivoire]'); ok(await p.evaluate(() => document.documentElement.dataset.theme) === 'ivoire', 'thème Ivoire en un clic');
await shot(p, '07-personnaliser'); await p.click('.sheet [data-v=verre]'); await p.click('.sheet button:not([type=button])'); await W(p, 500);
ok((await p.textContent('.side .soc')).includes('Société Démo'), 'nom de la société dans la barre');
// récapitulatif
await p.click('[href="#/recap"]'); await p.selectOption('.chips [name=per]', 'q4'); await W(p, 300); await p.selectOption('.chips [name=syn]', { label: 'Gérance Alpha' }); await W(p, 400);
ok((await p.$$('.recapbox tbody tr')).length === 1 && N(await p.textContent('.recapbox tfoot')).includes('1 240,00'), 'récap Gérance Alpha T4 2026 : 1 facture, 1 240,00 €');
await shot(p, '08-recap');
let dl = await Promise.all([p.waitForEvent('download'), p.click('[data-a=rpdf]')]).then(([d]) => d);
const pdf = await readFile(await dl.path()); ok(pdf.slice(0, 5).toString() === '%PDF-' && pdf.length > 1500, 'PDF du récap (' + dl.suggestedFilename() + ', ' + pdf.length + ' o)');
await (async () => { const { writeFileSync } = await import('node:fs'); writeFileSync(D + 'shots/recap.pdf', pdf); })();
dl = await Promise.all([p.waitForEvent('download'), p.click('[data-a=rxls]')]).then(([d]) => d);
const xl = await readFile(await dl.path()); ok(xl.slice(0, 2).toString() === 'PK', 'Excel du récap (' + dl.suggestedFilename() + ')');
// 🛡️ assurances : client, prise en charge (PDF lu), lien au dossier, filtres, export
await p.click('.side a[href="#/ass"]'); await p.waitForSelector('.welcome');
await p.click('.welcome [data-a=newcli]'); await p.fill('.sheet [name=nom]', 'Copropriété Tilleuls'); await p.click('.sheet label.chip:has-text("Copropriété")'); await p.selectOption('.sheet [name=res]', { label: 'Résidence Les Tilleuls' }); await p.click('.sheet button:not([type=button])'); await W(p, 500);
await p.click('.bar [data-a=addass]'); await p.setInputFiles('.sheet input[type=file]', D + 'foyer-S-2026-4455.pdf');
await p.waitForSelector('.sheet form[data-f=ass]', { timeout: 20000 }); await W(p, 600);
const va = async (n) => p.$eval(`.sheet [name=${n}]`, (e) => e.value);
ok(await va('cie') === 'Foyer' && await va('no') === 'S-2026-4455' && await va('police') === 'P-778899', 'assurance : compagnie, n° de sinistre et police lus dans le PDF (' + [await va('cie'), await va('no'), await va('police')].join(' · ') + ')');
ok(await va('date') === '2026-11-18' && await va('dateSin') === '2026-11-02' && await va('montant') === '1100' && await va('franchise') === '140', 'assurance : dates, montant pris en charge et franchise (' + [await va('date'), await va('dateSin'), await va('montant'), await va('franchise')].join(' · ') + ')');
ok((await p.$eval('.sheet [name=res]', (e) => e.selectedOptions[0].text)) === 'Résidence Les Tilleuls' && (await p.$eval('.sheet [name=cli]', (e) => e.selectedOptions[0].text)) === 'Copropriété Tilleuls', 'assurance : résidence et client trouvés');
await shot(p, '14-assurance-form');
await p.fill('.sheet [name=objet]', 'Dégât des eaux'); await p.click('.sheet button:not([type=button])'); await W(p, 1200);
ok((await p.$$('table.docs tbody tr')).length === 1 && N(await p.textContent('.bar')).includes('1 100,00'), 'assurance : 1 prise en charge, 1 100,00 € pris en charge');
await p.click('table.docs tbody tr:has-text("S-2026-4455")'); await p.waitForSelector('#prev .paper.img img', { timeout: 20000 }); await W(p, 600);
await p.click('#prev [data-a=link]'); await p.click('.sheet .pick:has-text("F-2026-118")'); await W(p, 600);
const ch2 = (await p.textContent('#prev .chain')).replace(/\s+/g, ' ');
ok(/D-2026-090.*R-2026-077.*F-2026-118.*S-2026-4455/.test(ch2), 'dossier Dev. → Rap. → Fac. → Ass. : ' + ch2);
await p.click('#prev .stbtns [data-v=acceptee]'); await W(p, 500);
ok((await p.textContent('table.docs tr:has-text("S-2026-4455")')).includes('Acceptée'), 'assurance : état « Acceptée »');
await shot(p, '15-assurances');
await p.selectOption('.chips [name=cie]', 'Foyer'); await W(p, 400);
ok((await p.$$('table.docs tbody tr')).length === 1, 'filtre compagnie Foyer');
dl = await Promise.all([p.waitForEvent('download'), p.click('[data-a=apdf]')]).then(([d]) => d);
const apdf = await readFile(await dl.path()); ok(apdf.slice(0, 5).toString() === '%PDF-', 'PDF des prises en charge (' + dl.suggestedFilename() + ')');
(await import('node:fs')).writeFileSync(D + 'shots/assurances.pdf', apdf);
dl = await Promise.all([p.waitForEvent('download'), p.click('[data-a=axls]')]).then(([d]) => d);
ok((await readFile(await dl.path())).slice(0, 2).toString() === 'PK', 'Excel des prises en charge');
await p.click('a[href="#/clients"]'); await W(p, 500); ok((await p.textContent('.main')).includes('Copropriété Tilleuls') && N(await p.textContent('.main')).includes('1 100,00'), 'page Clients : client et total pris en charge');
await shot(p, '16-clients');
await p.click('.side a[href="#/dossiers"]'); await W(p, 400); ok((await p.textContent('.main')).includes('Foyer'), 'Dossiers : l’assurance apparaît dans le dossier');
await p.click('.side a[href="#/docs"]'); await W(p, 400);
// 🔎 « tout sur un client », n° de dossier, vignettes, zoom, grand affichage avec ‹ ›
await p.fill('#q', 'copropriete tilleuls'); await W(p, 700);
const card = N(await p.textContent('.clicard').catch(() => ''));
ok(/Dossier n°\s*LGR-DOS-\d{4}-\d{3}/.test(card) && card.includes('S-2026-4455') && card.includes('Foyer') && card.includes('1 100,00'), 'fiche client : dossier numéroté, assurance Foyer, montant (' + (card.match(/Dossier n°\s*\S+/) || [''])[0] + ')');
ok((await p.$$('table.docs tbody tr')).length >= 4, 'recherche par client : le dossier entier (client passé sur Dev., Rap., Fac.) → ' + (await p.$$('table.docs tbody tr')).length);
await shot(p, '18-fiche-client');
await p.fill('#q', ''); await W(p, 600);
await p.click('[data-a=view][data-v=grid]'); await W(p, 500);
ok((await p.$$('.tiles .tile')).length === 6, 'vue vignettes : 6 vignettes (documents + assurance)');
await p.waitForFunction(() => document.querySelectorAll('.tiles .timg img').length >= 4, null, { timeout: 30000 }).catch(() => {});
ok((await p.$$('.tiles .timg img')).length >= 4, 'vignettes : 1re page affichée (' + (await p.$$('.tiles .timg img')).length + ')');
const w1 = await p.$eval('.tiles .tile', (e) => e.getBoundingClientRect().width);
await p.click('.zoombar [data-v="1"]'); await p.click('.zoombar [data-v="1"]'); await W(p, 300);
const w2 = await p.$eval('.tiles .tile', (e) => e.getBoundingClientRect().width);
await p.$eval('#tsize', (e) => { e.value = 1200; e.dispatchEvent(new Event('input', { bubbles: true })); }); await W(p, 300);
const w3 = await p.$eval('.tiles .tile', (e) => e.getBoundingClientRect().width), gw = await p.$eval('.tiles', (e) => e.getBoundingClientRect().width);
ok(w2 > w1 && w3 > gw * 0.9, 'barre de zoom : plus grand → moins par ligne, jusqu’à un seul (' + [w1, w2, w3, gw].map(Math.round).join(' / ') + ')');
await p.$eval('#tsize', (e) => { e.value = 260; e.dispatchEvent(new Event('input', { bubbles: true })); }); await W(p, 300);
await shot(p, '19-vignettes');
await p.click('.tiles .tile .xdel'); await p.waitForSelector('.sheet [data-a=no]'); ok(!(await p.$('.zoomov')), 'vignette : ✕ en haut à droite demande la corbeille (sans ouvrir le document)'); await p.click('.sheet [data-a=no]'); await W(p, 300);
ok((await p.$$('.tiles .tile')).length === 6, 'vignette : « Annuler » → rien n’est effacé');
await p.click('.tiles .tile'); await p.waitForSelector('.zoomov .znav', { timeout: 20000 }); await W(p, 800);
const l1 = await p.textContent('.zoomov .ztitle'); await p.keyboard.press('ArrowRight'); await W(p, 1500); const l2 = await p.textContent('.zoomov .ztitle');
ok(l1 !== l2 && /\d+ \/ 6/.test(await p.textContent('.zoomov .zpos')), 'grand affichage : étiquette + flèche → document suivant (' + (await p.textContent('.zoomov .zpos')) + ')');
await shot(p, '20-grand');
await p.click('.zoomov [data-z=close]'); await p.click('[data-a=view][data-v=list]'); await W(p, 400);
// 📊 récapitulatif du client
await p.fill('#q', 'copropriete tilleuls'); await W(p, 700); await p.click('.clicard [data-a=cliRecap]'); await W(p, 700);
ok((await p.$$('.recapbox tbody tr')).length >= 4 && (await p.textContent('.recapbox .rhead')).includes('Copropriété Tilleuls'), 'récapitulatif du client : ' + (await p.$$('.recapbox tbody tr')).length + ' lignes');
await p.click('.side a[href="#/docs"]'); await p.fill('#q', ''); await W(p, 500);
// 📥 Importer : clients depuis CSV et Excel, proposition « ＋ Créer le client », clients trouvés dans les PDF
await p.click('.side a[href="#/import"]'); await W(p, 400);
ok((await p.textContent('.main')).includes('Excel (.xlsx) · CSV (.csv) · PDF'), 'page Importer : formats affichés');
{ const bx = await p.$$eval('.impbox', (x) => x.slice(0, 4).map((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.top), Math.round(r.height)]; })); ok(bx.every((v) => v[0] === bx[0][0] && v[1] === bx[0][1]), 'page Importer : cases alignées, même taille ' + JSON.stringify(bx)); }
await shot(p, '21-importer');
await p.setInputFiles('input[data-imp=cli]', D + 'clients.csv'); await p.waitForSelector('.sheet .impl', { timeout: 15000 });
const cks = await p.$$eval('.sheet tbody [name=ok]', (x) => x.map((c) => c.checked));
ok(cks.length === 2 && cks[0] && !cks[1], 'CSV : 2 lignes, le client déjà là est décoché (pas de doublon)');
ok((await p.$eval('.sheet tbody tr [name=res]', (e) => e.selectedOptions[0].text)) === 'Le Belvédère' && (await p.$eval('.sheet tbody tr [name=type]', (e) => e.value)) === 'locataire', 'CSV : résidence et type reconnus');
await shot(p, '22-import-clients');
await p.click('.sheet [data-a=go]'); await W(p, 500);
await p.setInputFiles('input[data-imp=cli]', D + 'clients.xlsx'); await p.waitForSelector('.sheet .impl', { timeout: 15000 });
ok((await p.$eval('.sheet tbody [name=nom]', (e) => e.value)) === 'Monsieur Paul Essai' && (await p.$eval('.sheet tbody tr [name=res]', (e) => e.selectedOptions[0].text)) === 'Résidence Les Tilleuls', 'Excel : nom et résidence lus');
await p.click('.sheet [data-a=go]'); await W(p, 500);
await p.setInputFiles('input[data-imp=doc]', D + 'rapport-R-2026-080.pdf'); await p.waitForSelector('.sheet form[data-f=doc]', { timeout: 20000 }); await W(p, 500);
ok((await p.textContent('.sheet [data-a=qcliname]').catch(() => '')).includes('Anna Prova'), 'nouveau PDF : propose « ＋ Créer le client « Madame Anna Prova » »');
await p.click('.sheet button:not([type=button])'); await W(p, 900);
await p.click('.side a[href="#/import"]'); await W(p, 300); await p.click('.impbox[data-a=scancli]'); await p.waitForSelector('.sheet .impl', { timeout: 15000 });
const found = await p.$$eval('.sheet tbody [name=nom]', (x) => x.map((i) => i.value));
ok(found.includes('Madame Anna Prova') && !found.some((x) => x.startsWith('Madame Anna Prova ')), 'clients trouvés dans les PDF : ' + found.join(', '));
await p.$$eval('.sheet tbody tr', (rows) => rows.forEach((tr) => { const ok = tr.querySelector('[name=ok]'); ok.checked = tr.querySelector('[name=nom]').value === 'Madame Anna Prova'; }));
await p.click('.sheet [data-a=go]'); await W(p, 600);
await p.click('.side a[href="#/docs"]'); await p.fill('#q', 'anna prova'); await W(p, 700);
ok((await p.textContent('.clicard').catch(() => '')).includes('R-2026-080'), 'client créé depuis les PDF et relié à son rapport');
await p.click('.side a[href="#/clients"]'); await W(p, 400);
{ const hb = await p.$$eval('.mhead .btn', (x) => x.map((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.top), Math.round(r.height)]; })); ok(hb.length === 3 && hb.every((v) => v[0] === hb[0][0] && v[1] === hb[0][1]), 'page Clients : 3 boutons alignés, même hauteur ' + JSON.stringify(hb)); }
ok((await p.$$('.cards .card')).length === 4, 'page Clients : 4 clients (1 + CSV + Excel + PDF)');
// doublon : avertissement à l'enregistrement, puis 🔀 Fusionner
await p.click('.mhead [data-a=newcli]'); await p.fill('.sheet [name=nom]', 'COPROPRIETE  tilleuls'); await p.click('.sheet button:not([type=button])'); await W(p, 300);
ok(await p.isVisible('.sheet .dupwarn:has-text("existe déjà")'), 'doublon : « Ce client existe déjà » avant d’enregistrer');
await p.click('.sheet [data-a=dupforce]'); await W(p, 500);
ok((await p.$$('.cards .card')).length === 5 && (await p.$$('.cards .card .dupwarn')).length === 2, 'doublon : « Créer quand même » → 2 fiches marquées « Doublon possible »');
await shot(p, '25-doublon');
await p.click('.cards .card [data-a=mergecli]'); await p.click('.sheet [data-a=yes]'); await W(p, 600);
const kept = await p.$$eval('.cards .card', (x) => x.map((e) => e.textContent));
ok(kept.length === 4 && !kept.some((x) => x.includes('Doublon')) && kept.some((x) => x.includes('Copropriété Tilleuls') && /1\s*prise/.test(x)), 'fusion : 4 clients, la fiche gardée a sa prise en charge');
// ✕ sur une résidence : l'avertissement dit ce qui y est relié ; « Annuler » ne touche à rien
await p.click('.side a[href="#/residences"]'); await W(p, 400);
await p.click('.card:has-text("Le Belvédère") [data-a=delent]'); await p.waitForSelector('.sheet .askmsg');
{ const m = await p.textContent('.sheet .askmsg'); ok(m.includes('« Le Belvédère »') && /Lié à : \d+ document/.test(m) && m.includes('rien n’est effacé'), 'résidence : avertissement « Le Belvédère » + ce qui y est relié'); }
await shot(p, '26-avert-residence');
await p.click('.sheet [data-a=no]'); await W(p, 300); ok(!!(await p.$('.card:has-text("Le Belvédère")')), 'résidence : « Annuler » → rien n’est effacé');
// ✕ sur un client sans documents → corbeille
await p.click('.side a[href="#/clients"]'); await W(p, 400);
await p.click('.card:has-text("Monsieur Paul Essai") [data-a=delent]'); await p.waitForSelector('.sheet .askmsg');
ok((await p.textContent('.sheet .askmsg')).includes('« Monsieur Paul Essai »'), 'client : avertissement avec le nom');
await p.click('.sheet [data-a=yes]'); await W(p, 400); ok((await p.$$('.cards .card')).length === 3, 'client : mis à la corbeille (3 restent)');
await p.click('.side a[href="#/relier"]'); await W(p, 500);
{ const n0 = await p.$$('.relrow'); const badge = await p.textContent('.side .navc').catch(() => '');
  ok(n0.length >= 2 && Number(badge) === n0.length, 'À relier : ' + n0.length + ' documents seuls, compteur dans le menu = ' + badge);
  const row = await p.$('.relrow:has-text("R-2026-080")'); ok(row && /même résidence · \d+ jours/.test(await row.textContent()), 'À relier : rapport R-2026-080 → proposition de la même résidence, date proche');
  await shot(p, '24-a-relier');
  await p.click('.relrow:has-text("R-2026-080") [data-a=relok]'); await W(p, 600);
  ok((await p.$$('.relrow')).length === n0.length - 2, 'À relier : ✓ Relier → les deux sortent de la liste'); }
await p.click('.side a[href="#/docs"]'); await p.fill('#q', ''); await W(p, 500);
// 📷 dossier de réparation : photos (JPG + un PDF), légende, PDF pour l'assurance, relier une facture
{ const jp = await p.evaluate(async () => { const out = []; for (const [w, h, col] of [[1600, 1200, '#c0392b'], [1200, 1600, '#2980b9'], [1400, 1000, '#27ae60']]) { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.fillStyle = col; x.fillRect(0, 0, w, h); x.fillStyle = '#fff'; x.font = '120px sans-serif'; x.fillText('FUITE ' + w, 80, 300); const b = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.8)); out.push([...new Uint8Array(await b.arrayBuffer())]); } return out; });
  jp.forEach((a, i) => writeFileSync(D + 'photo-' + (i + 1) + '.jpg', Buffer.from(a))); }
await p.click('.side a[href="#/residences"]'); await W(p, 400);
await p.click('.card:has-text("Le Belvédère") [data-a=dosnew]'); await p.waitForSelector('form[data-f=dos]'); await W(p, 300);
const dosT = await p.textContent('.mhead h2'); ok(/LGR-DOS-\d{4}-\d{3}/.test(dosT), 'nouveau dossier photos : numéro ' + dosT.trim());
await p.selectOption('form[data-f=dos] [name=cli]', { label: 'Madame Anna Prova' }); await p.fill('form[data-f=dos] [name=objet]', 'Dégât des eaux : fuite sous l’évier de la cuisine'); await p.fill('form[data-f=dos] [name=dateSin]', '2026-11-20');
await p.click('form[data-f=dos] button:not([type=button])'); await W(p, 500);
await p.setInputFiles('input[data-phin][multiple]', [D + 'photo-1.jpg', D + 'photo-2.jpg', D + 'photo-3.jpg', D + 'devis-D-2026-090.pdf']);
await p.waitForFunction(() => document.querySelectorAll('.phc').length === 4, null, { timeout: 30000 }).catch(() => {});
ok((await p.$$('.phc')).length === 4 && (await p.$$('.phc img')).length === 3, 'dossier : 3 photos + 1 PDF ajoutés');
await p.waitForFunction(() => [...document.querySelectorAll('.phc img')].every((i) => i.naturalWidth > 0), null, { timeout: 20000 }).catch(() => {});
await p.click('.phc >> nth=0'); await p.waitForSelector('.sheet form[data-f=ph]'); await p.click('.sheet label.chip:has-text("Avant")'); await p.fill('.sheet [name=cap]', 'Tuyau percé sous l’évier'); await p.click('.sheet button:not([type=button])'); await W(p, 500);
ok((await p.textContent('.phc >> nth=0')).includes('Tuyau percé') && (await p.textContent('.phc >> nth=0')).includes('Avant'), 'photo : étiquette « Avant » et légende');
await p.click('[data-a=doslink]'); await p.click('.sheet .pick:has-text("F-2026-117")'); await W(p, 500);
ok((await p.textContent('.chain')).includes('F-2026-117'), 'dossier : facture F-2026-117 reliée');
await shot(p, '27-dossier-photos');
await p.click('[data-a=dospdf]'); await p.waitForSelector('.sheet [data-a=dl]');
dl = await Promise.all([p.waitForEvent('download'), p.click('.sheet [data-a=dl]')]).then(([d]) => d);
{ const b = await readFile(await dl.path()), txt = b.toString('latin1'); writeFileSync(D + 'shots/dossier-assurance.pdf', b);
  ok(txt.startsWith('%PDF-') && (txt.match(/\/Subtype \/Image/g) || []).length === 4 && txt.includes('LGR-DOS-') && (txt.match(/\/Type \/Page\b/g) || []).length === 2, 'PDF pour l’assurance : ' + dl.suggestedFilename() + ', logo + 3 photos, 2 pages'); }
await p.click('.sheet [data-a=x]');
await p.click('.side a[href="#/dossiers"]'); await W(p, 400);
ok((await p.textContent('.main')).includes(dosT.trim()) && (await p.textContent('.main')).includes('📷 4'), 'page Dossiers : le dossier photos avec 📷 4');
await p.click('.side a[href="#/docs"]'); await p.fill('#q', ''); await W(p, 500);
// menu de gauche : « Mes syndics » se replie et se rouvre au clic
ok((await p.$$('.side .synlist .nav')).length >= 2, 'menu : liste « Mes syndics » visible');
await p.click('.side [data-a=togsyn]'); await W(p, 200); ok(!(await p.$('.side .synlist')), 'menu : « Mes syndics » replié au clic');
await p.click('.side [data-a=togsyn]'); await W(p, 200); ok((await p.$$('.side .synlist .nav')).length >= 2, 'menu : « Mes syndics » rouvert au clic');
// 📈 Statistiques : chiffres, pastilles, survol qui allume les documents concernés, export
await p.click('.side a[href="#/stats"]'); await p.waitForSelector('.stats .kgrid'); await p.selectOption('[data-st=y]', '2026'); await W(p, 400);
{ const k = await p.$$eval('.stats .kgrid:not(.small4) .kbox', (x) => x.map((e) => e.textContent.replace(/[\u00a0\u202f]/g, ' ')));
  ok(k.length === 4 && k[0].includes('Facturé') && k[2].includes('1 240,00'), 'Statistiques : 4 chiffres (facturé, encaissé, à payer 1 240,00 €, dossiers ouverts)'); }
ok((await p.$$('.stats .chart g.mo')).length === 12 && (await p.$$('.stats .dot')).length > 3, 'Statistiques : graphique sur 12 mois + pastilles');
await p.hover('.stats .kgrid .kbox:has-text("À payer")'); await W(p, 300);
{ const litd = await p.$$eval('.stats .dchip.lit', (x) => x.map((e) => e.textContent)); ok(litd.some((x) => x.includes('F-2026-118')) && !litd.some((x) => x.includes('F-2026-117')), 'survol « À payer » : la facture F-2026-118 s’allume, pas la payée (' + litd.length + ')'); }
await shot(p, '29-statistiques');
await p.hover('.stats table.st tbody tr >> nth=0'); await W(p, 300); ok((await p.$$('.stats .dchip.lit')).length >= 1, 'survol d’un syndic : ses factures s’allument');
dl = await Promise.all([p.waitForEvent('download'), p.click('.stats [data-a=stx][data-t=syn]')]).then(([d]) => d);
ok(/\.xlsx$/.test(dl.suggestedFilename()), 'Statistiques : export Excel ' + dl.suggestedFilename());
dl = await Promise.all([p.waitForEvent('download'), p.click('.stats [data-a=stp][data-t=res]')]).then(([d]) => d);
ok((await readFile(await dl.path())).slice(0, 5).toString() === '%PDF-', 'Statistiques : export PDF ' + dl.suggestedFilename());
await p.click('.side a[href="#/docs"]'); await p.fill('#q', ''); await W(p, 500);
// sync
await p.click('[href="#/reglages"]'); await p.click('[data-a=enablesync]'); await p.fill('.sheet [name=code]', 'faux'); await p.click('.sheet button:not([type=button])'); await W(p, 800);
ok((await p.textContent('.sheet .err')).includes('incorrect'), 'mauvais code refusé');
await p.fill('.sheet [name=code]', 'code-lgr-prova'); await p.click('.sheet button:not([type=button])'); await p.waitForSelector('.sheet', { state: 'detached', timeout: 30000 }); await W(p, 1500);
const keys = [...store.keys()].filter((k) => k.startsWith('lgr/'));
ok(keys.includes('lgr/meta.json') && keys.includes('lgr/data.bin') && keys.filter((k) => k.startsWith('lgr/f/')).length === 11, 'serveur : méta + données + 11 fichiers (7 documents + 3 photos + 1 PDF) (' + keys.length + ')');
const raw = Buffer.from(store.get('lgr/data.bin').b).toString('latin1');
ok(!/Tilleuls|Alpha|F-2026/.test(raw), 'données illisibles sur le serveur (chiffrées)');
ok((await p.textContent('.syncb')).includes('Synchronisé'), 'badge : Synchronisé');
await shot(p, '09-reglages');
ok(!p.errs.length, 'iMac : aucune erreur JS ' + p.errs.slice(0, 3).join(' | '));

// ── iPhone : même coffre depuis le serveur ──
const { c: ph, p: q } = await ctx({ width: 390, height: 844 }, { deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await q.goto(U); await q.waitForSelector('[data-a=new]'); await q.click('[data-a=new]'); await q.fill('[name=p1]', 'coffre vide du telephone'); await q.fill('[name=p2]', 'coffre vide du telephone'); await q.click('form button:not([type=button])');
await q.waitForSelector('.rcode', { timeout: 30000 }); await q.check('[name=noted]'); await q.click('[data-a=codeok]'); await q.waitForSelector('#tabs a', { timeout: 30000 }); await W(q, 800);
await q.evaluate(() => document.querySelector('[data-a=lock]').click()); await q.waitForSelector('[data-f=unlock]');
ok(await q.isVisible('[data-a=other]'), 'iPhone avec son propre coffre : lien « ☁️ Ouvrir un autre coffre » sur l’écran Déverrouiller');
await q.click('[data-a=other]'); await q.click('.sheet [data-a=yes]'); await q.waitForSelector('[data-f=unlock]'); await W(q, 300); await q.fill('[name=p]', 'mauvaise clé longue'); await q.click('form button'); await W(q, 3000);
ok((await q.textContent('.err')).includes('incorrecte'), 'iPhone : mauvaise clé refusée');
await q.fill('[name=p]', PASS); await q.click('form button'); await q.waitForSelector('#tabs a', { timeout: 30000 }); await W(q, 2500);
ok((await q.$$('table.docs tbody tr')).length === 7, 'iPhone : 6 documents + 1 assurance arrivés du serveur');
await q.click('#tabs a[href="#/ass"]'); await W(q, 600); ok((await q.$$('table.docs tbody tr')).length === 1, 'iPhone : la prise en charge est arrivée'); await shot(q, '17-iphone-assurances'); await q.click('#tabs a[href="#/docs"]'); await W(q, 400);
await shot(q, '10-iphone-docs');
await q.goto(U + '#/dossiers'); await W(q, 800); await q.click('.card:has-text("📷 4") [data-a=dosopen]'); await q.waitForFunction(() => [...document.querySelectorAll('.phc img')].filter((i) => i.naturalWidth > 0).length === 3, null, { timeout: 30000 }).catch(() => {});
ok((await q.$$eval('.phc img', (x) => x.filter((i) => i.naturalWidth > 0).length)) === 3, 'iPhone : les 3 photos du dossier arrivées du serveur et déchiffrées'); await shot(q, '28-iphone-dossier');
await q.goto(U + '#/docs'); await W(q, 600);
await q.fill('#q', 'Tilleuls'); await W(q, 600); await shot(q, '11-iphone-search');
await q.click('table.docs tbody tr:has-text("F-2026-118")'); await q.waitForSelector('.docpage .paper.img img', { timeout: 20000 }); await W(q, 600);
ok(true, 'iPhone : facture ouverte, PDF téléchargé du serveur et déchiffré');
await shot(q, '12-iphone-doc');
await q.click('.stbtns [data-v=payee]'); await W(q, 2500);
await p.click('[data-a=syncnow]'); await W(p, 2000); await p.click('[href="#/docs"]'); await W(p, 400);
ok((await p.textContent('table.docs tr:has-text("F-2026-118")')).includes('Payée'), 'iMac : la facture payée sur l’iPhone est « Payée »');
ok(!q.errs.length, 'iPhone : aucune erreur JS ' + q.errs.slice(0, 3).join(' | '));
// clé de secours sur un 3e appareil
const { c: c3, p: r } = await ctx({ width: 1100, height: 800 });
await r.goto(U); await r.click('[data-a=have]'); await r.click('[data-a=rec]'); await r.fill('[name=p]', code.toLowerCase()); await r.click('form button'); await r.waitForSelector('.side', { timeout: 30000 }); await W(r, 2000);
ok((await r.$$('table.docs tbody tr')).length === 7, '3e appareil : ouvert avec la clé de secours');
// langues
for (const l of ['en', 'de', 'it']) { await r.click('[href="#/reglages"]'); await r.click(`[data-lang=${l}]`); await W(r, 300); await r.click('[href="#/docs"]'); await W(r, 300); }
await shot(r, '13-it');
ok((await r.textContent('.side')).includes('Impostazioni') && (await r.textContent('.main')).includes('Documenti'), 'langue IT');
// verrouiller / déverrouiller
await p.click('[href="#/reglages"]'); await p.click('[data-a=lock]'); await p.waitForSelector('[data-f=unlock]'); await p.fill('[name=p]', PASS); await p.click('form button'); await p.waitForSelector('.side', { timeout: 30000 }); await W(p, 800);
ok((await p.$$('table.docs tbody tr')).length === 7, 'verrouiller puis rouvrir');
// corbeille
await p.click('table.docs tbody tr:has-text("D-2026-131") .xdel'); await p.waitForSelector('.sheet .askmsg'); ok((await p.textContent('.sheet .askmsg')).includes('D-2026-131') && (await p.textContent('.sheet .askmsg')).includes('Le Belvédère'), 'corbeille : l’avertissement dit quel document (n°, date, résidence)'); await p.click('.sheet [data-a=yes]'); await W(p, 500);
ok((await p.$$('table.docs tbody tr')).length === 6, 'mis à la corbeille');
await p.goto(U + '#/corbeille'); await W(p, 1500); await p.click('[data-a=restore]'); await W(p, 400); await p.click('[href="#/reglages"]'); await p.click('[href="#/docs"]').catch(() => {}); await p.goto(U + '#/docs'); await W(p, 800);
ok((await p.$$('table.docs tbody tr')).length === 7, 'restauré depuis la corbeille');
ok(!p.errs.length && !r.errs.length, 'aucune erreur JS à la fin ' + [...p.errs, ...r.errs].slice(0, 3).join(' | '));
await b.close();
console.log(fails ? `\n${fails} ÉCHEC(S)` : '\nTOUT OK');
process.exit(fails ? 1 : 0);
