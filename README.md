# LAFF – Backend

API de la plateforme de livraison collaborative LAFF (Dakar et banlieue).

## Stack

NestJS, TypeScript, PostgreSQL 17 (Docker), Prisma 7, JWT, Argon2, Cloudinary, Swagger, pnpm.

## Prérequis

- Node.js 22 ou plus récent
- pnpm
- Docker

## Installation

```bash
pnpm install
pnpm db:up
pnpm prisma:deploy
pnpm prisma:generate
pnpm start:dev
```

Avant de lancer ces commandes, créer un fichier `.env` à la racine :

```env
NODE_ENV=development
PORT=3000
FRONTEND_URL=http://localhost:3001

DATABASE_URL="postgresql://postgres:laff@localhost:5433/laff?schema=public"

# 32 caractères minimum
JWT_ACCESS_SECRET=

CLOUDINARY_CLOUD_NAME=
CLOUDINARY_API_KEY=
CLOUDINARY_API_SECRET=
```

Générer un secret JWT :

```bash
node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"
```

- API : http://localhost:3000/api/v1
- Documentation Swagger : http://localhost:3000/api/docs

## Scripts

| Commande | Rôle |
|---|---|
| `pnpm start:dev` | Serveur en mode développement |
| `pnpm build` | Compilation |
| `pnpm db:up` / `pnpm db:down` | Démarrer / arrêter PostgreSQL |
| `pnpm prisma:migrate --name xxx` | Créer et appliquer une migration |
| `pnpm prisma:generate` | Régénérer le client Prisma |
| `pnpm prisma:deploy` | Appliquer les migrations existantes |
| `pnpm prisma:status` | État des migrations |
| `pnpm prisma:studio` | Explorer les données |
| `pnpm prisma:push` | Essai de schéma sans migration (local) |
| `pnpm prisma:reset` | Réinitialiser la base (efface les données, local uniquement) |
| `pnpm prisma:format` / `pnpm prisma:validate` | Formater / vérifier le schéma |

Après toute modification du schéma : `prisma:migrate`, puis `prisma:generate`.

## Architecture

Monolithe modulaire.

```
src/
├── config/          # validation de l'environnement
├── common/          # code technique partagé
├── prisma/          # connexion à la base
├── integrations/    # services externes (Cloudinary)
└── modules/         # métier (auth, users, shops)
```

Flux : **contrôleur → service → repository → Prisma**.

- Les contrôleurs ne contiennent pas de logique métier.
- Les services contiennent les règles métier.
- Seuls les repositories accèdent aux données (un repository par type de données).
- Un module utilise un autre module uniquement via ce qu'il exporte.
- On vérifie le rôle et aussi la propriété de la ressource.
- `passwordHash` et les identifiants internes ne sont jamais renvoyés.

## Format des réponses

Succès (`meta` uniquement pour les listes paginées) :

```json
{ "success": true, "statusCode": 200, "data": {}, "meta": {} }
```

Erreur (`details` uniquement pour les erreurs de validation) :

```json
{
  "success": false,
  "statusCode": 400,
  "error": { "code": "BAD_REQUEST", "message": "Données invalides", "details": [] },
  "path": "/api/v1/auth/register",
  "timestamp": "2026-12-14T18:51:00.000Z"
}
```

Les réponses `204` n'ont pas de corps.

## Sécurité

- Toutes les routes sont protégées par défaut ; `@Public()` ouvre une route.
- `@Roles()` restreint une route à certains rôles.
- Jeton d'accès : 15 minutes. Jeton de renouvellement : 30 jours, à usage unique.
- Le rôle `ADMIN` ne peut pas être choisi à l'inscription.

## Routes principales (préfixe `/api/v1`)

| Domaine | Routes |
|---|---|
| Auth | `POST /auth/register`, `/login`, `/refresh`, `/logout`, `GET /auth/me` |
| Profil | `PATCH /users/me`, `PUT /users/me/avatar` |
| Boutiques | `/shops`, `/shops/:shopId`, `/logo`, `/members`, `/pickup-points` |
| Livreurs | `/couriers/me`, `/couriers/me/invitations`, `/couriers/me/company` |
| Entreprises | `/companies`, `/companies/:companyId`, `/logo`, `/invitations`, `/couriers` |

Une entreprise invite un livreur ; le rattachement n'a lieu que s'il accepte.

## Avancement

- [x] Configuration de base
- [x] Authentification et rôles
- [x] Profil et avatar
- [x] Format de réponse commun
- [x] Partenaires : boutiques
- [x] Partenaires : livreurs, entreprises
- [ ] Vérification des partenaires
- [ ] Zones et tarification
- [ ] Livraisons
- [ ] Attribution des missions
- [ ] Suivi et administration
- [ ] Phase 2 : créneaux, regroupement, tournées
- [ ] Phase 3 : optimisation, notifications, paiements, API marketplaces