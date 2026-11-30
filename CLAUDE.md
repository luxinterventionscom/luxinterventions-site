# CLAUDE.md — note di lavoro del progetto

Memoria di lavoro per chi (persona o assistente) riprende il progetto.
**Niente nomi di persone reali, niente dati veri, niente chiavi o password in questo file.**

## Regole con il titolare
- Rispondere **in italiano**, diretto e sincero, da fratello. Non correggere la sua ortografia.
- **Domanda → si risponde e si aspetta «VAI»** prima di cambiare il codice. Un'istruzione chiara («fai…», «togli…») vale come VAI.
- **Il sito pubblico luxinterventions.com resta in francese**: si cambia solo col VAI del titolare.
- **Mai inventare** fatture, prezzi, dati, cifre legali. Niente IBAN o dati bancari nel progetto (è pubblico).
- **Mai chiedere né scrivere** password, chiavi, token: le chiavi le mette il titolare direttamente in Cloudflare.
- **I dati veri non si perdono**: ogni modifica aggiunge, non cancella. Prima di operazioni rischiose: sauvegarde chiffrée.
- Nessun identificativo di modello nei commit o nelle PR.
- **Modalità risparmio**: risposte corte, foto di controllo solo se servono, solo il test della parte toccata.

## Cosa c'è nel progetto (4 cose, devono funzionare sempre)
1. **Il sito** luxinterventions.com (`index.html`, `mentions-legales.html`, `confidentialite.html`, `locataires-nobis.html`, `assets/`), in francese.
2. **App LuxInterventions** (`app.html`, `app/`, `app-sw.js`, `app.webmanifest`): demande d'intervention / devis senza account, dati solo sul telefono;
   foto e firme via `PUT /api/upload/<id>/<1|2|3>`. Lingue FR·EN·DE (`app/i18n.js`). Manuale: `guides/app-luxinterventions/` (bottone «📄 Mode d'emploi» del sito).
   Versione: `?v=` in app.html + `CACHE`/SHELL in app-sw.js + testo della versione in «Moi».
3. **CENTRAL-OGL** · Organisation et gestion des locataires (ARES Invest s.a. / Nobis s.à r.l.):
   - centrale `/central-ogl/?<numero>` (`ares/app.js`, `ares/*.js`, traduzioni `ares/i18n/<lingua>.js`, chiave = testo francese);
     vecchi indirizzi `/centralgerances/?…`, `/centralluxintervention/?…`, `locataires.html?t=` portano lì (pagine da tenere uguali);
   - app dei locatari `/centrallocataires.html` (`espace.js`, `espace-sw.js`; vecchi `espace.html`, `locataire.html`, `inquilini.html`);
   - clé de secours: le due metà A e B restano al cliente.
   - Versione (stessa cifra ovunque): `VERSION` in `ares/app.js`, `?v=` in `locataires.html`, `central-ogl/index.html`, `centralgerances/index.html`,
     `centralluxintervention/index.html`, `CACHE` in `locataires-sw.js`; app locatari: `CACHE` in `espace-sw.js`.
   - Un file nuovo in `ares/` usato da un'app va aggiunto alla `SHELL` del suo service worker.
4. **LGR · Lux Gestion Résidences** (`/LGR-residences/`): devis, rapports et factures per syndic/gérance/agence e résidence; ricerca, anteprima 3000 px
   con lente, dossier Dev.→Rap.→Fac., riepiloghi Excel/PDF, 3 temi (Bleu nuit & Verre per difetto), FR·EN·DE·IT, coffre cifrato sincronizzato.
   File: `app.js` (interfaccia), `core.js` (coffre + sync), `viewer.js`, `i18n.js`, `sw.js`, `vendor/` (pdf.js, Apache-2.0).
   Versione: `VERSION` in app.js + `?v=` in index.html + `CACHE`/SHELL in sw.js. Un solo coffre (scelta A).
   🔍 **La lente d'ingrandimento sull'anteprima (al passaggio del mouse) NON si toglie mai** (richiesta del titolare).

Indirizzi: vedi `LIENS.md`. Tutti i dati delle app sono **cifrati** nel browser: il server vede solo byte illeggibili.

## Worker Cloudflare
- File: `cloudflare-worker/hit-counter.js` (vedi `cloudflare-worker/README.md`). **Lo pubblica il titolare a mano.**
- Dopo ogni modifica del Worker: dare il link al file su GitHub con il **numero di righe** e dire che va ripubblicato.
- Le app vengono pubblicate subito, il Worker dopo: **ogni cambio deve funzionare anche con il Worker vecchio**.
- Segreti: `LGR_SETUP_CODE` (prima attivazione della sync di LGR), `DEEPL_KEY` facoltativo (traduzione dei messaggi).

## Flusso git
- Ramo di lavoro → push → `main` con `merge --no-ff` → push → il ramo di lavoro torna allineato (`merge --ff-only main`).
- Ad ogni modifica aumentare la versione dell'app toccata (vedi sopra).

## Prove automatiche
- In `guides/manuel/` (Playwright + Worker simulato): `WORKER_MJS=<copia di hit-counter.js come .mjs> node lgr-test.mjs`
  (anche `lgr-oldworker-test.mjs`); app LuxInterventions: `luxapp-test.cjs`. **Un test alla volta** (porta 8765).

## In attesa
- LGR: secondo accesso (segretaria), e-mail in entrata (fase 2) — solo se lo chiede il titolare.
- Manuale LGR: `guides/lgr/manual-lgr.mjs` → `manuel-lgr-fr.pdf` (bottone in Réglages); le foto in `guides/lgr/shots/` vengono da `lgr-test.mjs`. Rifarlo quando LGR cambia molto.
- App LuxInterventions: il PDF della fattura quando il cliente firma (dati della società e banca li dà il titolare, non scriverli qui).
