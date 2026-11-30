// Manuel de LGR · Lux Gestion Résidences (FR, PDF A4) : schémas du fonctionnement + captures de guides/manuel/lgr-test.mjs (données d'exemple inventées).
// node manual-lgr.mjs  →  manuel-lgr-fr.pdf (dans ce dossier)
import { chromium } from 'playwright';
import { readFileSync, writeFileSync } from 'node:fs';
const D = new URL('.', import.meta.url).pathname, V = '1.6.4';
const img = (n) => `data:image/jpeg;base64,${readFileSync(D + 'shots/' + n + '.jpg').toString('base64')}`;
const ico = (n) => `data:image/webp;base64,${readFileSync(D + '../../LGR-residences/icons/' + n + '-96.webp').toString('base64')}`;
const shot = (n, cap, cls = '') => `<figure class="${cls}"><img src="${img(n)}"><figcaption>${cap}</figcaption></figure>`;
// schéma : boîtes reliées par des flèches ; une ligne = un tableau d'étapes [icône, titre, texte]
const flow = (steps, cls = '') => `<div class="flow ${cls}">${steps.map(([i, t, x], k) => `${k ? '<div class="arr">➜</div>' : ''}<div class="box"><div class="bi">${i}</div><b>${t}</b>${x ? `<span>${x}</span>` : ''}</div>`).join('')}</div>`;
const S = [];
const sec = (title, logo, body) => S.push({ title, logo, body });

sec('1. LGR en un coup d’œil', 'docs', `
<p>LGR réunit au même endroit les <b>devis, rapports et factures</b> de vos interventions, classés par <b>syndic / gérance</b>, par <b>résidence</b> et par <b>client</b>, avec les <b>photos des réparations</b> et les <b>prises en charge des assurances</b>. Tout est <b>chiffré</b> sur vos appareils et <b>synchronisé</b> entre l’ordinateur, l’iPad et l’iPhone.</p>
<h3>Comment les choses sont reliées</h3>
<div class="tree">
  <div class="tcol"><div class="tb lv1">🏢 Syndic / gérance / agence</div><div class="tdown">▼</div><div class="tb lv2">🏠 Résidence (immeuble)</div><div class="tdown">▼</div><div class="tb lv3">👤 Client · sinistré<br><small>propriétaire, locataire, copropriété</small></div></div>
  <div class="tside">⟷</div>
  <div class="tcol wide"><div class="tb dos">🔗 Dossier d’intervention <b>LGR-DOS-2026-001</b></div>
    ${flow([['📷', 'Photos', 'avant · pendant · après'], ['📝', 'Devis', 'Dev.'], ['🛠️', 'Rapport', 'Rap.'], ['💶', 'Facture', 'Fac.'], ['🛡️', 'Assurance', 'prise en charge']], 'small')}</div>
</div>
<p class="note">Un dossier regroupe tout ce qui concerne <b>une réparation</b>. Notre numéro (<b>LGR-DOS-année-n°</b>) et le numéro de l’assurance (<b>réf. assurance</b>) sont tous les deux gardés : la recherche trouve le dossier avec l’un ou l’autre.</p>
<h3>Le menu</h3>
<table class="menu"><tr><td><img src="${ico('docs')}"> Documents</td><td>tous les devis, rapports, factures et prises en charge ; recherche, filtres, vignettes</td></tr>
<tr><td>🏢 Syndics &amp; gérances</td><td>vos donneurs d’ordre, leurs résidences, ce qui reste à payer</td></tr>
<tr><td><img src="${ico('res')}"> Résidences</td><td>les immeubles ; bouton « 📷 Photos de réparation »</td></tr>
<tr><td><img src="${ico('dos')}"> Dossiers d’intervention</td><td>une réparation de A à Z : photos, documents, assurance</td></tr>
<tr><td>🧩 À relier</td><td>les documents seuls, avec la proposition la plus probable</td></tr>
<tr><td><img src="${ico('ass')}"> Assurances</td><td>les prises en charge (PDF) et leur état</td></tr>
<tr><td><img src="${ico('cli')}"> Clients</td><td>propriétaires, locataires, copropriétés ; import et doublons</td></tr>
<tr><td>📥 Importer</td><td>documents, prises en charge, listes de clients (Excel, CSV, PDF)</td></tr>
<tr><td><img src="${ico('recap')}"> Récapitulatifs</td><td>les listes à envoyer aux secrétaires des syndics (Excel, PDF)</td></tr>
<tr><td><img src="${ico('stats')}"> Statistiques</td><td>facturé, encaissé, à payer, ce qu’il reste à faire</td></tr>
<tr><td>▾ Mes syndics</td><td>raccourci : un clic montre les documents d’un syndic ; se replie au clic</td></tr></table>`);

sec('2. Premier démarrage et autres appareils', 'docs', `
<h3>Sur l’appareil principal (une seule fois)</h3>
${flow([['🔐', 'Créer mon coffre', 'choisir une clé d’accès (une phrase longue)'], ['🧩', 'Clé de secours', 'la noter ou l’imprimer, en lieu sûr'], ['☁️', 'Activer la synchronisation', 'Réglages · code de configuration (une fois)'], ['✅', 'Synchronisé', 'en bas à gauche']])}
<h3>Sur l’iPad, l’iPhone ou un autre ordinateur</h3>
${flow([['🌐', 'Ouvrir LGR', 'le même lien'], ['☁️', '« J’ai déjà un coffre »', 'ou « Ouvrir un autre coffre » si l’appareil en a déjà un'], ['🔑', 'Clé d’accès', 'celle de l’appareil principal'], ['📄', 'Les documents arrivent', 'chiffrés, depuis le serveur']])}
<div class="cols">${shot('01-welcome', 'Écran d’accueil : créer le coffre ou ouvrir un coffre existant.')}${shot('02-code', 'La clé de secours : la seule façon d’ouvrir le coffre si la clé d’accès est oubliée.')}</div>
<p class="warn">⚠️ Il y a <b>un seul coffre LGR</b> sur le serveur. Le <b>code de configuration</b> (secret <code>LGR_SETUP_CODE</code> du Worker) sert seulement à l’activer la première fois, sur l’appareil qui contient les documents. Il ne faut pas l’activer depuis un téléphone vide.</p>`);

sec('3. Ajouter et retrouver les documents', 'docs', `
${flow([['📄', 'Déposer le PDF', 'ou JPG, Word, Excel · plusieurs à la fois'], ['✨', 'LGR lit', 'n°, date, montant, résidence, client'], ['👀', 'Vous vérifiez', 'et corrigez si besoin'], ['💾', 'Enregistrer', 'chiffré et synchronisé']])}
<div class="cols">${shot('04-form', 'Le formulaire est déjà rempli par la lecture du PDF.')}${shot('05-docs-preview', 'La liste et l’aperçu : loupe au survol de la souris, double-clic = 3000 px.')}</div>
<ul><li><b>Recherche</b> : un n°, un nom de résidence, de syndic, de client, un n° de dossier LGR-DOS, un mot du document.</li>
<li><b>Vignettes</b> : la 1<sup>re</sup> page de chaque document ; la barre de zoom en bas à droite agrandit (moins par ligne) ou réduit.</li>
<li>Clic sur une vignette = <b>grand affichage</b>, avec ‹ › ou les flèches du clavier pour passer au document suivant.</li>
<li>La <b>✕</b> en haut à droite met un document à la corbeille, après un avertissement qui dit lequel.</li></ul>
<div class="cols">${shot('19-vignettes', 'Vue vignettes et barre de zoom.')}${shot('18-fiche-client', '« Tout sur un client » : tapez son nom, la fiche résume son dossier.')}</div>`);

sec('4. Relier les documents d’une même intervention', 'dos', `
${flow([['📝', 'Devis', ''], ['🛠️', 'Rapport', ''], ['💶', 'Facture', ''], ['🛡️', 'Prise en charge', ''], ['🔗', 'Dossier LGR-DOS', 'numéro donné tout seul, modifiable ✏️']])}
<p>Dans un document, touchez <b>🔗 Relier</b>. En haut, LGR propose les <b>⭐ Suggérés</b>, avec la raison : même n° cité dans le texte, même client, même résidence, dates proches, même objet, type qui manque au dossier. « Seulement non reliés » est coché par défaut.</p>
<p>La page <b>🧩 À relier</b> montre tous les documents qui ne sont dans aucun dossier, avec la meilleure proposition et un bouton <b>✓ Relier</b>. Le chiffre à côté du menu dit combien il en reste.</p>
<div class="cols">${shot('23-relier-suggeres', '🔗 Relier : les propositions et leurs raisons.')}${shot('24-a-relier', '🧩 À relier : un clic par document.')}</div>
<p class="note">LGR propose, vous décidez : rien n’est relié sans votre clic.</p>`);

sec('5. Photos de réparation et PDF pour l’assurance', 'dos', `
${flow([['🏠', 'Résidence', '« 📷 Photos de réparation »'], ['📋', 'Le sinistre', 'client, ce qui s’est passé, date, police'], ['📷', 'Photos', 'prendre ou ajouter (JPG, PDF) · Avant / Pendant / Après'], ['📄', 'PDF pour l’assurance', '2 ou 4 photos par page'], ['📤', 'Envoyer', '« envoyé à l’assurance le … »']])}
${flow([['🛡️', 'L’assurance répond', 'prise en charge ou refus (PDF)'], ['📥', 'Assurances', 'charger le PDF'], ['🔗', 'Relier au dossier', 'son n° devient la « réf. assurance »'], ['✅', 'Acceptée / Refusée / Payée', '']], 'b')}
<div class="cols">${shot('27-dossier-photos', 'Le dossier : le sinistre, l’assurance, les documents et les photos.')}<figure class="pdfp"><img src="${img('pdf-ass-1')}"><img src="${img('pdf-ass-2')}"><figcaption>Le PDF envoyé à l’assurance : page 1 = le sinistre, puis les photos.</figcaption></figure></div>
<ul><li>Touchez une photo pour lui donner l’étiquette <b>Avant / Pendant / Après</b>, une date et une légende.</li>
<li>La ✕ retire une photo du dossier ; « ↩️ Remettre les photos retirées » la fait revenir.</li>
<li>Les photos HEIC de l’iPhone s’ouvrent sur Safari ; si un navigateur ne sait pas les lire, enregistrez-les en JPG.</li></ul>`);

sec('6. Assurances et clients', 'ass', `
<div class="cols">${shot('15-assurances', '🛡️ Assurances : compagnie, n° de sinistre, montant pris en charge, état.')}${shot('14-assurance-form', 'La prise en charge est lue dans le PDF : compagnie, n°, police, montant, franchise.')}</div>
<h3>Clients</h3>
${flow([['＋', 'Un client', 'à la main'], ['📥', 'Importer', 'Excel, CSV, PDF (une liste)'], ['🔎', 'Trouver dans les PDF', 'les noms lus dans vos documents'], ['⚠️', 'Doublons', '« Ce client existe déjà » · 🔀 Fusionner']])}
<div class="cols">${shot('22-import-clients', 'Avant d’importer : vous vérifiez, le client déjà présent est décoché.')}${shot('25-doublon', '« Doublon possible » : 🔀 Fusionner garde la fiche qui a le plus de documents.')}</div>`);

sec('7. Récapitulatifs et statistiques', 'stats', `
<div class="cols">${shot('08-recap', '<img class="ii" src="' + ico('recap') + '"> Récapitulatif pour la secrétaire du syndic : Excel, PDF, impression, envoi.')}${shot('29-statistiques', '<img class="ii" src="' + ico('stats') + '"> Statistiques : facturé, encaissé, à payer, dossiers ouverts, par mois.')}</div>
<table class="menu"><tr><td><i class="dot r"></i> rouge qui clignote</td><td>urgent : facture pas payée depuis plus de 30 jours</td></tr>
<tr><td><i class="dot y"></i> jaune qui pulse</td><td>à surveiller : factures à payer, devis sans réponse (15 jours), prise en charge en attente (30 jours), dossier avec photos sans facture</td></tr>
<tr><td><i class="dot g"></i> vert</td><td>tout va bien</td></tr></table>
<p>Au <b>survol de la souris</b> sur un chiffre, une ligne ou un mois, les documents et dossiers concernés <b>s’allument</b> en bas de la page. Les tableaux par syndic et par résidence s’exportent en Excel et en PDF.</p>
<p class="warn">Ce sont les sommes des documents enregistrés dans LGR, pas une comptabilité officielle.</p>`);

sec('8. Personnaliser, sauvegarder, corbeille', 'docs', `
<div class="cols">${shot('07-personnaliser', '✏️ en haut à gauche : logo, coordonnées de la société, 3 thèmes (Bleu nuit &amp; Verre par défaut).')}${shot('09-reglages', '⚙️ Réglages : langue, synchronisation, sécurité, sauvegarde, corbeille.')}</div>
<ul><li><b>💾 Sauvegarde chiffrée</b> : un fichier <b>.lgr</b> (léger, ou avec tous les fichiers). Gardez-en une copie sur une clé USB. Elle s’ouvre seulement avec la clé d’accès ou la clé de secours.</li>
<li><b>🗑️ Corbeille</b> : rien n’est effacé pour de bon. Syndic, résidence, client ou document : l’avertissement dit exactement ce qui part et ce qui y est relié, et tout se restaure.</li>
<li><b>Langues</b> : français, anglais, allemand, italien.</li></ul>
${shot('26-avert-residence', 'Exemple d’avertissement avant la corbeille.', 'mid')}`);

sec('9. Sur l’iPhone et l’iPad', 'docs', `
<div class="cols three">${shot('10-iphone-docs', 'Les documents sur l’iPhone.', 'phone')}${shot('28-iphone-dossier', 'Les photos d’un dossier, arrivées du serveur.', 'phone')}</div>
<p>Pour l’installer comme une app : Safari → Partager ⬆️ → « Sur l’écran d’accueil ». Sur l’iPhone, « 📸 Prendre une photo » ouvre directement l’appareil photo.</p>`);

sec('10. En cas de problème', 'docs', `
<table class="faq"><tr><th>Message ou situation</th><th>Ce que ça veut dire · que faire</th></tr>
<tr><td>« Clé incorrecte »</td><td>La phrase ne correspond pas à ce coffre. Attention aux espaces et aux majuscules ajoutés par le téléphone. Si elle est oubliée : « 🧩 Clé d’accès oubliée ? » avec la clé de secours.</td></tr>
<tr><td>« Synchronisation à activer »</td><td>Les documents sont seulement sur cet appareil et le serveur est vide : Réglages → Activer la synchronisation avec le code de configuration.</td></tr>
<tr><td>« Sur cet appareil seulement »</td><td>Un autre coffre existe déjà sur le serveur. Faites d’abord une sauvegarde chiffrée, puis demandez au titulaire du Worker.</td></tr>
<tr><td>« Un coffre LGR existe déjà sur le serveur »</td><td>Ouvrez celui du serveur (« J’ai déjà un coffre ») ou, si c’est un coffre d’essai, le titulaire libère la place (dossier <code>lgr/</code> du stockage) après une sauvegarde.</td></tr>
<tr><td>Le téléphone ne propose plus « J’ai déjà un coffre »</td><td>Il a déjà son propre coffre : sur « Déverrouiller », touchez « ☁️ Ouvrir un autre coffre (celui du serveur) ». Le coffre du téléphone est mis de côté, rien n’est effacé.</td></tr>
<tr><td>« Code de configuration incorrect » / « pas encore dans le Worker »</td><td>Le secret <code>LGR_SETUP_CODE</code> manque ou ne correspond pas : le titulaire le crée ou le change (Rotate) dans Cloudflare.</td></tr>
<tr><td>Une photo « non lisible ici »</td><td>Format que ce navigateur ne sait pas lire (souvent HEIC sur Chrome) : enregistrez-la en JPG ou ajoutez-la depuis l’iPhone.</td></tr>
<tr><td>Un nom n’est pas trouvé dans un PDF</td><td>Les PDF scannés (photo d’une feuille) ne contiennent pas de texte : complétez à la main.</td></tr></table>
<h3>Sécurité</h3>
<p>Les données et les fichiers sont <b>chiffrés dans le navigateur</b> avant d’être envoyés : le serveur ne voit que des octets illisibles. Personne ne peut retrouver la clé d’accès pour vous. Gardez la <b>clé de secours</b> et une <b>sauvegarde .lgr</b> en lieu sûr.</p>`);

const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><link rel="stylesheet" href="file://${D}../../assets/fonts/fonts.css"><style>
@page { size: A4; margin: 16mm 14mm 16mm; }
* { box-sizing: border-box; } body { font: 10.5pt/1.45 'DM Sans', system-ui, sans-serif; color: #1b2433; margin: 0; }
h1 { font: 400 34pt 'DM Serif Display', serif; margin: 0; color: #1B2E4B; } h2 { font: 400 19pt 'DM Serif Display', serif; color: #1B2E4B; margin: 0 0 8px; display: flex; align-items: center; gap: 10px; }
h2 img { width: 38px; height: 38px; border-radius: 50%; } h3 { font-size: 11.5pt; margin: 14px 0 6px; color: #1B2E4B; }
section { page-break-before: always; }
.cover { height: 262mm; display: flex; flex-direction: column; justify-content: center; align-items: flex-start; background: linear-gradient(160deg, #1B2E4B, #0d1828); color: #fff; padding: 40px; border-radius: 18px; }
.cover h1 { color: #fff; font-size: 48pt; } .cover .lg { font: 400 64pt 'DM Serif Display', serif; letter-spacing: 6px; } .cover .lg span { color: #7cc4ff; } .cover .bar { width: 140px; height: 5px; background: #ffd27c; border-radius: 3px; margin: 10px 0 18px; }
.cover p { font-size: 13pt; color: #c9d6e6; max-width: 140mm; } .cover .ic { display: flex; gap: 10px; margin-top: 26px; } .cover .ic img { width: 46px; height: 46px; border-radius: 50%; }
.cover .v { margin-top: 30px; font-size: 10pt; color: #9fb3c8; }
.toc li { margin: 3px 0; }
.flow { display: flex; align-items: stretch; gap: 4px; margin: 8px 0 10px; } .flow .box { flex: 1; border: 1.5px solid #c9d6e6; background: #f4f8fc; border-radius: 10px; padding: 7px 6px; text-align: center; display: flex; flex-direction: column; gap: 2px; font-size: 9pt; }
.flow .box b { font-size: 9.5pt; color: #1B2E4B; } .flow .box span { color: #5b6878; font-size: 8pt; line-height: 1.25; } .flow .bi { font-size: 16pt; line-height: 1.1; }
.flow .arr { display: flex; align-items: center; color: #E8723A; font-size: 15pt; } .flow.b .box { background: #fff7ef; border-color: #f2c9a8; } .flow.small .box { padding: 4px; } .flow.small .bi { font-size: 13pt; }
.tree { display: flex; align-items: center; gap: 10px; margin: 6px 0; } .tcol { display: flex; flex-direction: column; align-items: center; gap: 2px; width: 52mm; } .tcol.wide { flex: 1; width: auto; align-items: stretch; }
.tb { border-radius: 10px; padding: 7px 10px; text-align: center; font-size: 9.5pt; width: 100%; } .lv1 { background: #1B2E4B; color: #fff; } .lv2 { background: #2E6DA4; color: #fff; } .lv3 { background: #e6eef7; } .dos { background: #E8723A; color: #fff; }
.tdown { color: #E8723A; font-size: 10pt; } .tside { color: #E8723A; font-size: 20pt; }
.cols { display: flex; gap: 10px; margin: 8px 0; } .cols figure { flex: 1; } figure { margin: 0; } figure img { width: 100%; border-radius: 8px; border: 1px solid #d5dce6; display: block; }
figcaption { font-size: 8.5pt; color: #5b6878; margin-top: 3px; } figure.mid { width: 70%; margin: 8px auto; } .cols.three { justify-content: center; } figure.phone { flex: 0 0 52mm; }
.pdfp { display: flex; flex-wrap: wrap; gap: 6px; } .pdfp img { width: calc(50% - 3px); } .pdfp figcaption { width: 100%; }
.note { background: #eef5fc; border-left: 4px solid #2E6DA4; padding: 6px 10px; border-radius: 6px; font-size: 9.5pt; } .warn { background: #fff4e5; border-left: 4px solid #E8723A; padding: 6px 10px; border-radius: 6px; font-size: 9.5pt; }
table.menu, table.faq { width: 100%; border-collapse: collapse; font-size: 9.3pt; margin: 6px 0; } table.menu td, table.faq td, table.faq th { border-bottom: 1px solid #e3e8ef; padding: 4px 6px; vertical-align: top; text-align: left; }
table.menu td:first-child { width: 48mm; font-weight: 700; white-space: nowrap; } table.menu img, .ii { width: 16px; height: 16px; border-radius: 50%; vertical-align: -3px; } table.faq th { background: #f1f4f8; } table.faq td:first-child { width: 55mm; font-weight: 700; }
.dot { display: inline-block; width: 10px; height: 10px; border-radius: 50%; vertical-align: -1px; } .dot.r { background: #ff4d4f; } .dot.y { background: #fcc419; } .dot.g { background: #40c057; }
ul { margin: 6px 0; padding-left: 18px; } code { background: #f1f4f8; padding: 0 4px; border-radius: 4px; font-size: 9pt; }
</style></head><body>
<div class="cover"><div class="lg">L<span>G</span>R</div><div class="bar"></div><h1>Lux Gestion Résidences</h1><p>Manuel d’utilisation — devis, rapports, factures, photos de réparation et prises en charge des assurances, pour les syndics, gérances et résidences.</p>
<div class="ic">${['docs', 'res', 'dos', 'ass', 'cli', 'recap', 'stats'].map((k) => `<img src="${ico(k)}">`).join('')}</div><div class="v">Version du logiciel v${V} · captures avec des données d’exemple inventées</div></div>
<section><h2>Sommaire</h2><ol class="toc">${S.map((s) => `<li>${s.title.replace(/^\d+\.\s*/, '')}</li>`).join('')}</ol></section>
${S.map((s) => `<section><h2><img src="${ico(s.logo)}">${s.title}</h2>${s.body}</section>`).join('')}
</body></html>`;
const TMP = (await import('node:os')).tmpdir() + '/manuel-lgr-fr.html'; writeFileSync(TMP, html);
const b = await chromium.launch(); const p = await b.newPage();
await p.goto('file://' + TMP); await p.waitForTimeout(800);
await p.pdf({ path: D + 'manuel-lgr-fr.pdf', format: 'A4', printBackground: true, displayHeaderFooter: true, headerTemplate: '<span></span>', footerTemplate: `<div style="font-size:7.5pt;color:#888;width:100%;padding:0 14mm;display:flex;justify-content:space-between"><span>LGR · Lux Gestion Résidences · manuel v${V}</span><span>Page <span class="pageNumber"></span> / <span class="totalPages"></span></span></div>`, margin: { top: '14mm', bottom: '16mm', left: '14mm', right: '14mm' } });
await b.close(); console.log('ok');
