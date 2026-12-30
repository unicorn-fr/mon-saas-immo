# Bailio

Le logiciel des agents immobiliers : une vente, de l'estimation à l'acte.
On entre sans mot de passe ; un email n'est demandé que pour écrire aux clients, publier une annonce ou inviter un collègue.

## Démarrer en local

Prérequis : Node 22.23.4 ou plus récent (correctif de sécurité Node2Shell), PostgreSQL. `poppler-utils` pour les tests.

```bash
npm run install:all                        # installe server/ et client/ (un package-lock.json chacun)
cp server/.env.example server/.env        # renseigner DATABASE_URL
npm --prefix server run db:migrate         # crée les tables
npm run dev                                # API sur :5000, site sur :5173
```

Sans `SMTP_HOST`, `SMTP_USER` et `SMTP_PASS`, les emails s'affichent dans le terminal de l'API.

## Structure

```
client/   site et application (React 19, Vite, TypeScript)
server/   API (Express 5, Prisma, PostgreSQL, React-PDF)
deploy/   hébergement sur un VPS : API + base + HTTPS, mise à jour automatique (deploy/vps)
e2e/      parcours complets dans un navigateur (Playwright)
docs/     règles de droit, conception, stratégie
```

## Parcours

| Route | Écran |
|---|---|
| `/` | Accueil : « Ouvrir mon espace » ou « Voir avec un exemple » |
| `/agence` | Journée : priorités, visites, derniers biens et prospects |
| `/agence/ventes`, `/agence/ventes/:id/:page` | Dossiers de vente et leurs rubriques |
| `/agence/biens`, `/agence/carte` | Stock en liste, en photos, sur la carte |
| `/agence/clients`, `/agence/prospects`, `/agence/agenda` | Clients, demandes entrantes, rendez-vous |
| `/agence/compromis`, `/agence/statistiques`, `/agence/reglages` | Suivi des compromis, chiffres, agence, barème, équipe, trames |
| `/annonce/:code` | Annonce publique d'un bien |
| `/connexion` | Lien de connexion par email |
| `/compte` | Anciens comptes (location) : documents, export, suppression |

## Variables d'environnement

**API (`server/.env`)** — voir `server/.env.example` :
`DATABASE_URL`, `CLIENT_URL` (URL publique du site, utilisée dans les emails ; `FRONTEND_URL` accepté), `CORS_ORIGINS` (`CORS_ORIGIN` accepté),
emails par SMTP, Service Mail Infomaniak en ligne (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`), `EMAIL_FROM`,
https://bailio.eu, https://www.bailio.eu, https://bailio.fr et https://www.bailio.fr sont toujours autorisés.

**Site** : `VITE_SITE_URL` (adresse publique, `https://bailio.fr` par défaut). L'API est toujours appelée sur `/api`, même adresse que le site : relayée par Caddy sur le VPS, par Vite en local.

## Déploiement

- **Tout sur un seul serveur** : VPS Infomaniak (Genève) avec Docker, voir [`deploy/vps/README.md`](deploy/vps/README.md). Caddy sert le site sur https://bailio.fr (www.bailio.fr, bailio.eu et www.bailio.eu y redirigent), relaie `/api` vers l'API et assure le HTTPS ; l'API reste joignable sur https://api.bailio.eu ; la base n'est pas exposée. Emails : Service Mail Infomaniak de bailio.fr. À chaque push sur `main`, GitHub Actions vérifie tout (types, tests, construction, parcours dans un navigateur) puis avance la branche `production` ; le serveur suit cette branche et se met à jour seul toutes les 5 minutes ; la version en ligne est affichée par https://bailio.fr/health. Au démarrage, `prisma migrate deploy` applique les migrations versionnées (jamais de suppression automatique de données).
- Une tâche quotidienne (8 h, heure de Paris) envoie les comptes rendus au vendeur programmés, efface les espaces d'essai abandonnés et les données arrivées à leur terme.
