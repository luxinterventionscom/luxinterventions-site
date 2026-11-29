# Worker Cloudflare — `hit-counter.js`

Un seul Worker pour le site et les trois applications :

1. **Site** : compteur des ouvertures de page (`/api/hits`).
2. **App LuxInterventions** : photos et signatures (`/api/upload/…`, `/photos/…`).
3. **CENTRAL-OGL** : coffre chiffré de la centrale (`/api/ares/t/<numéro>/…`), app des locataires (`/api/esp/…`, `/api/esp-code`, `/api/board/…`, `/api/pub/…`), traduction des messages (`/api/tr`), actualités (`/api/news`, `/ticker`), notifications.
4. **LGR · Lux Gestion Résidences** : coffre chiffré à part (`/api/lgr/…`).

Toutes les données des applications sont chiffrées dans le navigateur : le Worker ne garde que des octets illisibles.

## Liaisons (Bindings)

| Nom | Type | Rôle |
|---|---|---|
| `HITS` | KV | compteur, limites d'essais |
| `PHOTOS` | R2 | photos, coffres chiffrés, fichiers |
| `DB` | D1 | abonnements aux notifications |

## Secrets

| Nom | Rôle |
|---|---|
| `LGR_SETUP_CODE` | première activation de la synchronisation de LGR (une seule fois) |
| `DEEPL_KEY` | facultatif : traduction des messages par DeepL (sinon traducteur gratuit) |

## Mettre à jour

Cloudflare → Workers & Pages → le Worker → **Edit code** → tout remplacer par le contenu de `hit-counter.js` → **Deploy**.
