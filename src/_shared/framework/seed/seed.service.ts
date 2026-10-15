import { Injectable, Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';
import * as bcrypt from 'bcryptjs';

import { AccountEntity } from '../../../account/framework/database/schema/account.entity';
import { PlatformRole, SexEnum } from '../../../account/domain/account.enum';
import { OrganizationEntity } from '../../../organization/framework/database/schema/organization.entity';
import { OrganizationMemberEntity, OrganizationRole } from '../../../organization/framework/database/schema/organization_member.entity';
import { OrganizationAccountEntity } from '../../../organizationAccount/framework/database/schema/organization_account.entity';
import { TournoiEntity } from '../../../tournoi/framework/database/schema/tournoi.entity';
import { PouleEntity } from '../../../poule/framework/database/schema/poule.entity';
import { TeamEntity } from '../../../team/framework/database/schema/team.entity';
import { PlayerEntity } from '../../../player/framework/database/schema/player.entity';
import { TeamPlayerEntity } from '../../../player/framework/database/schema/team-player.entity';
import { ArbitreEntity } from '../../../arbitre/framework/database/schema/arbitre.entity';
import { RoleArbitre } from '../../../arbitre/domain';
import { MatchEntity } from '../../../match/framework/database/schema/match.entity';
import { MatchEventEntity } from '../../../matchEvents/framework/database/schema/match.event.entity';
import { HalfPauseState, MatchState, MatchType } from '../../../match/domain/match.enum';
import { BetEntity } from '../../../bet/framework/schema/bet.entity';
import { CategoryName } from '../../../bet/domain';
import { CouponEntity } from '../../../coupon/framework/schema/coupon.entity';
import { CouponState } from '../../../coupon/domain';
import { CouponBetEntity } from '../../../couponBet/framework/schema/coupon_bet.entity';
import { BetStatus } from '../../../couponBet/domain';
import { TournoiCouponEntity } from '../../../tournoiCoupon/framework/schema/tournoi_coupon.entity';
import { TournoiCouponState } from '../../../tournoiCoupon/domain';
import { TournoiCouponBetEntity } from '../../../tournoiCouponBet/framework/schema/tournoi_coupon_bet.entity';
import { TicketEntity } from '../../../ticket/framework/database/schema/ticket.entity';
import { TicketDuration, TicketPosition, TicketState, TicketType } from '../../../ticket/domain/ticket.enum';

@Injectable()
export class SeedService {
  private readonly logger = new Logger(SeedService.name);

  constructor(private readonly dataSource: DataSource) {}

  async seedDatabase() {
    this.logger.log('Starting full database seed...');

    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      // 1. CLEAR DATABASE
      this.logger.log('Clearing existing database tables...');
      const tablesToTruncate = [
        'match_events',
        'tournoi_coupon_bets',
        'tournoi_coupons',
        'coupon_bets',
        'coupons',
        'bets',
        'tickets',
        'matchs_arbitres',
        'matchs',
        'team_players',
        'players',
        'teams',
        'poules',
        'arbitres',
        'tournoi_member',
        'tournois',
        'organization_member',
        'organization_account',
        'organization',
        'accounts',
      ];

      for (const table of tablesToTruncate) {
        await queryRunner.query(`TRUNCATE TABLE "${table}" CASCADE;`);
      }

      const defaultPassword = await bcrypt.hash('Password123!', 10);

      // 2. CREATE ACCOUNTS
      this.logger.log('Seeding Accounts...');
      const superAdmin = queryRunner.manager.create(AccountEntity, {
        firstname: 'Super',
        lastname: 'Admin',
        email: 'superadmin@zemoz.com',
        phone: '+22890000000',
        solde: 1000000,
        sex: SexEnum.MALE,
        country: 'Togo',
        isActivated: true,
        password: defaultPassword,
        platformRole: PlatformRole.SUPER_ADMIN,
      });

      const zemozAdminAcc = queryRunner.manager.create(AccountEntity, {
        firstname: 'Admin',
        lastname: 'ZEMOZ',
        email: 'admin.zemoz@zemoz.com',
        phone: '+22890111111',
        solde: 500000,
        sex: SexEnum.MALE,
        country: 'Togo',
        isActivated: true,
        password: defaultPassword,
        platformRole: PlatformRole.USER,
      });

      const beLigueAdminAcc = queryRunner.manager.create(AccountEntity, {
        firstname: 'Admin',
        lastname: 'BÈ LIGUE',
        email: 'admin.beligue@beligue.com',
        phone: '+22890222222',
        solde: 300000,
        sex: SexEnum.MALE,
        country: 'Togo',
        isActivated: true,
        password: defaultPassword,
        platformRole: PlatformRole.USER,
      });

      const av2mAdminAcc = queryRunner.manager.create(AccountEntity, {
        firstname: 'Admin',
        lastname: 'AV2M',
        email: 'admin.av2m@av2m.com',
        phone: '+22890333333',
        solde: 250000,
        sex: SexEnum.MALE,
        country: 'Togo',
        isActivated: true,
        password: defaultPassword,
        platformRole: PlatformRole.USER,
      });

      const user1 = queryRunner.manager.create(AccountEntity, {
        firstname: 'Koffi',
        lastname: 'Agbégnyigan',
        email: 'user1@gmail.com',
        phone: '+22891111111',
        solde: 50000,
        sex: SexEnum.MALE,
        country: 'Togo',
        isActivated: true,
        password: defaultPassword,
        platformRole: PlatformRole.USER,
      });

      const user2 = queryRunner.manager.create(AccountEntity, {
        firstname: 'Ablavi',
        lastname: 'Mensah',
        email: 'user2@gmail.com',
        phone: '+22892222222',
        solde: 30000,
        sex: SexEnum.FEMALE,
        country: 'Togo',
        isActivated: true,
        password: defaultPassword,
        platformRole: PlatformRole.USER,
      });

      const user3 = queryRunner.manager.create(AccountEntity, {
        firstname: 'Komi',
        lastname: 'Dossou',
        email: 'user3@gmail.com',
        phone: '+22893333333',
        solde: 15000,
        sex: SexEnum.MALE,
        country: 'Togo',
        isActivated: true,
        password: defaultPassword,
        platformRole: PlatformRole.USER,
      });

      await queryRunner.manager.save([
        superAdmin,
        zemozAdminAcc,
        beLigueAdminAcc,
        av2mAdminAcc,
        user1,
        user2,
        user3,
      ]);

      // 3. CREATE ORGANIZATIONS
      this.logger.log('Seeding Organizations...');
      const orgZemoz = queryRunner.manager.create(OrganizationEntity, {
        name: 'Association ZEMOZ',
        slug: 'association-zemoz',
        description: 'Organisation sportive et événementielle ZEMOZ Togo',
        status: 'ACTIVE',
        logo: 'https://res.cloudinary.com/zemoz/image/upload/v1/logos/zemoz.png',
      });

      const orgBeLigue = queryRunner.manager.create(OrganizationEntity, {
        name: 'Association Bè Ligue',
        slug: 'association-be-ligue',
        description: 'Association de promotion du football de quartier à Bè',
        status: 'ACTIVE',
        logo: 'https://res.cloudinary.com/zemoz/image/upload/v1/logos/beligue.png',
      });

      const orgAv2m = queryRunner.manager.create(OrganizationEntity, {
        name: 'Association AV2M',
        slug: 'association-av2m',
        description: 'Association Volontaires pour un Monde Meilleur (AV2M)',
        status: 'ACTIVE',
        logo: 'https://res.cloudinary.com/zemoz/image/upload/v1/logos/av2m.png',
      });

      await queryRunner.manager.save([orgZemoz, orgBeLigue, orgAv2m]);

      // 4. ORGANIZATION MEMBERS & ACCOUNTS (Note: OrganizationAccountSubscriber auto-creates account on org insert)
      await queryRunner.manager.save([
        queryRunner.manager.create(OrganizationMemberEntity, {
          organization: orgZemoz,
          account: zemozAdminAcc,
          role: OrganizationRole.OWNER,
          isActive: true,
        }),
        queryRunner.manager.create(OrganizationMemberEntity, {
          organization: orgBeLigue,
          account: beLigueAdminAcc,
          role: OrganizationRole.OWNER,
          isActive: true,
        }),
        queryRunner.manager.create(OrganizationMemberEntity, {
          organization: orgAv2m,
          account: av2mAdminAcc,
          role: OrganizationRole.OWNER,
          isActive: true,
        }),
      ]);

      // Update tresorerie for auto-created OrganizationAccounts
      const zemozOrgAccount = await queryRunner.manager.findOne(OrganizationAccountEntity, {
        where: { organization: { id: orgZemoz.id } },
      });
      if (zemozOrgAccount) {
        zemozOrgAccount.tresorerie = 1500000;
        zemozOrgAccount.expositionOuverte = 120000;
        await queryRunner.manager.save(zemozOrgAccount);
      }

      const beLigueOrgAccount = await queryRunner.manager.findOne(OrganizationAccountEntity, {
        where: { organization: { id: orgBeLigue.id } },
      });
      if (beLigueOrgAccount) {
        beLigueOrgAccount.tresorerie = 500000;
        beLigueOrgAccount.expositionOuverte = 0;
        await queryRunner.manager.save(beLigueOrgAccount);
      }

      const av2mOrgAccount = await queryRunner.manager.findOne(OrganizationAccountEntity, {
        where: { organization: { id: orgAv2m.id } },
      });
      if (av2mOrgAccount) {
        av2mOrgAccount.tresorerie = 400000;
        av2mOrgAccount.expositionOuverte = 0;
        await queryRunner.manager.save(av2mOrgAccount);
      }

      // 5. TOURNAMENTS
      this.logger.log('Seeding Tournaments...');
      const tournoiZemoz2025 = queryRunner.manager.create(TournoiEntity, {
        name: 'Tournoi ZEMOZ 2025',
        editionName: 'Édition 2025',
        edition: 2025,
        annee: new Date('2025-06-01'),
        slug: 'tournoi-zemoz-2025',
        status: 'TERMINER',
        ticketsEnabled: true,
        bettingEnabled: true,
        organization: orgZemoz,
      });

      const tournoiZemoz2026 = queryRunner.manager.create(TournoiEntity, {
        name: 'Tournoi ZEMOZ 2026',
        editionName: 'Édition 2026',
        edition: 2026,
        annee: new Date('2026-06-01'),
        slug: 'tournoi-zemoz-2026',
        status: 'ACTIVE',
        ticketsEnabled: true,
        bettingEnabled: true,
        organization: orgZemoz,
      });

      const tournoiAv2m2026 = queryRunner.manager.create(TournoiEntity, {
        name: 'Tournoi "Foot et Changement de Comportement" (TFCC)',
        editionName: 'Édition 2026',
        edition: 2026,
        annee: new Date('2026-07-15'),
        slug: 'tfcc-2026',
        status: 'ACTIVE',
        ticketsEnabled: true,
        bettingEnabled: false, // AV2M: Tickets ONLY
        organization: orgAv2m,
      });

      const tournoiBeLigue2026 = queryRunner.manager.create(TournoiEntity, {
        name: 'Tournoi Bè Ligue Pro',
        editionName: 'Édition 2026',
        edition: 2026,
        annee: new Date('2026-08-01'),
        slug: 'be-ligue-pro-2026',
        status: 'ACTIVE',
        ticketsEnabled: true,
        bettingEnabled: false, // Bè Ligue: Tickets ONLY
        organization: orgBeLigue,
      });

      await queryRunner.manager.save([
        tournoiZemoz2025,
        tournoiZemoz2026,
        tournoiAv2m2026,
        tournoiBeLigue2026,
      ]);

      const tournamentsList = [
        { tournoi: tournoiZemoz2025, prefix: 'Z25', hasBets: true },
        { tournoi: tournoiZemoz2026, prefix: 'Z26', hasBets: true },
        { tournoi: tournoiAv2m2026, prefix: 'TFCC', hasBets: false },
        { tournoi: tournoiBeLigue2026, prefix: 'BEL', hasBets: false },
      ];

      const allMatchesForTickets: MatchEntity[] = [];
      const zemozMatchesForBets: { match: MatchEntity; tournoi: TournoiEntity }[] = [];

      for (const tConfig of tournamentsList) {
        const { tournoi, prefix, hasBets } = tConfig;
        this.logger.log(`Processing Tournament: ${tournoi.name} (${tournoi.editionName})`);

        // 6. POULES & 32 TEAMS PER TOURNAMENT
        const pouleNames = ['Poule A', 'Poule B', 'Poule C', 'Poule D', 'Poule E', 'Poule F', 'Poule G', 'Poule H'];
        const savedPoules: PouleEntity[] = [];

        for (const pName of pouleNames) {
          const poule = queryRunner.manager.create(PouleEntity, {
            name: pName,
            tournoi,
          });
          savedPoules.push(await queryRunner.manager.save(poule));
        }

        // Create 32 teams for this tournament
        const tournamentTeams: TeamEntity[] = [];
        let teamCounter = 1;

        for (const poule of savedPoules) {
          for (let i = 1; i <= 4; i++) {
            const teamName = `${prefix} FC ${poule.name.split(' ')[1]}${i} (${prefix}-${teamCounter})`;
            const team = queryRunner.manager.create(TeamEntity, {
              name: teamName,
              coach: `Coach ${prefix}-${teamCounter}`,
              commune: `Quartier ${poule.name.split(' ')[1]}`,
              logo: `https://res.cloudinary.com/zemoz/image/upload/v1/teams/${prefix}_${teamCounter}.png`,
              poule: poule,
              tournoi: tournoi,
              points: 0,
              matchJoues: 0,
              butMarques: 0,
              butConcedes: 0,
            });
            const savedTeam = await queryRunner.manager.save(team);
            tournamentTeams.push(savedTeam);

            // Create 11 Players per Team
            const teamPlayers: TeamPlayerEntity[] = [];
            for (let pNum = 1; pNum <= 11; pNum++) {
              const player = queryRunner.manager.create(PlayerEntity, {
                name: `Joueur ${pNum} (${savedTeam.name})`,
                age: 18 + (pNum % 10),
                phone: `+22899${teamCounter.toString().padStart(2, '0')}${pNum.toString().padStart(2, '0')}`,
                avatar: `https://res.cloudinary.com/zemoz/image/upload/v1/players/${prefix}_${teamCounter}_${pNum}.png`,
              });
              const savedPlayer = await queryRunner.manager.save(player);

              const teamPlayer = queryRunner.manager.create(TeamPlayerEntity, {
                player: savedPlayer,
                team: savedTeam,
                numeroMaillot: pNum,
                poste: pNum === 1 ? 'GARDIEN' : pNum <= 4 ? 'DEFENSEUR' : pNum <= 8 ? 'MILIEU' : 'ATTAQUANT',
                buts: 0,
                passes: 0,
                statut: 'ACTIF',
              });
              teamPlayers.push(teamPlayer);
            }
            await queryRunner.manager.save(teamPlayers);
            teamCounter++;
          }
        }

        // 7. REFEREES FOR TOURNAMENT
        const arbitres: ArbitreEntity[] = [];
        for (let a = 1; a <= 4; a++) {
          const arbitre = queryRunner.manager.create(ArbitreEntity, {
            name: `Arbitre ${prefix} ${a}`,
            phone: `+2289800000${a}`,
            avatar: `https://res.cloudinary.com/zemoz/image/upload/v1/arbitres/${prefix}_${a}.png`,
            role: a % 2 === 1 ? RoleArbitre.PRINCIPAL : RoleArbitre.TOUCHE,
            tournoi,
          });
          arbitres.push(await queryRunner.manager.save(arbitre));
        }

        // 8. GROUP MATCHES (6 matches per poule x 8 poules = 48 group matches)
        const tournamentMatches: MatchEntity[] = [];

        for (const poule of savedPoules) {
          const pTeams = tournamentTeams.filter(t => t.poule.id === poule.id);
          const pairs = [
            [pTeams[0], pTeams[1]],
            [pTeams[2], pTeams[3]],
            [pTeams[0], pTeams[2]],
            [pTeams[1], pTeams[3]],
            [pTeams[0], pTeams[3]],
            [pTeams[1], pTeams[2]],
          ];

          for (let mIdx = 0; mIdx < pairs.length; mIdx++) {
            const [home, away] = pairs[mIdx];
            const isCompleted = mIdx < 4;
            const homeScore = isCompleted ? Math.floor(Math.random() * 3) : 0;
            const awayScore = isCompleted ? Math.floor(Math.random() * 3) : 0;

            const match = queryRunner.manager.create(MatchEntity, {
              lieu: `Stade ${prefix} - Terrain ${poule.name.split(' ')[1]}`,
              type: MatchType.POULE,
              etat: isCompleted ? MatchState.TERMINER : MatchState.A_VENIR,
              journee: Math.floor(mIdx / 2) + 1,
              date: new Date(Date.now() + (mIdx - 3) * 86400000 * 2),
              home,
              away,
              scores: { home: homeScore, away: awayScore },
              poule,
              tournoi,
              arbitres: [arbitres[mIdx % arbitres.length]],
              halfPauseState: isCompleted ? HalfPauseState.SECOND_HALF : HalfPauseState.FIRST_HALF,
            });

            const savedMatch = await queryRunner.manager.save(match);
            tournamentMatches.push(savedMatch);
            allMatchesForTickets.push(savedMatch);

            if (hasBets) {
              zemozMatchesForBets.push({ match: savedMatch, tournoi });
            }

            // Generate Match Events for completed matches
            if (isCompleted) {
              const events: MatchEventEntity[] = [];
              const homePlayers = await queryRunner.manager.find(TeamPlayerEntity, {
                where: { team: { id: home.id } },
                relations: ['player'],
              });
              const awayPlayers = await queryRunner.manager.find(TeamPlayerEntity, {
                where: { team: { id: away.id } },
                relations: ['player'],
              });

              for (let g = 0; g < homeScore; g++) {
                const scoringPlayer = homePlayers[g % homePlayers.length].player;
                events.push(queryRunner.manager.create(MatchEventEntity, {
                  type: 'BUT',
                  equipe: home,
                  joueur: scoringPlayer,
                  minute: 12 + g * 25,
                  match: savedMatch,
                }));
              }

              for (let g = 0; g < awayScore; g++) {
                const scoringPlayer = awayPlayers[g % awayPlayers.length].player;
                events.push(queryRunner.manager.create(MatchEventEntity, {
                  type: 'BUT',
                  equipe: away,
                  joueur: scoringPlayer,
                  minute: 28 + g * 30,
                  match: savedMatch,
                }));
              }

              if (homePlayers.length > 0) {
                events.push(queryRunner.manager.create(MatchEventEntity, {
                  type: 'CARTON JAUNE',
                  equipe: home,
                  joueur: homePlayers[1].player,
                  minute: 44,
                  match: savedMatch,
                }));
              }
              if (awayPlayers.length > 0) {
                events.push(queryRunner.manager.create(MatchEventEntity, {
                  type: 'CARTON JAUNE',
                  equipe: away,
                  joueur: awayPlayers[2].player,
                  minute: 67,
                  match: savedMatch,
                }));
              }

              await queryRunner.manager.save(events);
            }
          }
        }

        // 9. KNOCKOUT MATCHES (8th, 1/4, 1/2, Finale)
        for (let k = 0; k < 8; k++) {
          const home = tournamentTeams[k * 2];
          const away = tournamentTeams[k * 2 + 1];
          const koMatch = queryRunner.manager.create(MatchEntity, {
            lieu: `Stade Municipal ${prefix}`,
            type: MatchType.HUITIEME,
            etat: MatchState.A_VENIR,
            journee: 5,
            date: new Date(Date.now() + (10 + k) * 86400000),
            home,
            away,
            scores: { home: 0, away: 0 },
            tournoi,
            arbitres: [arbitres[k % arbitres.length]],
          });
          const savedKo = await queryRunner.manager.save(koMatch);
          allMatchesForTickets.push(savedKo);
          if (hasBets) {
            zemozMatchesForBets.push({ match: savedKo, tournoi });
          }
        }

        for (let k = 0; k < 4; k++) {
          const home = tournamentTeams[k * 4];
          const away = tournamentTeams[k * 4 + 2];
          const koMatch = queryRunner.manager.create(MatchEntity, {
            lieu: `Stade Municipal ${prefix}`,
            type: MatchType.QUART,
            etat: MatchState.A_VENIR,
            journee: 6,
            date: new Date(Date.now() + (18 + k) * 86400000),
            home,
            away,
            scores: { home: 0, away: 0 },
            tournoi,
            arbitres: [arbitres[k % arbitres.length]],
          });
          const savedKo = await queryRunner.manager.save(koMatch);
          allMatchesForTickets.push(savedKo);
          if (hasBets) {
            zemozMatchesForBets.push({ match: savedKo, tournoi });
          }
        }

        for (let k = 0; k < 2; k++) {
          const home = tournamentTeams[k * 8];
          const away = tournamentTeams[k * 8 + 4];
          const koMatch = queryRunner.manager.create(MatchEntity, {
            lieu: `Stade Municipal ${prefix}`,
            type: MatchType.DEMI,
            etat: MatchState.A_VENIR,
            journee: 7,
            date: new Date(Date.now() + (24 + k) * 86400000),
            home,
            away,
            scores: { home: 0, away: 0 },
            tournoi,
            arbitres: [arbitres[k % arbitres.length]],
          });
          const savedKo = await queryRunner.manager.save(koMatch);
          allMatchesForTickets.push(savedKo);
          if (hasBets) {
            zemozMatchesForBets.push({ match: savedKo, tournoi });
          }
        }

        const finaleMatch = queryRunner.manager.create(MatchEntity, {
          lieu: `Grand Stade ${prefix}`,
          type: MatchType.FINALE,
          etat: MatchState.A_VENIR,
          journee: 8,
          date: new Date(Date.now() + 30 * 86400000),
          home: tournamentTeams[0],
          away: tournamentTeams[16],
          scores: { home: 0, away: 0 },
          tournoi,
          arbitres: [arbitres[0]],
        });
        const savedFinale = await queryRunner.manager.save(finaleMatch);
        allMatchesForTickets.push(savedFinale);
        if (hasBets) {
          zemozMatchesForBets.push({ match: savedFinale, tournoi });
        }
      }

      // 10. BETS & COUPONS (ONLY FOR ZEMOZ TOURNAMENTS)
      this.logger.log('Seeding Bets & Coupons for ZEMOZ tournaments...');
      const savedZemozBets: BetEntity[] = [];

      for (const item of zemozMatchesForBets.slice(0, 30)) {
        const bet1 = queryRunner.manager.create(BetEntity, {
          category: CategoryName.MATCH_RESULT,
          odds: { '1': 1.85, N: 3.2, '2': 4.1 },
          match: item.match,
          competition: item.tournoi,
          isActive: true,
        });

        const bet2 = queryRunner.manager.create(BetEntity, {
          category: CategoryName.BOTH_TEAMS_SCORE,
          odds: { '1': 1.8, '2': 1.9 },
          match: item.match,
          competition: item.tournoi,
          isActive: true,
        });

        const saved1 = await queryRunner.manager.save(bet1);
        const saved2 = await queryRunner.manager.save(bet2);
        savedZemozBets.push(saved1, saved2);
      }

      // User Coupons
      if (savedZemozBets.length >= 2) {
        const coupon1 = queryRunner.manager.create(CouponEntity, {
          account: user1,
          totalOdds: 3.6,
          gains: 3600,
          amount: 1000,
          etat: CouponState.PENDING,
          tournoi: tournoiZemoz2026,
        });
        const savedCoupon1 = await queryRunner.manager.save(coupon1);

        await queryRunner.manager.save([
          queryRunner.manager.create(CouponBetEntity, {
            coupon: savedCoupon1,
            bet: savedZemozBets[0],
            selectedOptions: { selection: 1, odd: 1.85 },
            status: BetStatus.PENDING,
          }),
          queryRunner.manager.create(CouponBetEntity, {
            coupon: savedCoupon1,
            bet: savedZemozBets[1],
            selectedOptions: { selection: 1, odd: 1.80 },
            status: BetStatus.PENDING,
          }),
        ]);

        const tournoiCoupon = queryRunner.manager.create(TournoiCouponEntity, {
          user: user2,
          totalOdds: 4.1,
          gains: 8200,
          amount: 2000,
          etat: TournoiCouponState.PENDING,
          tournoi: tournoiZemoz2026,
        });
        const savedTournoiCoupon = await queryRunner.manager.save(tournoiCoupon);

        await queryRunner.manager.save([
          queryRunner.manager.create(TournoiCouponBetEntity, {
            tournoiCoupon: savedTournoiCoupon,
            bet: savedZemozBets[0],
            selectedOptions: { selection: 2, odd: 4.1 },
            status: BetStatus.PENDING,
          }),
        ]);
      }

      // 11. TICKETS FOR ALL TOURNAMENTS
      this.logger.log('Seeding Tickets across all tournaments...');
      const ticketUsers = [user1, user2, user3];
      const tickets: TicketEntity[] = [];

      for (let t = 0; t < 15; t++) {
        const targetMatch = allMatchesForTickets[t % allMatchesForTickets.length];
        const ticket = queryRunner.manager.create(TicketEntity, {
          type: t % 3 === 0 ? TicketType.VIP : TicketType.STANDARD,
          duree: TicketDuration.SIMPLE,
          etat: TicketState.VALIDE,
          position: TicketPosition.SORTIE,
          amount: t % 3 === 0 ? 3000 : 1000,
          date: new Date(),
          code: `TK-${Math.floor(100000 + Math.random() * 900000)}`,
          qrCode: `QR-ZEMOZ-TICKET-${t + 1}-${targetMatch.id.substring(0, 8)}`,
          account: ticketUsers[t % ticketUsers.length],
          tournoi: targetMatch.tournoi,
          matchs: [targetMatch],
        });
        tickets.push(ticket);
      }
      await queryRunner.manager.save(tickets);

      await queryRunner.commitTransaction();
      this.logger.log('Database seeding completed successfully!');
      return { success: true, message: 'Base de données réinitialisée et alimentée avec succès.' };
    } catch (error) {
      this.logger.error('Error seeding database, rolling back transaction...', error);
      await queryRunner.rollbackTransaction();
      throw error;
    } finally {
      await queryRunner.release();
    }
  }
}
