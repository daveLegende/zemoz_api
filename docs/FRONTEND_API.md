# Documentation API frontend

Ce document décrit les routes actuellement implémentées pour le super-admin,
les organisations et les comptes utilisateurs. Il reflète le code présent dans
le dépôt ; une route mentionnée comme « à confirmer » ne doit pas être supposée
disponible côté frontend.

## Base et conventions

- Base URL locale par défaut : `http://localhost:3333/api/v1`
- Swagger : `http://localhost:3333/doc`
- Les routes protégées utilisent `Authorization: Bearer <accessToken>`.
- Les requêtes JSON utilisent `Content-Type: application/json`.
- Les réponses et erreurs NestJS utilisent les codes HTTP habituels (400,
  401, 403, 404, 409). Le contenu d'erreur est celui du filtre global.
- Les dates sont envoyées au format ISO 8601.
- Les DTO passés dans les routes sont soumis au `ValidationPipe` global
  (`transform: true`, `whitelist: true`).
- Les rôles de plateforme sont `USER`, `ORGANIZER`, `SUPER_ADMIN`.
- Les rôles d'organisation sont `OWNER`, `ADMIN`, `MANAGER`, `STAFF`.
- Plusieurs anciennes routes de gestion des équipes/joueurs ne déclarent pas
  `AccountGuard` sur les lectures. Le frontend ne doit pas en déduire une
  politique d'accès uniforme à ces routes.

## Résumé des accès

| Parcours | Qui peut l'appeler |
|---|---|
| Authentification, profil du compte, équipes du compte | Public pour auth ; access token pour le profil et les équipes |
| Administration des demandes, doublons et comptes | `SUPER_ADMIN` pour `/admin/*`; `SUPER_ADMIN` et `ORGANIZER` pour plusieurs routes gardées seulement par `AdminGuard` |
| Gestion de l'organisation | Membres actifs de l'organisation ; certaines opérations exigent `OWNER`/`ADMIN` |
| Création publique d'une demande d'inscription | Public, limitée à 5 requêtes/minute |
| Lookup d'une licence | Public, limitée à 5 requêtes/minute |
| Participation et transferts | Access token ; le service vérifie le staff de l'équipe ou l'organisateur du tournoi |

> Important : `AdminGuard` accepte actuellement `SUPER_ADMIN` **et**
> `ORGANIZER`. Les routes `/account`, `/accounts`, `/admins`, `/account/:id`,
> `/accounts/:id`, `GET /organizations` et plusieurs anciennes routes
> d'écriture ne sont donc pas réservées au seul super-admin.

## Headers communs

Pour une route nécessitant une session :

```http
Authorization: Bearer eyJ...
Accept: application/json
Content-Type: application/json
```

Les routes de soumission publique et de lookup n'exigent pas de token. L'en-tête
`x-organization-id` est supporté par certains guards si l'organisation n'est
pas fournie dans le chemin ; les routes documentées ci-dessous prennent
généralement l'identifiant dans le chemin.

---

## Authentification et compte utilisateur

### Créer un compte

`POST /account/auth/register` — public.

```json
{
  "firstname": "Ada",
  "lastname": "Ndiaye",
  "email": "ada@example.com",
  "phone": "+221770000000",
  "password": "mot-de-passe",
  "sex": "FEMALE",
  "country": "SN"
}
```

DTO `RegisterAccountDTO` : `firstname`, `lastname`, `phone`, `password`
obligatoires (chaînes) ; `email` optionnel et validé comme email ; `sex`
optionnel (`MALE`, `FEMALE`, `OTHER`) ; `country` optionnel.

Réponse : compte public sans mot de passe ; le rôle initial est `USER`, le
solde est initialisé à zéro et le compte est activé. Un téléphone ou email déjà
utilisé renvoie `409`.

### Se connecter

`POST /account/auth/login` — public.

```json
{
  "identifier": "+221770000000",
  "password": "mot-de-passe"
}
```

`identifier` (email ou téléphone) est accepté ; les champs `email` ou `phone`
peuvent être utilisés à la place. `password` est obligatoire.

Réponse :

```json
{
  "accessToken": "<JWT>",
  "refreshToken": "<JWT>",
  "account": {
    "id": "<uuid>",
    "firstname": "Ada",
    "lastname": "Ndiaye",
    "email": "ada@example.com",
    "phone": "+221770000000",
    "solde": 0,
    "sex": "FEMALE",
    "country": "SN",
    "isActivated": true,
    "avatar": null,
    "platformRole": "USER",
    "createdAt": "2026-10-16T10:00:00.000Z",
    "updatedAt": "2026-10-16T10:00:00.000Z"
  }
}
```

Le frontend envoie `accessToken` dans l'en-tête Bearer. Les durées actuelles
sont 10 jours pour l'access token et 30 jours pour le refresh token. Le champ
`password` est exclu de l'objet `account`.

### Renouveler les tokens

`POST /account/auth/refresh_token` — public.

```json
{ "refresh_token": "<refreshToken>" }
```

Réponse : `{ "accessToken": "...", "refreshToken": "..." }`.

### OTP

- `POST /account/auth/sendOtp` — `{ "email": "ada@example.com" }` ou
  `{ "phone": "+221770000000" }`. Au moins un des deux est attendu par le
  service. DTO : `SendOtpDTo`.
- `POST /account/auth/verifyOtp` — `{ "email": "..." , "code": "1234" }` ou
  `{ "phone": "...", "code": "1234" }`. Réponse booléenne. DTO :
  `VerifyOtpDTo`.

Ces deux routes sont publiques. L'OTP expire après cinq minutes ; la réponse
réussie de vérification est `true`.

### Profil courant

`GET /account/me` ou `GET /accounts/me` — access token, tout rôle.

Réponse : `id`, `firstname`, `lastname`, `email`, `phone`, `solde`, `country`,
`isActivated`, `avatar`, `platformRole`, `createdAt`, `updatedAt`. Le mot de
passe n'est jamais inclus.

### Lister les comptes

`GET /account`, `GET /accounts` ou alias historique `GET /admins` —
`SUPER_ADMIN` ou `ORGANIZER` (par `AdminGuard`).

Réponse : tableau des comptes, triés par `createdAt` décroissant. Chaque entrée
contient les champs du profil et `name` (prénom + nom). L'alias `/admins`
retourne bien les comptes `accounts`, pas les anciennes lignes de la table
`admins`.

### Récupérer un compte

`GET /account/:id` ou `GET /accounts/:id` — `SUPER_ADMIN` ou `ORGANIZER`.

Réponse : les champs du profil courant. Compte absent : `404`.

Il n'y a actuellement pas de route de modification, création administrative ou
suppression d'un compte dans `AccountController`.

### Anciennes routes de gestion des équipes et joueurs

Ces routes de compatibilité ne remplacent pas le workflow de demande
d'inscription ci-dessus. Les chemins d'écriture sont gardés par `AdminGuard`
(`SUPER_ADMIN` ou `ORGANIZER`).

| Méthode | Route | Accès | Body / résultat |
|---|---|---|---|
| `POST` | `/players` | `SUPER_ADMIN` ou `ORGANIZER` | `PlayerAccoutDTO`; crée un joueur associé à une équipe |
| `PATCH` | `/players` | `SUPER_ADMIN` ou `ORGANIZER` | `UpdatePlayerDTO` (`id` requis); met à jour l'identité |
| `PATCH` | `/players/state/:id` | `SUPER_ADMIN` | Pas de body; bascule l'état, réponse booléenne |
| `DELETE` | `/players/:id` | `SUPER_ADMIN` ou `ORGANIZER` | Pas de body; réponse booléenne |
| `POST` | `/teams` | `SUPER_ADMIN` ou `ORGANIZER` | `TeamAccoutDTO`; crée une équipe, `tournoiId` optionnel |
| `PATCH` | `/teams` | `SUPER_ADMIN` ou `ORGANIZER` | `UpdateTeamDTO` (`id` requis) |
| `PATCH` | `/teams/state/:id` | `SUPER_ADMIN` | Query `tournoiId` optionnel; bascule l'état, réponse booléenne |
| `DELETE` | `/teams/:id` | `SUPER_ADMIN` ou `ORGANIZER` | Query `tournoiId` optionnel; réponse booléenne |

`POST /players` JSON minimum :

```json
{ "name": "Awa Diop", "team": "<uuid équipe>" }
```

`PlayerAccoutDTO` accepte aussi `age`, `phone`, `numeroMaillot`, `poste`,
`statut`. Le champ `team` est obligatoire. En multipart, utiliser la clé fichier
`avatar`.

`POST /teams` JSON minimum :

```json
{ "name": "Les Aigles", "commune": "Dakar", "tournoiId": "<uuid tournoi>" }
```

`TeamAccoutDTO` accepte également `coach`, `points`, `matchJoues`,
`butMarques`, `butConcedes`, `joueurs`; `tournoiId` est optionnel. En
multipart, utiliser la clé fichier `logo`.

Dans les deux cas, les routes GET `/players` et `/teams` sont également
disponibles pour consulter les données. Les formes historiques de ces entités
ne sont pas identiques aux payloads des nouvelles routes competition ;
préférer les nouvelles routes d'inscription pour les écrans de gestion de
roster/tournoi.

---

## Statistiques : super-admin et organisation

### Statistiques globales

`GET /account/superadmin/stats` ou `GET /accounts/superadmin/stats` —
`SUPER_ADMIN` uniquement.

Query DTO `SuperAdminStatsQueryDto` :

| Paramètre | Valeurs | Défaut |
|---|---|---|
| `range` | `7d`, `30d`, `12m` | `30d` |

Exemple : `GET /api/v1/accounts/superadmin/stats?range=7d`

La réponse suit `SuperAdminStatsDto` :

```json
{
  "range": "7d",
  "generatedAt": "2026-10-16T10:00:00.000Z",
  "kpis": {
    "organisations": { "value": 0, "trendPct": 0, "sparkline": [] },
    "tournoisActifs": { "value": 0, "trendPct": 0, "sparkline": [] },
    "utilisateurs": { "value": 0, "trendPct": 0, "sparkline": [] },
    "totalDepots": { "value": 0, "trendPct": 0, "sparkline": [] },
    "totalRetraits": { "value": 0, "trendPct": 0, "sparkline": [] },
    "gainsPlateforme": { "value": 0, "trendPct": 0, "sparkline": [] }
  },
  "depotsVsRetraits": [{ "date": "2026-10-16", "depots": 0, "retraits": 0 }],
  "tournoisParOrganisation": [{ "organisationId": "<uuid>", "nom": "Club", "count": 0 }],
  "tickets": { "vendus": 0, "utilises": 0, "expires": 0, "total": 0 },
  "couponsParis": {
    "gagnes": 0,
    "perdus": 0,
    "enCours": 0,
    "montantTotalMise": 0
  },
  "couponsTournoi": { "total": 0, "actifs": 0, "montantTotal": 0 },
  "dernieresTransactions": [
    { "id": "<uuid>", "type": "DEPOT", "montant": 0, "utilisateur": "Ada", "date": "2026-10-16T10:00:00.000Z" }
  ],
  "topOrganisations": [
    { "organisationId": "<uuid>", "nom": "Club", "revenus": 0, "nbTournois": 0 }
  ]
}
```

Les tableaux peuvent être vides. `trendPct` est la variation par rapport à la
période précédente de même durée.

### Statistiques d'une organisation

`GET /account/organisation/stats` ou `GET /accounts/organisation/stats` —
route commune **organisation / super-admin** :

- Un `SUPER_ADMIN` doit fournir `organisationId` (UUID) en query.
- Un organisateur doit avoir un membership actif `OWNER` ou `ADMIN`. Le guard
  sélectionne la première organisation admissible ; le paramètre
  `organisationId` fourni par l'organisateur est ignoré.

Query DTO `OrganisationStatsQueryDto` :

| Paramètre | Valeurs | Règle |
|---|---|---|
| `range` | `7d`, `30d`, `all` | défaut `30d` |
| `tournoiId` | UUID | optionnel ; doit appartenir à l'organisation |
| `organisationId` | UUID | obligatoire pour `SUPER_ADMIN`, ignoré pour l'organisateur |

Exemple super-admin :
`GET /api/v1/accounts/organisation/stats?organisationId=<uuid>&range=30d`

Réponse `OrganisationStatsDto` : `range`, `generatedAt`, `organisation`
(`id`, `nom`, `solde`), `tournoiSelectionne`, `tournoisDisponibles`, `kpis`
(`equipes`, `matchsJoues`, `butsMarques`, `ticketsVendus`, `revenus`),
`revenusParPeriode`, `prochainsMatchs`, `classementPoules` et `couponsParis`.
Les DTO complets sont dans
[`src/account/adapter/dto/organisation-stats.dto.ts`](</C:/Disque D/API/zemoz_api/src/account/adapter/dto/organisation-stats.dto.ts>)
et
[`src/account/adapter/dto/superadmin-stats.dto.ts`](</C:/Disque D/API/zemoz_api/src/account/adapter/dto/superadmin-stats.dto.ts>).

---

## Organisations

Toutes les routes sont préfixées par `/organizations` et exigent un access
token, sauf indication contraire.

### Lister toutes les organisations

`GET /organizations` — `SUPER_ADMIN` ou `ORGANIZER` (`AdminGuard`).

Réponse : tableau des entités organisation.

### Mes organisations

`GET /organizations/mine` — compte connecté.

Réponse : organisations où le compte a un membership actif, avec le champ
`membershipRole`.

### Lire une organisation

`GET /organizations/:organizationId` — super-admin ou membre actif de
l'organisation.

Réponse : entité organisation avec les tournois liés. Accès refusé : `403`.

### Créer une organisation

`POST /organizations` — actuellement `SUPER_ADMIN` ou `ORGANIZER`
(`AdminGuard`).

```json
{
  "name": "Ligue régionale",
  "slug": "ligue-regionale",
  "description": "Description facultative",
  "logo": "https://cdn.example/logo.png"
}
```

Réponse : entité créée (`id`, `name`, `slug`, `description`, `logo`, `status`,
horodatages). `name` et `slug` sont uniques. Aucun DTO dédié n'applique de
validation à ces champs dans le contrôleur.

### Membres d'une organisation

- `GET /organizations/:organizationId/members` — membre actif ou
  super-admin. Renvoie les memberships actifs, en excluant les comptes
  super-admin. Forme : `{ id, account: { id, firstname, lastname, email,
  phone, avatar }, role, isActive, createdAt }[]`.
- `POST /organizations/:organizationId/members` — `OWNER` ou `ADMIN` ayant un
  membership actif. Le super-admin sans membership est explicitement refusé.

Body :

```json
{ "accountId": "<uuid d'un compte actif USER>", "role": "MANAGER" }
```

`role` accepte `ADMIN`, `MANAGER`, `STAFF`; `OWNER` est refusé ici. Le compte
doit exister, être activé et avoir `platformRole: USER`. Réponse : entité
`OrganizationMemberEntity`. Un membership existant renvoie `409`.

Il n'existe pas actuellement de route d'édition ou de retrait d'un membre
d'organisation.

### Solde et tournois

- `GET /organizations/:organizationId/balance` — membre actif ou super-admin.
  Réponse : `{ "organizationId": "<uuid>", "totalBalance": 0 }`.
- `GET /organizations/:organizationId/tournois` — membre actif ou
  super-admin. Réponse : tableau d'entités tournoi.
- `POST /organizations/:organizationId/tournois` — `OWNER`/`ADMIN` selon le
  guard actuel. Crée le tournoi et ajoute le compte appelant comme membre
  `ADMIN` du tournoi, dans une transaction.

Body :

```json
{
  "name": "Coupe de la ville",
  "editionName": "2026",
  "edition": 1,
  "ticketsEnabled": true,
  "bettingEnabled": false,
  "slug": "coupe-ville-2026"
}
```

`name` est requis ; les autres champs sont optionnels. Réponse : entité tournoi.

- `PATCH /organizations/:organizationId/tournois/:tournoiId` — `OWNER` ou
  `ADMIN`. Body partiel parmi `name`, `editionName`, `edition`, `annee`,
  `slug`, `ticketsEnabled`, `bettingEnabled`. Retourne l'entité mise à jour.
- `PATCH /organizations/:organizationId/tournois/:tournoiId/status` — `OWNER`
  ou `ADMIN`. Body : `{ "status": "ACTIVE" }` ou
  `{ "status": "SUSPENDED" }`. Réponse : tournoi mis à jour.
- `DELETE /organizations/:organizationId/tournois/:tournoiId` — `OWNER` ou
  `ADMIN`. Réponse sans payload utile (statut HTTP Nest par défaut `200`).

Le contrôle de rôle des routes organisation passe par `OrganizationGuard`.
Actuellement, ce guard laisse toujours passer un membership `ADMIN`, même
lorsque le décorateur de la route ne liste que `OWNER`; vérifier ce point avant
de bâtir une sécurité frontend autour du rôle `OWNER` seul.

---

## Administration des licences, inscriptions et doublons

Les routes `/admin/*` ci-dessous exigent `SUPER_ADMIN` (guard global
`AccountGuard` + décorateur `Roles(SUPER_ADMIN)`). La revue standard des
demandes se fait désormais par l'organisation propriétaire du tournoi ; les
routes `/admin/registration-requests/...` restent des routes globales de
révision du Super Admin.

### Demande publique d'inscription d'une équipe

`POST /public/tournaments/:id/registration-requests` — public, 5 requêtes par
minute.

```json
{
  "teamName": "Les Aigles",
  "city": "Dakar",
  "logoUrl": "https://cdn.example/aigles.png",
  "coach": { "name": "Coach", "phone": "+221770000000" },
  "captainIndex": 0,
  "contactPhone": "+221771111111",
  "players": [
    { "hasLicence": true, "licenceNo": "PP-100000X" },
    {
      "hasLicence": false,
      "firstName": "Awa",
      "lastName": "Diop",
      "birthDate": "2000-01-15",
      "phone": "+221772222222",
      "photoUrl": "https://cdn.example/awa.png",
      "position": "DEF"
    }
  ]
}
```

DTO : `RegistrationRequestDto`; chaque joueur suit `RegistrationPlayerDto`.
`teamName`, `city`, `contactPhone`, `players` et `hasLicence` sont requis.
Pour un joueur déjà licencié, fournir `licenceNo`; sinon fournir
`firstName`, `lastName`, `birthDate`; `phone`, `photoUrl`, `position` sont
optionnels. `coach` et `captainIndex` sont optionnels. Le service vérifie la
taille d'effectif du tournoi, les doublons, les licences, les suspensions et
l'ouverture des inscriptions.

Réponse : `{ "id": "<uuid>", "status": "pending" }`.

### Lister les demandes

`GET /admin/registration-requests?status=pending&tournamentId=<uuid>`
— super-admin, toutes organisations.

Route organisateur :
`GET /organizations/:orgId/tournaments/:id/registration-requests?status=pending`
— compte ayant `OWNER` ou `ADMIN` actif sur l'organisation propriétaire de
ce tournoi. Le filtre `tournamentId` n'est pas nécessaire ; s'il est fourni,
il doit correspondre à `:id`.

Query DTO `ListRegistrationRequestsDto` : `status` optionnel parmi `pending`,
`approved`, `rejected`, `needs_info` ; `tournamentId` UUID optionnel.

Réponse tableau : `id`, `tournament_id`, `status`, `contact_phone`,
`review_note`, `created_team_id`, `created_at`.

### Détail d'une demande

`GET /admin/registration-requests/:id` — super-admin, informations complètes.

`GET /organizations/:orgId/tournaments/:id/registration-requests/:requestId`
— propriétaire/admin actif de l'organisation concernée uniquement.

Réponse : colonnes de la demande, `payload`, `playerSuspects` et
`teamsSuspects`. Dans la réponse organisateur, un suspect joueur expose
uniquement `firstName`, `lastNameInitial`, `photoUrl`, `licenceNo`; aucun
téléphone ni date de naissance du joueur suspect n'est retourné. Les suspects
d'équipes exposent le nom, la ville, le logo et la licence, sans identifiant
interne.

### Approuver une demande

`POST /admin/registration-requests/:id/approve`

Route organisateur :
`POST /organizations/:orgId/tournaments/:id/registration-requests/:requestId/approve`.

Body optionnel (`ApproveRegistrationDto`) :

```json
{
  "playerDecisions": {
    "1": { "action": "attach", "licenceNo": "PP-1000009" },
    "2": {
      "action": "create",
      "justification": "Documents d'identité vérifiés par l'organisateur."
    }
  }
}
```

`playerDecisions` est indexé avec l'index zéro-base du joueur dans
`payload.players`. Pour un joueur sans licence ayant un doublon fort (même
prénom/nom/date de naissance ou même téléphone), chaque ligne concernée doit
avoir une décision : `attach` avec la licence d'un suspect proposé, ou `create`
avec une justification non vide. L'option `create` crée le joueur avec
`needs_review: true`. Sans décision, le serveur répond `422` avec `players[]`,
`playerIndex` et les licences suggérées. Une décision `attach` invalide renvoie
`400`.

L'organisateur ne peut pas envoyer `teamId` pour rattacher directement une
équipe globale. Si le nom et la ville normalisés correspondent à une équipe
existante, une demande `team_claim_requests` est créée et l'inscription passe
à `needs_info`. Réponse :
`{ "id": "...", "status": "needs_info", "claimRequestId": "..." }`.
Un membre de `team_staff` de l'équipe ou le super-admin doit approuver la
revendication ; l'inscription repasse alors à `pending` et l'organisateur peut
réessayer. Un super-admin peut rattacher directement une équipe avec
`{ "teamId": "<uuid>" }`.

Une approbation réussie crée/rattache l'équipe, crée les joueurs et licences
nécessaires, écrit `team_players`, puis crée `tournament_teams` directement
avec `status: "approved"`, `decided_by` et le roster du tournoi, dans une seule
transaction. Il n'y a pas de seconde validation de participation. Réponse :
`{ "id": "<request uuid>", "status": "approved", "teamId": "<uuid>" }`.
Les quotas configurés sont vérifiés ; leur dépassement renvoie `409` et un
message indiquant le quota concerné.

Après commit, l'interface `NotificationService` émet `licences.issued` avec
`licences`, `actorName`, `tournamentName` et `organizationId`. Le fournisseur
actuel est no-op : aucun SMS/WhatsApp n'est envoyé.

### Rejeter / demander des informations

- `POST /admin/registration-requests/:id/reject`
- `POST /admin/registration-requests/:id/needs-info`
- `POST /organizations/:orgId/tournaments/:id/registration-requests/:requestId/reject`
- `POST /organizations/:orgId/tournaments/:id/registration-requests/:requestId/needs-info`

Les routes `/admin` sont réservées au super-admin ; les routes scoped sont
réservées aux owners/admins actifs de l'organisation propriétaire du tournoi.

Body `RegistrationReviewDto` :

```json
{ "reviewNote": "Merci de confirmer les informations du capitaine." }
```

Bien que le DTO marque `reviewNote` optionnel, le service l'exige non vide.
Réponse : `{ "id": "<uuid>", "status": "rejected" }` ou
`{ "id": "<uuid>", "status": "needs_info" }`.

### Doublons de joueurs et fusion

- `GET /admin/players/duplicates` — renvoie des groupes JSON avec `players`
  et `reason` (`identity` ou `phone`).
- `POST /admin/players/merge`

Body `MergePlayersDto` :

```json
{ "keepId": "<uuid à conserver>", "mergeId": "<uuid à fusionner>" }
```

Réponse : `{ "keepId": "...", "mergedId": "..." }`. Une fusion conflictuelle
si les deux joueurs sont actifs dans le même tournoi renvoie `409`.

### Approuver une invitation de joueur

`POST /admin/team-player-invitations/:id/approve` — aucun body.

Réponse : l'invitation traitée, avec notamment son `id`, `status` et le joueur
créé/rattaché. L'approbation de nouvelles identités est administrative ; aucun
endpoint de confirmation par compte joueur n'est actuellement exposé.

### Revendication d'une équipe existante

- `POST /teams/:teamId/claims/:claimId/decide` — membre du staff de cette
  équipe.
- `POST /admin/team-claims/:id/decide` — super-admin.

Body `DecideTeamClaimDto` :

```json
{ "status": "approved", "reviewNote": "Équipe vérifiée." }
```

`status` vaut `approved` ou `rejected`. `reviewNote` est optionnel à
l'approbation mais requis en cas de refus. Réponse :
`{ "id": "...", "status": "approved" }`. Une approbation remet la demande
liée au statut `pending` pour que l'organisateur reprenne son approbation.

### File de revue Super Admin

`GET /admin/review-queue` — super-admin.

Réponse : `{ "players": [], "teamClaims": [], "duplicates": [] }`. La file
inclut les joueurs `needs_review`, les revendications d'équipe pendantes et
les groupes de doublons. Actions disponibles :

- `PATCH /players/:id/review` avec `{ "resolved": true }` pour valider la revue ;
- `POST /admin/players/merge` pour fusionner deux joueurs ;
- `POST /admin/review-queue/players/:id/suspend` et
  `/admin/review-queue/players/:id/unsuspend` ;
- `POST /admin/review-queue/teams/:id/suspend` et
  `/admin/review-queue/teams/:id/unsuspend` ;
- `POST /admin/review-queue/cancel-creation` avec
  `{ "entityType": "player|team", "entityId": "<uuid>", "reason": "..." }`.

L'annulation est limitée aux entités créées via le nouveau workflow et est
refusée (`409`) si un match ou une statistique existe.

### Quotas d'organisation

- `GET /admin/organizations/:orgId/limits` — super-admin.
- `PATCH /admin/organizations/:orgId/limits` — super-admin.

Body partiel `OrganizationLimitsDto` :

```json
{
  "maxTeamsCreated": 25,
  "maxPlayersCreated": 500,
  "isVerified": true
}
```

Les plafonds sont optionnels ; `null` signifie sans plafond. Une organisation
sans ligne de limites n'a pas de quota configuré. Réponse en snake case :
`organization_id`, `max_teams_created`, `max_players_created`, `is_verified`,
`updated_by`, `updated_at`.

---

## Routes communes organisateur / super-admin / staff d'équipe

Ces endpoints utilisent le même chemin mais leurs autorisations diffèrent.
Tous les endpoints non publics ci-dessous nécessitent un access token.

### Équipes de l'utilisateur

`GET /me/teams` — staff d'équipe connecté.

Réponse tableau : `id`, `name`, `licence_no`, `city`, `logo_url`, `role`,
`players[]` (`id`, `licenceNo`, `firstName`, `lastName`). Seules les équipes
actives associées au compte dans `team_staff` sont retournées.

### Inscrire une équipe existante à un tournoi

`POST /tournaments/:id/participations` — staff de l'équipe.

```json
{
  "teamId": "<uuid équipe>",
  "playerIds": ["<uuid joueur>", "<uuid joueur>"],
  "jerseyNumbers": {
    "<uuid joueur>": 10,
    "<autre uuid joueur>": 7
  }
}
```

DTO `CreateParticipationDto` : `teamId`, `playerIds` requis ; `jerseyNumbers`
optionnel. Les joueurs doivent appartenir à l'effectif actif de cette équipe,
être non suspendus et ne pas être déjà dans une autre équipe active du tournoi.
Le nombre doit respecter `min_players`/`max_players`; numéros uniques.

Réponse : `{ "id": "<tournament_team uuid>", "status": "pending" }`.
Conflit d'effectif ou équipe déjà participante : `409`.

### Décider une participation

`PATCH /organizations/:orgId/tournaments/:id/participations/:ptId` —
organisateur de l'organisation du tournoi ou super-admin.

```json
{ "status": "approved", "reason": "Effectif conforme" }
```

DTO `DecideParticipationDto` : `status` (`approved` ou `rejected`) requis ;
`reason` optionnel. Le statut est modifié seulement si la participation est
`pending`. Réponse : `{ "id": "...", "status": "...", "reason": "..." }`.

### Inviter un joueur dans une équipe

`POST /teams/:id/players` — staff de l'équipe.

Pour un joueur licencié :

```json
{ "licenceNo": "PP-100000X" }
```

Pour une nouvelle identité à valider :

```json
{
  "newPlayer": {
    "hasLicence": false,
    "firstName": "Awa",
    "lastName": "Diop",
    "birthDate": "2000-01-15",
    "phone": "+221772222222"
  }
}
```

DTO `CreateTeamPlayerInvitationDto`. Réponse : `{ "id": "<uuid>",
"status": "pending" }`. L'acceptation par le joueur n'est pas implémentée ;
une nouvelle identité passe par l'approbation Super Admin.

### Demander un transfert ou prêt

`POST /tournaments/:id/transfers` — staff de l'équipe de départ.

```json
{
  "playerId": "<uuid joueur>",
  "toTournamentTeamId": "<uuid équipe participante d'arrivée>",
  "type": "loan",
  "loanUntil": "2026-11-15T23:59:59.000Z"
}
```

DTO `CreateTransferDto` : `playerId`, `toTournamentTeamId` UUID, `type`
(`transfer` ou `loan`) requis ; `loanUntil` ISO requis pour un prêt. Le tournoi
doit autoriser les transferts, être dans la fenêtre prévue et respecter les
tailles d'effectif.

Réponse : `{ "id": "<uuid>", "status": "pending" }`.

### Décider un transfert

`PATCH /organizations/:orgId/tournaments/:id/transfers/:transferId` —
organisateur de l'organisation du tournoi ou super-admin.

```json
{ "status": "approved" }
```

DTO `DecideTransferDto` : `status` (`approved` ou `rejected`). En cas
d'approbation, le roster d'origine est fermé et celui d'arrivée est créé dans
une transaction ; réponse `{ "id": "...", "status": "completed" }`.
Le service ne capture pas l'accord des deux équipes.

### Résoudre la revue d'un joueur

`PATCH /players/:id/review` — super-admin ou membre actif OWNER/ADMIN/MANAGER
d'une organisation qui a ce joueur dans un roster de tournoi.

```json
{ "resolved": true }
```

DTO `ReviewPlayerDto`. Réponse : `{ "id": "<uuid>", "needsReview": false }`.

### Recherche publique par licence

`GET /players/lookup?licence=PP-100000X` — public, 5 requêtes par minute.

Réponse minimale : prénom, initiale du nom, photo et numéro de licence. Le
lookup ne doit pas être utilisé pour découvrir des coordonnées privées.

### Vérification publique d'une licence joueur ou équipe

`GET /public/licences/:licenceNo` — public, limite 5 requêtes/minute.

Réponse minimale :

```json
{
  "type": "joueur",
  "name": "Awa D",
  "photo": "https://cdn.example/awa.png",
  "status": "active"
}
```

Pour une licence d'équipe, `type` vaut `"équipe"` et `name` est le nom de
l'équipe. `status` vaut `"active"` ou `"suspendue"`. Aucun téléphone, date de
naissance ou identifiant interne n'est exposé.

---

## Écarts connus vis-à-vis du prompt

La base couvre les principaux modèles et flux demandés, mais le prompt n'est
pas encore respecté à 100 % :

1. Compatibilité historique conservée : `teams.tournoi_id` et la structure
   existante de `team_players` subsistent au lieu d'être supprimées/remplacées
   par les clés cibles.
2. Une notification de licence est déclenchée via une interface, mais le
   fournisseur actuel ne fait rien.
3. Les nouveaux comptes coach/manager ne sont pas créés automatiquement ; les
   comptes staff existants peuvent seulement être liés.
4. L'invitation de joueur n'a pas de workflow de confirmation par le joueur ;
   l'approbation est administrative.
5. Les décisions de transfert ne collectent pas l'accord des deux équipes.
6. Les nouveaux tests couvrent l'approbation en une étape, le doublon fort
   (`422`), le refus de rattachement direct par l'organisateur, les quotas et
   l'isolation des organisateurs. Les tests d'intégration de transfert/prêt et
   de rollback PostgreSQL restent à compléter.
7. La revue scoped d'inscription exige explicitement `OWNER`/`ADMIN` et
   vérifie l'organisation propriétaire du tournoi. `AdminGuard` accepte encore
   `ORGANIZER` pour d'autres endpoints legacy ; les routes d'identité
   d'équipes/joueurs sont désormais réservées au super-admin.
8. Certaines routes utilisent des objets inline plutôt que des DTO validés ;
   le frontend doit respecter les payloads indiqués mais la validation serveur
   n'est pas partout équivalente à celle d'un DTO `class-validator`.

La source de vérité des comptes est `accounts`. Les chemins `/admins` et les
anciennes tables `admins`/`users` ne constituent pas une API de gestion séparée
des utilisateurs.
