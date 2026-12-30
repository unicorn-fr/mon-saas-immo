# CLAUDE.md : Bailio

> Depuis décembre 2026, Bailio est le **logiciel de vente des agents immobiliers** : une vente, de l'estimation à l'acte. Il remplace le produit de gestion locative (code dans l'historique git, commit `6fcf991`). Décisions en attente : `PLAN.md`.
> Accès **sans mot de passe pour l'instant** (choix d'Enzo) : un clic ouvre un espace privé, lié à ce navigateur.

## Stack

| Couche | Techno |
|---|---|
| Client | React 19, Vite 7, TypeScript strict, React Router 7 (`client/`) |
| Style | Classes de `src/styles.css`, variables CSS posées depuis `BAI` (`constants/bailio-tokens.ts`) |
| API | Express 5 + TypeScript (ESM), Zod 4 (`server/`) |
| Base | Prisma 6 + PostgreSQL, migrations versionnées |
| PDF | `@react-pdf/renderer`, côté serveur (`server/src/pdf/agency.tsx`) |
| Emails | SMTP du Service Mail Infomaniak (`lib/email.ts`), sinon dans les logs |
| Hébergement | VPS Infomaniak (`deploy/vps`) : Caddy sert le site sur bailio.fr et relaie `/api` ; PostgreSQL non exposée. `main` vert en CI → branche `production` → le serveur se met à jour toutes les 5 minutes. Version : `https://bailio.fr/health` |

## Où est quoi

- `client/src/pages/agence/` : `shell.tsx` (barre, « Ajouter », tiroir « Raccourcis », fenêtres), `lists.tsx` (accueil, ventes, biens, clients, prospects, compromis, agenda, carte, statistiques), `deal.tsx` (un dossier et ses rubriques), `people.tsx` (client, prospect), `settings.tsx`, `public.tsx` (entrée, connexion, annonce, ancien compte), `fields.ts` (champs des fiches), `ui.tsx` (composants), `types.ts`.
- `server/src/domain/agency.ts` (testé) : statuts, honoraires, mandat, délais, prêt, plus-value, correspondance biens et acquéreurs, vigilance. `routes/agency.ts` : toute l'API `/agence`. `services/agency.ts` : espace, numérotation, emails, tâche quotidienne. `services/agencyDocs.ts` : contenu des documents. `services/agencyExample.ts` : dossier d'exemple. `services/dvf.ts` : ventes réelles (fichier public).
- Tables `Agency*` (`schema.prisma`). Toute requête est filtrée par `agencyId` : une agence ne voit jamais les données d'une autre (testé dans `e2e/tests/02-public.test.mjs`).
- Ancien produit : tables gardées, comptes accessibles par lien email sur `/compte` (documents, export, suppression). Plus aucun email de location ; seuls les effacements promis tournent encore (`services/retention.ts`). Les fichiers `pdf/contract.tsx`, `domain/rules.ts`, etc. ne servent qu'à rouvrir ces documents.

## Accès

- `POST /agence/open` crée l'espace (`example: true` pour l'exemple). L'email, confirmé par un lien, est exigé pour écrire aux clients, publier une annonce ou inviter, et pour retrouver l'espace ailleurs. Les espaces d'essai abandonnés sont effacés par la tâche quotidienne.
- Tant que le conseiller n'a pas écrit son nom (« Vous »), les documents et messages sont signés par l'agence (`signer`).

## Design « Le fil de la vente » (`docs/design/direction-artistique.md`)

- Couleurs par `BAI` seulement : fond gris-vert, feuilles blanches, sapin pour la navigation, cuivre pour l'action principale et le fil. Aucune valeur hexadécimale dans les composants.
- Un seul bouton plein cuivre par écran. Le rouge ne sert qu'aux erreurs.
- Téléphone et ordinateur ; WCAG 2.1 AA (axe-core sur tous les écrans, test 03) : champs avec intitulé, texte à 4,5:1.
- Tout envoi d'email passe par « Envoyer … ? » (`useConfirm`). Erreurs par `toast.error`.
- Fenêtres (`Modal`) rendues à la racine du document : jamais un formulaire dans un formulaire.

## Rédaction

Français, on **vouvoie**, phrases courtes, pas de jargon technique, peu de texte.

## Règles de droit

- Sources et points non vérifiés : `docs/legal/agence-transaction.md`. Jamais une règle de mémoire ; toute règle codée a un test dans `domain/agency.test.ts`.
- Mandat et compromis portent « à faire relire » tant que l'agence ne les a pas déclarés relus.
- Pages légales (`pages/legal/Legal.tsx`) : tout nouveau prestataire ou nouvelle donnée met à jour `/confidentialite` et `UPDATED`. Aucun cookie ni traceur.
- Exemples, tests et captures : données inventées, jamais un vrai client.

## Base de données

- Montants en **centimes** (`Int`).
- Nouvelle colonne ou table : `npm --prefix server run db:migrate -- --name <nom>`, migration commitée. **Jamais** de `db push --accept-data-loss`.
- Supprimer une colonne ou une table : seulement après accord explicite.

## Patterns

```ts
res.json({ success: true, data })
throw new HttpError(404, 'Dossier introuvable.')   // message en français, affiché tel quel
const deals = await api<Deal[]>('/agence/deals')   // client
```

## Commandes

```bash
npm run install:all
npm run dev            # API :5000 + site :5173
npm run typecheck
npm test
npm run build
npm --prefix e2e test  # voir e2e/README.md
```
