# LAFF – Backend

API de la plateforme de livraison collaborative LAFF (Dakar et banlieue).

## Stack

NestJS, TypeScript, PostgreSQL 17 (Docker), Prisma 7, JWT, Argon2, Cloudinary, Swagger, pnpm.

## Prérequis

- Node.js 22 ou plus récent
- pnpm
- Docker
- Un compte Cloudinary

## Installation

Créer un fichier `.env` à la racine :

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

# Envoi d'e-mails (Gmail : utiliser un mot de passe d'application)
MAIL_HOST=smtp.gmail.com
MAIL_PORT=465
MAIL_USER=
MAIL_PASSWORD=

# Part de LAFF sur les frais de livraison (%)
LAFF_COMMISSION_PERCENT=20
```

Générer un secret JWT :

```bash
node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"
```

Puis :

```bash
pnpm install
pnpm db:up
pnpm prisma:deploy
pnpm prisma:generate
pnpm start:dev
```

- API : http://localhost:3000/api/v1
- Swagger : http://localhost:3000/api/docs

Administrateur en local : inscrire un compte, puis passer son rôle à `ADMIN` avec `pnpm prisma:studio`.

## Scripts

| Commande | Rôle |
|---|---|
| `pnpm start:dev` | Serveur en développement |
| `pnpm build` | Compilation |
| `pnpm test` | Tests |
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
├── common/          # filtre, intercepteur, décorateurs partagés
├── prisma/          # connexion à la base
├── integrations/    # Cloudinary
└── modules/
    ├── auth/          ├── pricing/
    ├── users/         ├── deliveries/
    ├── shops/         ├── assignments/
    ├── couriers/      ├── verification/
    ├── companies/     └── stats/
```

Flux : **contrôleur → service → repository → Prisma**.

- Pas de logique métier dans les contrôleurs.
- Seuls les repositories accèdent aux données. Le module `stats` lit plusieurs tables, sans rien modifier.
- On vérifie le rôle et aussi la propriété de la ressource.

## Format des réponses

```json
{ "success": true, "statusCode": 200, "data": {}, "meta": {} }
```

```json
{
  "success": false,
  "statusCode": 400,
  "error": { "code": "BAD_REQUEST", "message": "Données invalides", "details": [] },
  "path": "/api/v1/...",
  "timestamp": "..."
}
```

`meta` : listes paginées. `details` : erreurs de validation. Les réponses `204` n'ont pas de corps.

## Notifications par e-mail

Les services n'envoient pas d'e-mail eux-mêmes : ils émettent un événement (`src/common/events`), et le module `notifications` choisit les destinataires et le modèle de message.

```
service métier --événement--> NotificationsListener --> NotificationsService --> MailService
                                                          (destinataires)         (templates)
```

- Modèles : `src/integrations/messaging/templates/` (fonctions pures, texte et HTML, valeurs échappées).
- Seules les adresses **vérifiées** reçoivent des notifications. Le destinataire du colis (adresse saisie par le commerçant) fait exception.
- Un échec d'envoi est journalisé et ne bloque jamais l'opération métier. Il n'y a pas de nouvelle tentative.
- Gmail est limité à 500 destinataires par jour (environ 10 e-mails par livraison). Pour changer de canal (SMS, WhatsApp), ajouter un service dans `integrations/messaging/` et l'appeler depuis `NotificationsService`.

| Événement | Destinataires |
|---|---|
| Livraison confirmée | Administrateurs ; destinataire (code de réception) |
| Proposition de mission | Livreur ou entreprise concernés |
| Livreur affecté | Boutique, destinataire, livreur |
| Colis collecté | Boutique |
| En cours, livrée | Boutique, destinataire |
| Incident | Administrateurs, boutique |
| Annulation | Boutique, destinataire, livreur |
| Décision sur un partenaire | Le partenaire |
| Document remplacé par un partenaire validé | Administrateurs |

## Sécurité

- Routes protégées par défaut ; `@Public()` ouvre une route, `@Roles()` la restreint.
- Jeton d'accès : 15 minutes. Jeton de renouvellement : 30 jours, usage unique.
- Documents de vérification privés, consultés par liens temporaires.

## Routes (préfixe `/api/v1`)

| Domaine | Routes |
|---|---|
| Auth | `/auth/register`, `/login`, `/refresh`, `/logout`, `/me` |
| Mot de passe et e-mail | `/auth/password/forgot`, `/auth/password/reset`, `/auth/email/send-code`, `/auth/email/verify` |
| Profil | `/users/me`, `/users/me/avatar` |
| Boutiques | `/shops`, `/shops/:shopId`, `/logo`, `/members`, `/pickup-points` |
| Livraisons | `/shops/:shopId/deliveries`, `/:id/confirm`, `/:id/cancel` |
| Livreurs | `/couriers/me`, `/invitations`, `/company`, `/zones`, `/proposals`, `/missions` |
| Suivi livreur | `/couriers/me/missions/:id/status`, `/incident` |
| Historique et revenus | `/couriers/me/history`, `/couriers/me/earnings?from=&to=` |
| Entreprises | `/companies`, `/:companyId/logo`, `/zones`, `/invitations`, `/couriers`, `/proposals`, `/deliveries` |
| Tarifs | `/zones`, `/pricing/quote` |
| Vérification | `/verification/:targetType/:targetId/documents` |
| Administration | `/admin/users`, `/admin/verification`, `/admin/zones`, `/admin/tariffs`, `/admin/deliveries`, `/admin/assignments`, `/admin/stats` |
| Suivi destinataire | `/tracking/:token` (public, par lien de suivi) |
| Espace client | `/clients/me/deliveries`, `/:id`, `/:id/slot` |

## Cycle d'une livraison

`NEW` → `CONFIRMED` → `ASSIGNED` → `PICKED_UP` → `IN_TRANSIT` → `DELIVERED`

`CANCELLED` et `INCIDENT` sont possibles selon l'étape. L'administrateur traite les incidents.

## Avancement

### Phase 1 – MVP
- [x] Configuration, authentification, rôles
- [x] Boutiques, livreurs, entreprises
- [x] Vérification des partenaires
- [x] Zones et tarification
- [x] Livraisons, attribution, suivi
- [x] Administration et indicateurs

### À compléter avant la mise en ligne
- [x] Encaissement en espèces (payé par la boutique à la collecte, ou par le destinataire à la remise)
- [x] Confirmation de réception par code à 4 chiffres (5 essais maximum)
- [ ] Statistiques et disponibilités d'équipe pour les entreprises
- [ ] Fonctionnalités du profil client
- [ ] Journalisation des opérations sensibles
- [ ] Tests des permissions et des parcours
- [ ] Sauvegardes et déploiement

### Ensuite
- [ ] Phase 2 : créneaux configurables, regroupement, tournées
- [ ] Phase 3 : optimisation, notifications, paiements, API marketplaces
- [ ] Phase 4 : extension géographique, applications mobiles