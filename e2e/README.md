# Parcours de bout en bout (Playwright)

Ces tests ouvrent un vrai navigateur et utilisent Bailio comme un agent immobilier :

- `01-vente` : une vente entière, de l'ouverture sans mot de passe à l'acte signé ;
- `02-public` : pages publiques, anciennes adresses, anciens comptes, équipe et cloisonnement entre agences ;
- `03-ecrans` : chaque écran sur ordinateur et téléphone (erreurs, débordement, accessibilité) ; `E2E_SHOTS=1` enregistre les captures ;
- `04-a-cote` : sans suite, reprise, compromis annulé, prêt, plus-value, courriers.

Ils tournent **en local**, sur une base de test : ils créent des espaces et des dossiers fictifs.

## Lancer

```bash
# 1. Une base PostgreSQL de test (DATABASE_URL dans server/.env), puis :
npm --prefix server run db:migrate

# 2. L'API, sans service d'email : les emails (liens, codes) sont écrits dans son journal
npm --prefix server run dev > /tmp/bailio-api.log 2>&1 &

# 3. Le site
npm --prefix client run dev &

# 4. Les parcours (la première fois : npx --prefix e2e playwright install chromium)
npm --prefix e2e test
```

Variables utiles : `E2E_BASE` (site, `http://localhost:5173`), `E2E_API` (`http://localhost:5000/api`),
`E2E_API_LOG` (journal de l'API, `/tmp/bailio-api.log`), `CHROMIUM_PATH` (navigateur déjà installé).
Lancez l’API avec `RATE_LIMIT_SCALE=20` : les parcours créent beaucoup d'espaces depuis la même adresse (sans effet en production).

Les captures d'écran sont écrites dans `e2e/captures/` (ignoré par git).
