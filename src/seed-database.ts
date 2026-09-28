/*
🔐 SUPER ADMIN
   email    : superadmin@petitpoto.pro
   password : SuperAdmin@2026!

🔐 ADMINS ORGANISATIONS
   ZEMOZ Sports League
      email    : admin.org1@petitpoto.pro
      password : Admin@2026!
   Lomé Football Association
      email    : admin.org2@petitpoto.pro
      password : Admin@2026!
   Kara Sports Federation
      email    : admin.org3@petitpoto.pro
      password : Admin@2026!
   Togo Youth Football
      email    : admin.org4@petitpoto.pro
      password : Admin@2026!
   West Africa Champions
      email    : admin.org5@petitpoto.pro
      password : Admin@2026!
*/


import * as dotenv from 'dotenv';
dotenv.config({ path: '.test.env' });

import { DataSource } from 'typeorm';
import * as bcrypt from 'bcrypt';
import * as fs from 'fs';
import * as path from 'path';

import { AccountEntity } from './account/framework/database/schema/account.entity';
import { PlatformRole } from './account/domain/account.enum';
import { OrganizationEntity } from './organization/framework/database/schema/organization.entity';
import {
  OrganizationMemberEntity,
  OrganizationRole,
} from './organization/framework/database/schema/organization_member.entity';
import { TournoiEntity } from './tournoi/framework/database/schema/tournoi.entity';
import {
  TournoiMemberEntity,
  TournoiRole,
} from './tournoi/framework/database/schema/tournoi_member.entity';
import { TeamEntity } from './team/framework/database/schema/team.entity';
import { PouleEntity } from './poule/framework/database/schema/poule.entity';
import { PlayerEntity } from './player/framework/database/schema/player.entity';
import { TeamPlayerEntity } from './player/framework/database/schema/team-player.entity';
import { ArbitreEntity } from './arbitre/framework/database/schema/arbitre.entity';
import { RoleArbitre } from './arbitre/domain/arbitre.enum';
import { MatchEntity } from './match/framework/database/schema/match.entity';
import { MatchEventEntity } from './matchEvents/framework/database/schema/match.event.entity';
import {
  EventType,
  HalfPauseState,
  MatchState,
  MatchType,
} from './match/domain/match.enum';
import { BetEntity } from './bet/framework/schema/bet.entity';
import { CategoryName } from './bet/domain/bet.enum';
import { CouponEntity } from './coupon/framework/schema/coupon.entity';
import { CouponBetEntity } from './couponBet/framework/schema/coupon_bet.entity';
import { BetStatus } from './couponBet/domain/coupon.bet.enum';
import { CouponState } from './coupon/domain/coupon.enum';
import { TicketEntity } from './ticket/framework/database/schema/ticket.entity';
import {
  TicketDuration,
  TicketPosition,
  TicketState,
  TicketType,
} from './ticket/domain/ticket.enum';
import { TransactionEntity } from './transactions/framework/database/schema/transac.entity';
import { TransactionType } from './transactions/domain/transaction.enum';
import { PrononsticEntity } from './prononstic/framework/database/schema/prono.entity';
import { PronoState } from './prononstic/domain/pronos.enum';
import { ParisEntity } from './paris/framework/schema/paris.entity';
import { MVPEntity } from './mvp/framework/database/schema/mvp.entity';
import { InfoEntity } from './infos/framework/database/schema/info.entity';
import { OtpEntity } from './otp/framework/database/schema/otp.entity';
import { ForgotPassEntity } from './forgotpass/framework/database/schema/fgp.entity';
import { PasswordEntity } from './password/entity/pwd.entity';

/*
 * SEED UNIQUE POUR LE NOUVEAU MODELE ACCOUNT
 * -------------------------------------------
 * - Aucun AdminEntity
 * - Aucun UserEntity
 * - Aucun tournoiCoupon basé sur UserEntity
 * - Les admins sont des AccountEntity avec OrganizationMember.role = ADMIN
 * - Le seul compte avec platformRole = SUPER_ADMIN est le super-admin global
 *
 * Les anciennes entités users/admins existent encore dans certains fichiers
 * historiques du projet, mais elles ne sont volontairement PAS utilisées ici.
 */

const AppDataSource = new DataSource({
  type: 'postgres',
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT || 5432),
  username: process.env.DB_USERNAME || 'postgres',
  password: process.env.DB_PASSWORD || '1234',
  database: process.env.DB_NAME || 'petitpotopro',
  synchronize: true,
  logging: false,
  entities: [
    AccountEntity,
    OrganizationEntity,
    OrganizationMemberEntity,
    TournoiEntity,
    TournoiMemberEntity,
    TeamEntity,
    PouleEntity,
    PlayerEntity,
    TeamPlayerEntity,
    ArbitreEntity,
    MatchEntity,
    MatchEventEntity,
    BetEntity,
    CouponEntity,
    CouponBetEntity,
    TicketEntity,
    TransactionEntity,
    PrononsticEntity,
    ParisEntity,
    MVPEntity,
    InfoEntity,
    OtpEntity,
    ForgotPassEntity,
    PasswordEntity,
  ],
});

const FIRST_NAMES = [
  'Koffi', 'Kodjo', 'Komla', 'Kossi', 'Yao', 'Folly', 'Elom', 'Edem', 'Senam', 'Delali',
  'Emmanuel', 'Kevin', 'Serge', 'Pascal', 'Gilbert', 'Steve', 'Afi', 'Ama', 'Akossiwa', 'Adjo',
];

const LAST_NAMES = [
  'Mensah', 'Lawson', 'Afanou', 'Amouzou', 'Agbedzi', 'Kpogholou', 'Ayite', 'Romao', 'Wome', 'Dossevi',
  'Bebou', 'Sunu', 'Gnassingbe', 'Dakonam', 'Kodjo', 'Assou', 'Tchalla', 'Kouassi', 'Amegan', 'Koffi',
];

const CITIES = ['Lomé', 'Kara', 'Sokodé', 'Atakpamé', 'Tsévié'];
const TEAM_BASE = [
  'Étoile FC', 'Dynamique FC', 'Phoenix FC', 'Avenir FC',
  'Élite FC', 'Tigre FC', 'Académie FC', 'Champion FC',
];

const ORG_DATA = [
  ['ZEMOZ Sports League', 'zemoz-sports', 'Ligue sportive ZEMOZ et compétitions locales'],
  ['Lomé Football Association', 'lome-football', 'Organisation des compétitions du Grand Lomé'],
  ['Kara Sports Federation', 'kara-sports', 'Organisation sportive de la région de la Kara'],
  ['Togo Youth Football', 'togo-youth', 'Compétitions et détection des jeunes talents'],
  ['West Africa Champions', 'west-africa-champions', 'Compétitions régionales ouest-africaines'],
] as const;

const TOURNAMENT_NAMES = [
  ['Coupe Nationale', 'coupe-nationale'],
  ['Champions Trophy', 'champions-trophy'],
  ['Youth Cup', 'youth-cup'],
  ['Corporate League', 'corporate-league'],
  ['Super Cup', 'super-cup'],
] as const;

const PASSWORDS = {
  superAdmin: 'SuperAdmin@2026!',
  orgAdmin: 'Admin@2026!',
  user: 'User@2026!',
};

function slug(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

function pick<T>(items: T[], index: number): T {
  return items[index % items.length];
}

async function seed() {
  console.log('🌱 Seed PetitPoto — modèle ACCOUNTS uniquement');

  await AppDataSource.initialize();

  const qr = AppDataSource.createQueryRunner();
  await qr.connect();

  try {
    // On ne touche qu'aux tables réellement utilisées par le nouveau modèle.
    // Les anciennes tables users/admins ne sont ni seedées ni utilisées.
    console.log('🧹 Nettoyage des données de démonstration...');
    // Les noms de tables/jonctions peuvent varier selon les migrations TypeORM.
    // On ne référence donc JAMAIS une relation qui n'existe pas dans la DB.
    // IMPORTANT : users/admins ne font volontairement pas partie de cette liste.
    const demoTables = [
      'matchs_arbitres',
      'ticket_entity_match_entity',
      'coupon_bets',
      'coupons',
      'bets',
      'match_events',
      'mvp_votes',
      'pronos',
      'paris',
      'tickets',
      'transactions',
      'infos',
      'otp',
      'forgotpass',
      'passwords',
      'matchs',
      'team_players',
      'players',
      'poules',
      'teams',
      'arbitres',
      'tournoi_member',
      'tournois',
      'organization_member',
      'organization',
      'accounts',
    ];

    // PostgreSQL vérifie l'existence de chaque relation avant TRUNCATE.
    // to_regclass permet d'ignorer proprement les tables absentes (notamment
    // une ancienne table de jointure de Ticket qui n'existe plus dans certaines DB).
    const existingTables: string[] = [];
    for (const table of demoTables) {
      const rows = await qr.query(
        `SELECT to_regclass($1) AS relation`,
        [`public.${table}`],
      );
      if (rows[0]?.relation) existingTables.push(table);
    }

    if (existingTables.length > 0) {
      const quotedTables = existingTables.map((table) => `"${table}"`).join(',\n        ');
      await qr.query(`
        TRUNCATE TABLE
          ${quotedTables}
        RESTART IDENTITY CASCADE;
      `);
    }
  } finally {
    await qr.release();
  }

  const accountRepo = AppDataSource.getRepository(AccountEntity);
  const orgRepo = AppDataSource.getRepository(OrganizationEntity);
  const orgMemberRepo = AppDataSource.getRepository(OrganizationMemberEntity);
  const tournoiRepo = AppDataSource.getRepository(TournoiEntity);
  const tournoiMemberRepo = AppDataSource.getRepository(TournoiMemberEntity);
  const teamRepo = AppDataSource.getRepository(TeamEntity);
  const pouleRepo = AppDataSource.getRepository(PouleEntity);
  const playerRepo = AppDataSource.getRepository(PlayerEntity);
  const teamPlayerRepo = AppDataSource.getRepository(TeamPlayerEntity);
  const arbitreRepo = AppDataSource.getRepository(ArbitreEntity);
  const matchRepo = AppDataSource.getRepository(MatchEntity);
  const eventRepo = AppDataSource.getRepository(MatchEventEntity);
  const betRepo = AppDataSource.getRepository(BetEntity);
  const couponRepo = AppDataSource.getRepository(CouponEntity);
  const couponBetRepo = AppDataSource.getRepository(CouponBetEntity);
  const ticketRepo = AppDataSource.getRepository(TicketEntity);
  const transactionRepo = AppDataSource.getRepository(TransactionEntity);
  const pronoRepo = AppDataSource.getRepository(PrononsticEntity);
  const parisRepo = AppDataSource.getRepository(ParisEntity);
  const mvpRepo = AppDataSource.getRepository(MVPEntity);
  const infoRepo = AppDataSource.getRepository(InfoEntity);
  const otpRepo = AppDataSource.getRepository(OtpEntity);
  const forgotRepo = AppDataSource.getRepository(ForgotPassEntity);
  const passwordRepo = AppDataSource.getRepository(PasswordEntity);

  const passwordHash = await bcrypt.hash(PASSWORDS.user, 10);
  const adminHash = await bcrypt.hash(PASSWORDS.orgAdmin, 10);
  const superHash = await bcrypt.hash(PASSWORDS.superAdmin, 10);

  // ---------------------------------------------------------------------------
  // 1. ACCOUNTS : 1 super-admin + 5 admins d'organisation + 30 utilisateurs
  // ---------------------------------------------------------------------------
  console.log('👤 Création des accounts...');

  const superAdmin = await accountRepo.save(accountRepo.create({
    firstname: 'Super',
    lastname: 'Admin',
    email: 'superadmin@petitpoto.pro',
    phone: '+22890000001',
    password: superHash,
    solde: 0,
    country: 'Togo',
    isActivated: true,
    platformRole: PlatformRole.SUPER_ADMIN,
  }));

  const adminAccounts: AccountEntity[] = [];
  for (let i = 0; i < 5; i++) {
    adminAccounts.push(await accountRepo.save(accountRepo.create({
      firstname: ['Koffi', 'Kodjo', 'Folly', 'Edem', 'Komla'][i],
      lastname: ['Mensah', 'Lawson', 'Afanou', 'Amouzou', 'Ayite'][i],
      email: `admin.org${i + 1}@petitpoto.pro`,
      phone: `+22890000${String(i + 2).padStart(3, '0')}`,
      password: adminHash,
      solde: 0,
      country: 'Togo',
      isActivated: true,
      platformRole: PlatformRole.USER,
    })));
  }

  const users: AccountEntity[] = [];
  for (let i = 0; i < 30; i++) {
    const firstname = pick(FIRST_NAMES, i);
    const lastname = pick(LAST_NAMES, i * 3);
    users.push(await accountRepo.save(accountRepo.create({
      firstname,
      lastname,
      email: `user${String(i + 1).padStart(2, '0')}@petitpoto.pro`,
      phone: `+22891${String(100000 + i).padStart(6, '0')}`,
      password: passwordHash,
      solde: 5000 + i * 1250,
      country: i % 5 === 0 ? 'Ghana' : 'Togo',
      isActivated: true,
      platformRole: PlatformRole.USER,
    })));
  }

  // ---------------------------------------------------------------------------
  // 2. ORGANISATIONS : exactement 5
  // ---------------------------------------------------------------------------
  console.log('🏢 Création des 5 organisations...');
  const organizations = await orgRepo.save(
    orgRepo.create(ORG_DATA.map(([name, orgSlug, description]) => ({
      name,
      slug: orgSlug,
      description,
      logo: `https://api.dicebear.com/9.x/initials/svg?seed=${encodeURIComponent(name)}`,
      status: 'ACTIVE',
    }))),
  );

  // Le super-admin a accès aux 5 organisations ; chaque organisation possède 1 admin.
  const organizationMembers: OrganizationMemberEntity[] = [];
  for (let i = 0; i < organizations.length; i++) {
    organizationMembers.push(orgMemberRepo.create({
      organization: organizations[i],
      account: adminAccounts[i],
      role: OrganizationRole.ADMIN,
      isActive: true,
    }));
    organizationMembers.push(orgMemberRepo.create({
      organization: organizations[i],
      account: superAdmin,
      role: OrganizationRole.OWNER,
      isActive: true,
    }));
  }
  await orgMemberRepo.save(organizationMembers);

  // ---------------------------------------------------------------------------
  // 3. TOURNOIS : exactement 5 par organisation = 25
  // ---------------------------------------------------------------------------
  console.log('🏆 Création des 25 tournois...');
  const tournaments: TournoiEntity[] = [];

  for (let orgIndex = 0; orgIndex < organizations.length; orgIndex++) {
    for (let tIndex = 0; tIndex < TOURNAMENT_NAMES.length; tIndex++) {
      const [baseName, baseSlug] = TOURNAMENT_NAMES[tIndex];
      const year = 2026;
      const tournament = await tournoiRepo.save(tournoiRepo.create({
        name: `${baseName} ${organizations[orgIndex].name} ${year}`,
        editionName: `Édition ${year}`,
        edition: year,
        annee: new Date(`${year}-01-01T00:00:00Z`),
        slug: `${organizations[orgIndex].slug}-${baseSlug}-${year}`,
        status: 'ACTIVE',
        ticketsEnabled: true,
        bettingEnabled: true,
        organization: organizations[orgIndex],
      }));
      tournaments.push(tournament);

      // L'admin de l'organisation est également admin du tournoi.
      await tournoiMemberRepo.save(tournoiMemberRepo.create({
        tournoi: tournament,
        account: adminAccounts[orgIndex],
        role: TournoiRole.ADMIN,
        isActive: true,
      }));

      // Quelques rôles opérationnels par tournoi.
      await tournoiMemberRepo.save([
        tournoiMemberRepo.create({
          tournoi: tournament,
          account: users[(tIndex + orgIndex * 3) % users.length],
          role: TournoiRole.MANAGER,
          isActive: true,
        }),
        tournoiMemberRepo.create({
          tournoi: tournament,
          account: users[(tIndex + orgIndex * 3 + 1) % users.length],
          role: TournoiRole.BILLETTERIE,
          isActive: true,
        }),
      ]);
    }
  }

  // ---------------------------------------------------------------------------
  // 4. TEAMS / POULES / PLAYERS / TEAM_PLAYERS : pour les 25 tournois
  // ---------------------------------------------------------------------------
  console.log('⚽ Création des équipes, poules et joueurs...');
  const allTeams: TeamEntity[] = [];
  const allTeamPlayers: TeamPlayerEntity[] = [];
  const players: PlayerEntity[] = [];
  const tournamentContext = new Map<string, { teams: TeamEntity[]; poules: PouleEntity[]; teamPlayers: TeamPlayerEntity[] }>();

  for (let tournamentIndex = 0; tournamentIndex < tournaments.length; tournamentIndex++) {
    const tournament = tournaments[tournamentIndex];

    const pouleA = await pouleRepo.save(pouleRepo.create({
      name: 'Poule A',
      tournoi: tournament,
    }));
    const pouleB = await pouleRepo.save(pouleRepo.create({
      name: 'Poule B',
      tournoi: tournament,
    }));

    const teams: TeamEntity[] = [];
    const teamPlayers: TeamPlayerEntity[] = [];

    for (let teamIndex = 0; teamIndex < 8; teamIndex++) {
      const team = await teamRepo.save(teamRepo.create({
        name: `${TEAM_BASE[teamIndex]} ${tournamentIndex + 1}`,
        coach: `${pick(FIRST_NAMES, teamIndex + tournamentIndex)} ${pick(LAST_NAMES, teamIndex * 2 + tournamentIndex)}`,
        commune: CITIES[tournamentIndex % CITIES.length],
        points: 0,
        matchJoues: 0,
        butMarques: 0,
        butConcedes: 0,
        logo: `https://api.dicebear.com/9.x/initials/svg?seed=${encodeURIComponent(TEAM_BASE[teamIndex] + tournamentIndex)}`,
        tournoi: tournament,
        poule: teamIndex < 4 ? pouleA : pouleB,
      }));
      teams.push(team);
      allTeams.push(team);

      for (let playerIndex = 0; playerIndex < 6; playerIndex++) {
        const player = await playerRepo.save(playerRepo.create({
          name: `${pick(FIRST_NAMES, playerIndex + teamIndex * 2 + tournamentIndex)} ${pick(LAST_NAMES, playerIndex * 3 + teamIndex + tournamentIndex)}`,
          age: 18 + ((playerIndex + teamIndex) % 13),
          phone: `+22892${String(100000 + tournamentIndex * 100 + teamIndex * 10 + playerIndex).padStart(6, '0')}`,
          avatar: `https://api.dicebear.com/9.x/personas/svg?seed=p${tournamentIndex}-${teamIndex}-${playerIndex}`,
        }));
        players.push(player);

        const inscription = await teamPlayerRepo.save(teamPlayerRepo.create({
          player,
          team,
          numeroMaillot: playerIndex + 1,
          poste: playerIndex === 0 ? 'GARDIEN' : playerIndex <= 2 ? 'DEFENSEUR' : playerIndex <= 4 ? 'MILIEU' : 'ATTAQUANT',
          buts: playerIndex === 5 ? 3 : playerIndex === 4 ? 2 : 0,
          passes: playerIndex === 4 ? 2 : playerIndex === 3 ? 1 : 0,
          statut: 'ACTIF',
        }));
        teamPlayers.push(inscription);
        allTeamPlayers.push(inscription);
      }
    }

    tournamentContext.set(tournament.id, { teams, poules: [pouleA, pouleB], teamPlayers });
  }

  // ---------------------------------------------------------------------------
  // 5. ARBITRES : 3 par tournoi = 75
  // ---------------------------------------------------------------------------
  console.log('🧑‍⚖️ Création des arbitres...');
  const arbitresByTournament = new Map<string, ArbitreEntity[]>();
  for (let i = 0; i < tournaments.length; i++) {
    const tournament = tournaments[i];
    const arbitres: ArbitreEntity[] = [];
    for (let j = 0; j < 3; j++) {
      arbitres.push(await arbitreRepo.save(arbitreRepo.create({
        name: `${pick(FIRST_NAMES, i + j + 2)} ${pick(LAST_NAMES, i * 2 + j + 4)}`,
        avatar: `https://api.dicebear.com/9.x/personas/svg?seed=ref-${i}-${j}`,
        phone: `+22893${String(100000 + i * 10 + j).padStart(6, '0')}`,
        role: j === 0 ? RoleArbitre.PRINCIPAL : j === 1 ? RoleArbitre.TOUCHE : RoleArbitre.VARREVIEW,
        tournoi: tournament,
      })));
    }
    arbitresByTournament.set(tournament.id, arbitres);
  }

  // ---------------------------------------------------------------------------
  // 6. MATCHS : 7 par tournoi = 175
  // ---------------------------------------------------------------------------
  console.log('🏟️ Création des matchs...');
  const allMatches: MatchEntity[] = [];
  const bets: BetEntity[] = [];

  for (let tournamentIndex = 0; tournamentIndex < tournaments.length; tournamentIndex++) {
    const tournament = tournaments[tournamentIndex];
    const context = tournamentContext.get(tournament.id)!;
    const arbitres = arbitresByTournament.get(tournament.id)!;

    const matchDefinitions = [
      { home: 0, away: 1, poule: context.poules[0], type: MatchType.POULE, state: MatchState.TERMINER, score: { home: 2, away: 1 } },
      { home: 2, away: 3, poule: context.poules[0], type: MatchType.POULE, state: MatchState.TERMINER, score: { home: 1, away: 1 } },
      { home: 4, away: 5, poule: context.poules[1], type: MatchType.POULE, state: MatchState.TERMINER, score: { home: 3, away: 0 } },
      { home: 6, away: 7, poule: context.poules[1], type: MatchType.POULE, state: MatchState.TERMINER, score: { home: 0, away: 2 } },
      { home: 0, away: 4, poule: undefined, type: MatchType.DEMI, state: MatchState.TERMINER, score: { home: 2, away: 0 } },
      { home: 2, away: 6, poule: undefined, type: MatchType.DEMI, state: MatchState.EN_COURS, score: { home: 1, away: 1 } },
      { home: 0, away: 2, poule: undefined, type: MatchType.FINALE, state: MatchState.A_VENIR, score: { home: 0, away: 0 } },
    ];

    const tournamentMatches: MatchEntity[] = [];
    for (let matchIndex = 0; matchIndex < matchDefinitions.length; matchIndex++) {
      const definition = matchDefinitions[matchIndex];
      const date = new Date(Date.UTC(2026, 8, 1 + tournamentIndex, 15 + matchIndex, 0, 0));
      const match = await matchRepo.save(matchRepo.create({
        lieu: `${CITIES[tournamentIndex % CITIES.length]} - Stade municipal`,
        type: definition.type,
        etat: definition.state,
        journee: matchIndex < 4 ? 1 : 2,
        date,
        home: context.teams[definition.home],
        away: context.teams[definition.away],
        poule: definition.poule,
        tournoi: tournament,
        scores: definition.score,
        isProlongation: false,
        isTirAuxButs: false,
        homePenalty: 0,
        awayPenalty: 0,
        halfPauseState: definition.state === MatchState.EN_COURS ? HalfPauseState.SECOND_HALF : HalfPauseState.FIRST_HALF,
        arbitres: [arbitres[0], arbitres[1]],
      }));
      tournamentMatches.push(match);
      allMatches.push(match);

      // 2 marchés par match : résultat + les deux équipes marquent.
      bets.push(await betRepo.save(betRepo.create({
        category: CategoryName.MATCH_RESULT,
        odds: { V1: 1.85, X: 3.2, V2: 4.1 },
        match,
        competition: tournament,
        isActive: true,
      })));
      bets.push(await betRepo.save(betRepo.create({
        category: CategoryName.BOTH_TEAMS_SCORE,
        odds: { OUI: 1.75, NON: 2.1 },
        match,
        competition: tournament,
        isActive: true,
      })));
    }

    // Vainqueur du tournoi = équipe 0 après la finale (donnée de démonstration).
    tournament.winner = context.teams[0];
    await tournoiRepo.save(tournament);

    // 2 à 3 événements sur les matchs terminés/en cours.
    for (let matchIndex = 0; matchIndex < 6; matchIndex++) {
      const match = tournamentMatches[matchIndex];
      const homeTeam = context.teams[matchDefinitions[matchIndex].home];
      const awayTeam = context.teams[matchDefinitions[matchIndex].away];
      const homePlayer = context.teamPlayers[matchDefinitions[matchIndex].home * 6 + 5].player;
      const awayPlayer = context.teamPlayers[matchDefinitions[matchIndex].away * 6 + 5].player;

      await eventRepo.save([
        eventRepo.create({ match, equipe: homeTeam, joueur: homePlayer, type: EventType.BUT, minute: 23 }),
        eventRepo.create({ match, equipe: awayTeam, joueur: awayPlayer, type: EventType.CARTON_JAUNE, minute: 51 }),
      ]);
    }
  }

  // ---------------------------------------------------------------------------
  // 7. COUPONS / COUPON_BETS / TICKETS / TRANSACTIONS / PRONOS / PARIS / MVP
  // ---------------------------------------------------------------------------
  console.log('🎟️💰 Création des tickets, transactions, pronostics et paris...');

  const couponRows: CouponEntity[] = [];
  const couponBetRows: CouponBetEntity[] = [];
  const ticketRows: TicketEntity[] = [];
  const transactionRows: TransactionEntity[] = [];
  const pronoRows: PrononsticEntity[] = [];
  const parisRows: ParisEntity[] = [];
  const mvpRows: MVPEntity[] = [];

  for (let i = 0; i < users.length; i++) {
    const account = users[i];
    const transaction1 = transactionRepo.create({
      amount: 10000 + i * 100,
      type: TransactionType.DEPOT,
      frais: 0,
      phone: account.phone,
      account,
    });
    const transaction2 = transactionRepo.create({
      amount: 1000 + i * 25,
      type: TransactionType.RETRAIT,
      frais: 50,
      phone: account.phone,
      account,
    });
    transactionRows.push(transaction1, transaction2);
  }
  await transactionRepo.save(transactionRows);

  for (let tournamentIndex = 0; tournamentIndex < tournaments.length; tournamentIndex++) {
    const tournament = tournaments[tournamentIndex];
    const tournamentMatches = allMatches.slice(tournamentIndex * 7, tournamentIndex * 7 + 7);
    const account = users[tournamentIndex % users.length];

    // 2 billets par tournoi.
    for (let i = 0; i < 2; i++) {
      ticketRows.push(ticketRepo.create({
        qrCode: `PETITPOTO-QR-${tournamentIndex + 1}-${i + 1}`,
        code: `TKT-${String(tournamentIndex + 1).padStart(2, '0')}-${String(i + 1).padStart(2, '0')}`,
        type: i === 0 ? TicketType.STANDARD : TicketType.VIP,
        duree: i === 0 ? TicketDuration.SIMPLE : TicketDuration.TOURNOI_COMPLET,
        etat: TicketState.VALIDE,
        position: TicketPosition.ENTREE,
        account,
        matchs: [tournamentMatches[0]],
        amount: i === 0 ? 2000 : 5000,
        date: new Date(),
        lastScanDate: null,
        isDeleted: false,
        tournoi: tournament,
      }));
    }

    // 1 coupon par tournoi avec 2 sélections.
    const betA = bets[tournamentIndex * 14];
    const betB = bets[tournamentIndex * 14 + 2];
    const coupon = await couponRepo.save(couponRepo.create({
      account,
      totalOdds: 1.85 * 1.85,
      gains: 5000 * 1.85 * 1.85,
      amount: 5000,
      etat: CouponState.PENDING,
      isDeleted: false,
      isPaid: false,
      tournoi: tournament,
    }));
    couponRows.push(coupon);

    couponBetRows.push(
      couponBetRepo.create({ coupon, bet: betA, selectedOptions: { V1: 1.85 }, status: BetStatus.PENDING }),
      couponBetRepo.create({ coupon, bet: betB, selectedOptions: { OUI: 1.75 }, status: BetStatus.PENDING }),
    );

    // 1 pronostic + 1 pari simple par tournoi.
    const match = tournamentMatches[1];
    pronoRows.push(pronoRepo.create({
      account,
      match,
      homeScore: 1,
      awayScore: 0,
      date: new Date(),
      etat: PronoState.UNKNOW,
    }));

    parisRows.push(parisRepo.create({
      account,
      match,
      type: 'V1',
      state: 'Pending',
      odd: 1.85,
      amount: 1000,
      potentialGain: 1850,
      isWon: false,
      isPaid: false,
    }));

    // 1 vote MVP sur le premier match terminé.
    const inscription = tournamentContext.get(tournament.id)!.teamPlayers[5];
    mvpRows.push(mvpRepo.create({
      account,
      match: tournamentMatches[0],
      inscription,
      amount: 100,
    }));
  }

  await ticketRepo.save(ticketRows);
  await couponBetRepo.save(couponBetRows);
  await pronoRepo.save(pronoRows);
  await parisRepo.save(parisRows);
  await mvpRepo.save(mvpRows);

  // ---------------------------------------------------------------------------
  // 8. INFOS / OTP / FORGOT PASSWORD / PASSWORD HISTORY
  // ---------------------------------------------------------------------------
  console.log('📰 Création des infos et données techniques...');
  const infoRows: InfoEntity[] = [];
  for (let i = 0; i < tournaments.length; i++) {
    infoRows.push(infoRepo.create({
      image: `https://api.dicebear.com/9.x/shapes/svg?seed=news-${i}`,
      title: `${tournaments[i].name} : lancement de la compétition`,
      desc: `La compétition ${tournaments[i].name} est ouverte. Consultez les équipes, matchs, résultats et actualités depuis l'application.`,
      tournoi: tournaments[i],
    }));
    infoRows.push(infoRepo.create({
      image: `https://api.dicebear.com/9.x/shapes/svg?seed=match-${i}`,
      title: `Calendrier publié pour ${tournaments[i].name}`,
      desc: 'Le calendrier des phases de poule et des phases finales est disponible.',
      tournoi: tournaments[i],
    }));
  }
  await infoRepo.save(infoRows);

  await otpRepo.save(users.slice(0, 10).map((account, i) => otpRepo.create({
    code: String(100000 + i),
    phone: account.phone,
    email: account.email,
    isVerified: i < 3,
    expiresAt: new Date(Date.now() + 10 * 60 * 1000),
  })));

  await forgotRepo.save(users.slice(0, 5).map((account, i) => forgotRepo.create({
    code: `RESET${1000 + i}`,
    email: account.email!,
    createdAt: new Date(),
    updatedAt: new Date(),
  })));

  await passwordRepo.save(users.slice(0, 10).map((account) => passwordRepo.create({
    pass: account.password!,
    createdAt: new Date(),
    updatedAt: new Date(),
  })));

  // ---------------------------------------------------------------------------
  // 9. Export pratique pour Flutter / Postman / tests
  // ---------------------------------------------------------------------------
  const credentials = [
    {
      role: 'SUPER_ADMIN',
      email: superAdmin.email,
      password: PASSWORDS.superAdmin,
      accountId: superAdmin.id,
    },
    ...adminAccounts.map((account, index) => ({
      role: 'ORGANIZATION_ADMIN',
      organization: organizations[index].name,
      email: account.email,
      password: PASSWORDS.orgAdmin,
      accountId: account.id,
    })),
    {
      role: 'USER',
      email: users[0].email,
      password: PASSWORDS.user,
      accountId: users[0].id,
    },
  ];

  const exportData = {
    generatedAt: new Date().toISOString(),
    credentials,
    counts: {
      accounts: await accountRepo.count(),
      organizations: await orgRepo.count(),
      organizationMembers: await orgMemberRepo.count(),
      tournaments: await tournoiRepo.count(),
      tournamentMembers: await tournoiMemberRepo.count(),
      teams: await teamRepo.count(),
      poules: await pouleRepo.count(),
      players: await playerRepo.count(),
      teamPlayers: await teamPlayerRepo.count(),
      arbitres: await arbitreRepo.count(),
      matches: await matchRepo.count(),
      matchEvents: await eventRepo.count(),
      bets: await betRepo.count(),
      coupons: await couponRepo.count(),
      couponBets: await couponBetRepo.count(),
      tickets: await ticketRepo.count(),
      transactions: await transactionRepo.count(),
      pronostics: await pronoRepo.count(),
      paris: await parisRepo.count(),
      mvpVotes: await mvpRepo.count(),
      infos: await infoRepo.count(),
      otp: await otpRepo.count(),
      forgotpass: await forgotRepo.count(),
      passwords: await passwordRepo.count(),
    },
    organizations: organizations.map((o) => ({ id: o.id, name: o.name, slug: o.slug })),
    tournaments: tournaments.map((t) => ({ id: t.id, name: t.name, slug: t.slug, organizationId: t.organization?.id })),
  };

  fs.writeFileSync(
    path.join(__dirname, 'mock_dataset.json'),
    JSON.stringify(exportData, null, 2),
    'utf8',
  );

  console.log('');
  console.log('✅ SEED TERMINÉ');
  console.log(`   Accounts             : ${exportData.counts.accounts}`);
  console.log(`   Organisations        : ${exportData.counts.organizations}`);
  console.log(`   Tournois             : ${exportData.counts.tournaments}`);
  console.log(`   Équipes              : ${exportData.counts.teams}`);
  console.log(`   Joueurs              : ${exportData.counts.players}`);
  console.log(`   Matchs               : ${exportData.counts.matches}`);
  console.log(`   Bets                 : ${exportData.counts.bets}`);
  console.log(`   Coupons              : ${exportData.counts.coupons}`);
  console.log('');
  console.log('🔐 SUPER ADMIN');
  console.log(`   email    : ${superAdmin.email}`);
  console.log(`   password : ${PASSWORDS.superAdmin}`);
  console.log('');
  console.log('🔐 ADMINS ORGANISATIONS');
  adminAccounts.forEach((account, i) => {
    console.log(`   ${organizations[i].name}`);
    console.log(`      email    : ${account.email}`);
    console.log(`      password : ${PASSWORDS.orgAdmin}`);
  });
  console.log('');
  console.log(`📄 Dataset : ${path.join(__dirname, 'mock_dataset.json')}`);
}

seed()
  .catch((error) => {
    console.error('❌ Seed échoué :', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (AppDataSource.isInitialized) {
      await AppDataSource.destroy();
    }
  });