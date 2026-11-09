
import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { TournoiCouponAccountDto, UpdateTournoiCouponDTO } from '../dto';
import { IUserRepository } from '../../../account/domain';
import { TournoiCouponFactory } from '../tournoi_coupon.factory';
import { IBetRepository } from '../../../bet/domain/data.abstract';
import { BetStatus } from '../../../couponBet/domain';
import { CategoryName } from '../../../bet/domain';
import { TournoiCoupon, TournoiCouponState } from '../../../tournoiCoupon/domain';
import { ITournoiCouponRepository } from '../../../tournoiCoupon/domain/data.abstract';
import { ITournoiCouponBetRepository, TournoiCouponBet } from '../../../tournoiCouponBet/domain';
import { ITournoiCouponService } from '../../../tournoiCoupon/app/module';
import { IMatchRepository, MatchType } from '../../../match/domain';
import { IPlayerRepository, ITeamPlayerRepository } from '../../../player/domain';
import { TournoiCouponEntity } from '../../../tournoiCoupon/framework/schema/tournoi_coupon.entity';
import { DataSource, EntityManager, FindOptionsWhere } from 'typeorm';
import { AccountEntity as UserEntity } from '../../../account/framework/database/schema/account.entity';
import { TournoiEntity } from '../../../tournoi/framework/database/schema/tournoi.entity';
import { OrganizationAccountEntity } from '../../../organizationAccount/framework/database/schema/organization_account.entity';
import { TournoiCouponBetEntity } from '../../../tournoiCouponBet/framework/schema/tournoi_coupon_bet.entity';
import { asMoney } from '../../../organizationAccount/domain';

import { TournoiCouponGateway } from './tournoi_coupon.gateway';
import { PaginatedResult, PaginationQuery, paginateQuery } from '../../../_shared/domain/pagination';

@Injectable()
export class TournoiCouponService implements ITournoiCouponService {
  private readonly logger = new Logger();

  constructor(
    private tournoiCouponsRepository: ITournoiCouponRepository,
    private userRepository: IUserRepository,
    private betRepository: IBetRepository,
    private tcpRepository: ITournoiCouponBetRepository,
    private matchRepository: IMatchRepository,
    private playerRepository: IPlayerRepository,
    private teamPlayerRepository: ITeamPlayerRepository,
    private dataSource: DataSource,
    private tournoiCouponGateway: TournoiCouponGateway,
  ) { }



  validatePendingCoupons(): Promise<any> {
    throw new Error('Method not implemented.');
  }

  // Récupérer tous les coupons avec relations
  async fetchAll(query?: PaginationQuery, accountId?: string): Promise<PaginatedResult<TournoiCoupon>> {
    const where: FindOptionsWhere<TournoiCouponEntity> = {};
    if (query?.tournoiId) where.tournoi = { id: query.tournoiId };
    if (accountId) where.user = { id: accountId };
    return await paginateQuery(this.tournoiCouponsRepository.tournoiCoupons, query, {
      where,
      relations: {
        user: true,
        tournoi: { organization: true },
        tournoiCouponBets: {
          bet: { match: true, competition: true },
        },
      },
      order: { createdAt: 'DESC' },
    });
  }

  async fetchByOrganization(
    organizationId: string,
    query?: PaginationQuery,
  ): Promise<PaginatedResult<TournoiCoupon>> {
    const where: FindOptionsWhere<TournoiCouponEntity> = {
      tournoi: { organization: { id: organizationId } },
    };
    if (query?.tournoiId) {
      where.tournoi = { id: query.tournoiId, organization: { id: organizationId } };
    }
    return await paginateQuery(this.tournoiCouponsRepository.tournoiCoupons, query, {
      where,
      relations: {
        user: true,
        tournoi: { organization: true },
        tournoiCouponBets: { bet: { match: true, competition: true } },
      },
      order: { createdAt: 'DESC' },
    });
  }

  async fetchOne(id: string, accountId?: string): Promise<TournoiCoupon> {
    const coupon = await this.tournoiCouponsRepository.tournoiCoupons.findOne({
      where: { id, ...(accountId && { user: { id: accountId } }) },
      relations: {
        user: true,
        tournoi: { organization: true },
        tournoiCouponBets: { bet: { match: true, competition: true } },
      },
    });
    if (!coupon) throw new NotFoundException('Coupon non trouvé');
    return coupon;
  }

  /* ================= SEARCH ================= */
  async search(data: Partial<TournoiCoupon>, accountId?: string): Promise<TournoiCoupon> {
    return await this.tournoiCouponsRepository.tournoiCoupons.findOne({
      where: { ...data, ...(accountId && { user: { id: accountId } }) },
      relations: {
        user: true,
        tournoi: { organization: true },
        tournoiCouponBets: { bet: { match: true, competition: true } },
      },
    });
  }

  // Ajouter un coupon avec ses CouponBets
  async add(data: TournoiCouponAccountDto): Promise<TournoiCoupon> {
    const { amount, user, tournoiCouponBets } = data;

    const userExisted = await this.userRepository.users.findOneByID(user);
    if (!userExisted) throw new NotFoundException('Utilisateur non trouvé');

    if (amount < 100 || amount > 100000)
      throw new BadRequestException('Mise invalide (100 à 100000)');

    if (amount > asMoney(userExisted.solde))
      throw new BadRequestException('Solde insuffisant');

    let totalOdds = 1;
    let detectedTournoiId: string | null = null;

    const betsEntities: TournoiCouponBet[] = [];
    for (const cp of tournoiCouponBets) {
      // @ts-ignore
      const betId = typeof cp.bet === 'string' ? cp.bet : cp.bet.id;
      const betExisted = await this.betRepository.bets.findOne({
        where: { id: betId },
        relations: { competition: true, match: { tournoi: true } },
      });
      if (!betExisted) throw new NotFoundException('Bet non trouvé');

      const betTournoi = betExisted.competition || betExisted.match?.tournoi;
      if (!detectedTournoiId && betTournoi?.id) {
        detectedTournoiId = betTournoi.id;
      }

      if (betTournoi && detectedTournoiId && betTournoi.id !== detectedTournoiId) {
        throw new BadRequestException("Tous les paris d'un coupon doivent appartenir au même tournoi");
      }

      if (betTournoi && betTournoi.bettingEnabled === false) {
        throw new BadRequestException(`Les paris sont désactivés pour le tournoi "${betTournoi.name || betTournoi.id}"`);
      }

      for (const key of Object.keys(cp.selectedOptions)) {
        if (!(key in betExisted.odds))
          throw new BadRequestException(`Option ${key} invalide pour ce bet`);
      }

      const selectedOdds = Object.values(cp.selectedOptions)[0];
      totalOdds *= selectedOdds;

      betsEntities.push({
        ...cp,
        bet: betExisted,
        status: BetStatus.PENDING,
      } as TournoiCouponBet);
    }

    if (!detectedTournoiId) {
      throw new BadRequestException("Le coupon doit être rattaché à un tournoi d'une organisation");
    }

    const gains = totalOdds * amount;

    return await this.dataSource.transaction(async (manager) => {
      const lockedUser = await manager
        .createQueryBuilder(UserEntity, 'u')
        .setLock('pessimistic_write')
        .where('u.id = :id', { id: userExisted.id })
        .getOne();

      if (!lockedUser) throw new NotFoundException('Utilisateur non trouvé');
      if (amount > asMoney(lockedUser.solde)) {
        throw new BadRequestException('Solde insuffisant');
      }

      const tournoi = await manager.findOne(TournoiEntity, {
        where: { id: detectedTournoiId },
        relations: { organization: true },
      });
      if (!tournoi?.organization?.id) {
        throw new BadRequestException("Le tournoi n'est rattaché à aucune organisation");
      }

      const organizationAccount = await this.lockOrganizationAccount(
        manager,
        tournoi.organization.id,
      );

      lockedUser.solde = asMoney(lockedUser.solde) - amount;
      organizationAccount.tresorerie = asMoney(organizationAccount.tresorerie) + amount;
      organizationAccount.expositionOuverte =
        asMoney(organizationAccount.expositionOuverte) + (gains - amount);

      await manager.save(lockedUser);
      await manager.save(organizationAccount);

      const created = manager.create(
        TournoiCouponEntity,
        await TournoiCouponFactory.create({ ...data, totalOdds, gains } as any, lockedUser),
      );
      created.tournoi = tournoi;
      const tournoiCouponEntity = await manager.save(created);

      for (const cp of betsEntities) {
        const betRow = manager.create(TournoiCouponBetEntity, {
          ...cp,
          tournoiCoupon: tournoiCouponEntity,
        } as TournoiCouponBetEntity);
        await manager.save(betRow);
      }

      return tournoiCouponEntity;
    });
  }

  // Modifier un coupon
  async edit(data: UpdateTournoiCouponDTO): Promise<TournoiCoupon> {
    const coupon = await this.tournoiCouponsRepository.tournoiCoupons.findOne({
      where: { id: data.id },
      relations: { user: true, tournoiCouponBets: true },
    });
    if (!coupon) throw new NotFoundException();

    return await this.tournoiCouponsRepository.tournoiCoupons.update(
      TournoiCouponFactory.update(coupon, data),
    );
  }


  // Récupérer tous les coupons avec relations
  async getPendingCoupons(): Promise<TournoiCoupon[]> {
    return await this.tournoiCouponsRepository.tournoiCoupons.find({
      where: { etat: TournoiCouponState.PENDING },
      relations: {
        user: true,
        tournoi: { organization: true },
        tournoiCouponBets: {
          bet: { match: true, competition: true },
        },
      },
      order: { createdAt: 'DESC' },
    });
  }

  /* ================= SET STATE ================= */
  async setState(id: string): Promise<boolean> {
    // Implement logic to set state manually if needed, or return false
    return false;
  }

  /* ================= REMOVE (Soft Delete) ================= */
  async remove(id: string): Promise<boolean> {
    try {
      return await this.dataSource.transaction(async (manager) => {
        const lockedCoupon = await manager
          .createQueryBuilder(TournoiCouponEntity, 'c')
          .setLock('pessimistic_write')
          .where('c.id = :id', { id })
          .getOne();

        if (!lockedCoupon) {
          this.logger.warn(`remove: TournoiCoupon ${id} non trouvé`);
          return false;
        }

        if (lockedCoupon.isDeleted) {
          return true;
        }

        if (lockedCoupon.etat === TournoiCouponState.PENDING && !lockedCoupon.isPaid) {
          const couponRel = await manager.findOne(TournoiCouponEntity, {
            where: { id },
            relations: { user: true, tournoi: { organization: true } },
          });
          const userId = couponRel?.user?.id;
          if (userId) {
            const lockedUser = await manager
              .createQueryBuilder(UserEntity, 'u')
              .setLock('pessimistic_write')
              .where('u.id = :id', { id: userId })
              .getOne();
            if (lockedUser) {
              lockedUser.solde = asMoney(lockedUser.solde) + asMoney(lockedCoupon.amount);
              await manager.save(lockedUser);
            }
          }

          const organizationId = couponRel?.tournoi?.organization?.id;
          if (organizationId) {
            const organizationAccount = await this.lockOrganizationAccount(manager, organizationId);
            const stake = asMoney(lockedCoupon.amount);
            const gains = asMoney(lockedCoupon.gains);
            organizationAccount.tresorerie = asMoney(organizationAccount.tresorerie) - stake;
            organizationAccount.expositionOuverte =
              asMoney(organizationAccount.expositionOuverte) - (gains - stake);
            await manager.save(organizationAccount);
          }
        }

        lockedCoupon.isDeleted = true;
        await manager.save(lockedCoupon);
        this.logger.log(`🗑️ TournoiCoupon ${id} marqué comme supprimé (soft delete)`);
        return true;
      });
    } catch (error) {
      this.logger.error(error.message, 'ERROR::TournoiCouponService.remove');
      throw error;
    }
  }

  // async checkCoupons(): Promise<void> {
  //   const pendingCoupons = await this.tournoiCouponsRepository.tournoiCoupons.find({
  //     where: { etat: TournoiCouponState.PENDING },
  //     relations: {
  //       tournoiCouponBets: { bet: true },
  //       user: true,
  //     },
  //   });

  //   // WINNER
  //   const finalMatch = await this.matchRepository.matchs.findOne({
  //     where: { type: MatchType.FINALE },
  //     relations: { home: true, away: true },
  //   });

  //   if (!finalMatch) return;

  //   const winnerTeam = (finalMatch.homePenalty !== null && finalMatch.awayPenalty !== null && 
  //                     (finalMatch.homePenalty > 0 || finalMatch.awayPenalty > 0 || 
  //                       finalMatch.homePenalty !== finalMatch.awayPenalty))
  //     ? finalMatch.homePenalty > finalMatch.awayPenalty
  //       ? finalMatch.home.id
  //       : finalMatch.away.id
  //     : finalMatch.scores.home > finalMatch.scores.away
  //       ? finalMatch.home.id
  //       : finalMatch.away.id;

  //   // Meilleur buteur
  //   const topScorer = await this.playerRepository.players.findOne({
  //     order: { buts: 'DESC' },
  //   });

  //   // Meilleur passeur
  //   const topAssist = await this.playerRepository.players.findOne({
  //     order: { passes: 'DESC' },
  //   });

  //   for (const coupon of pendingCoupons) {
  //     await this.dataSource.transaction(
  //       async (manager) => {
  //         // Recharger le coupon avec verrouillage
  //         const lockedCoupon = await manager.findOne(TournoiCouponEntity, {
  //           where: { id: coupon.id },
  //           relations: {
  //             tournoiCouponBets: { bet: true },
  //             user: true,
  //           },
  //           lock: { mode: 'pessimistic_write' },
  //         });

  //         if (!lockedCoupon) return;

  //         //  Sécurité anti double paiement
  //         if (lockedCoupon.isPaid || lockedCoupon.etat !== TournoiCouponState.PENDING) {
  //           return;
  //         }

  //         let hasLost = false;
  //         let hasPending = false;

  //         for (const couponBet of lockedCoupon.tournoiCouponBets) {
  //           const bet = couponBet.bet;
  //           const selected = Object.keys(couponBet.selectedOptions)[0];

  //           let resultValue: string | null = null;

  //           switch (bet.category) {
  //             case CategoryName.COMPETITION_WINNER:
  //               resultValue = winnerTeam;
  //               break;

  //             case CategoryName.COMPETITION_TOP_SCORER:
  //               resultValue = topScorer?.id;
  //               break;

  //             case CategoryName.COMPETITION_TOP_ASSIST:
  //               resultValue = topAssist?.id;
  //               break;
  //           }

  //           // Si résultat pas encore disponible → PENDING
  //           if (!resultValue) {
  //             hasPending = true;
  //             continue;
  //           }

  //           if (selected === resultValue) {
  //             couponBet.status = BetStatus.GAGNE;
  //           } else {
  //             couponBet.status = BetStatus.PERDU;
  //             hasLost = true;
  //           }

  //           await manager.save(couponBet);
  //         }

  //         // Décision finale du coupon
  //         if (hasLost) {
  //           lockedCoupon.etat = TournoiCouponState.LOOSE;
  //         } 
  //         else if (!hasPending) {
  //           lockedCoupon.etat = TournoiCouponState.WIN;

  //           // Paiement unique garanti
  //           if (!lockedCoupon.isPaid) {
  //             lockedCoupon.user.solde += lockedCoupon.gains;
  //             lockedCoupon.isPaid = true;

  //             await manager.save(lockedCoupon.user);
  //           }
  //         }

  //         await manager.save(lockedCoupon);
  //       },
  //     );
  //   }
  // }

  async checkCoupons(tournoiId?: string): Promise<{ 
    success: boolean; 
    message: string; 
    processedCount: number;
    winnersCount: number;
    losersCount: number;
    paidCount: number;
  }> {
    const pendingCoupons = await this.tournoiCouponsRepository.tournoiCoupons.find({
      where: {
        etat: TournoiCouponState.PENDING,
        ...(tournoiId ? { tournoi: { id: tournoiId } } : {}),
      },
      relations: {
        tournoi: true,
        tournoiCouponBets: { bet: { match: { tournoi: true }, competition: true } },
        user: true,
      },
    });

    let processedCount = 0;
    let winnersCount = 0;
    let losersCount = 0;
    let paidCount = 0;

    for (const coupon of pendingCoupons) {
      try {
        let isWinner = false;

        const couponTournoiId = coupon.tournoi?.id ||
          coupon.tournoiCouponBets?.[0]?.bet?.match?.tournoi?.id ||
          coupon.tournoiCouponBets?.[0]?.bet?.competition?.id;

        // WINNER pour ce tournoi
        let winnerTeam: string | null = null;
        try {
          const matchWhere: any = { type: MatchType.FINALE };
          if (couponTournoiId) matchWhere.tournoi = { id: couponTournoiId };
          const finalMatch = await this.matchRepository.matchs.findOne({
            where: matchWhere,
            relations: { home: true, away: true },
          });

          if (finalMatch) {
            const homeScore = finalMatch.scores?.home ?? 0;
            const awayScore = finalMatch.scores?.away ?? 0;
            const homePenalty = finalMatch.homePenalty ?? 0;
            const awayPenalty = finalMatch.awayPenalty ?? 0;

            const isPenalties = (finalMatch.homePenalty !== null && finalMatch.awayPenalty !== null &&
                                (homePenalty > 0 || awayPenalty > 0 || homePenalty !== awayPenalty));

            if (isPenalties) {
              winnerTeam = homePenalty > awayPenalty ? finalMatch.home.id : finalMatch.away.id;
            } else {
              winnerTeam = homeScore > awayScore ? finalMatch.home.id : finalMatch.away.id;
            }
          }
        } catch (err) {
          this.logger.error(`Erreur lors du calcul du winnerTeam: ${err.message}`);
        }

        // Meilleur buteur pour ce tournoi
        const inscriptionWhere: any = couponTournoiId ? { team: { tournoi: { id: couponTournoiId } } } : {};
        const topScorerArr = await this.teamPlayerRepository.inscriptions.find({
          where: inscriptionWhere,
          order: { buts: 'DESC' },
          take: 1,
          relations: { player: true },
        }).catch(err => {
          this.logger.error(`Erreur lors de la recherche du topScorer: ${err.message}`);
          return [];
        });
        const topScorer = topScorerArr[0]?.player || null;

        // Meilleur passeur pour ce tournoi
        const topAssistArr = await this.teamPlayerRepository.inscriptions.find({
          where: inscriptionWhere,
          order: { passes: 'DESC' },
          take: 1,
          relations: { player: true },
        }).catch(err => {
          this.logger.error(`Erreur lors de la recherche du topAssist: ${err.message}`);
          return [];
        });
        const topAssist = topAssistArr[0]?.player || null;

        await this.dataSource.transaction(
          async (manager) => {
            // ✅ ÉTAPE 1 : Verrouiller le coupon SANS relation (évite l'erreur TypeORM/Postgres avec FOR UPDATE et les Joins)
            const lockedCoupon = await manager.findOne(TournoiCouponEntity, {
              where: { id: coupon.id },
              lock: { mode: 'pessimistic_write' },
            });

            if (!lockedCoupon || lockedCoupon.isPaid || lockedCoupon.etat !== TournoiCouponState.PENDING) {
              return;
            }

            // ✅ ÉTAPE 2 : Charger les relations séparément via le manager
            const couponWithBets = await manager.findOne(TournoiCouponEntity, {
              where: { id: coupon.id },
              relations: {
                tournoiCouponBets: { bet: true },
                user: true,
              },
            });

            if (!couponWithBets) return;

            let hasLost = false;
            let hasPending = false;

            for (const couponBet of couponWithBets.tournoiCouponBets) {
              const bet = couponBet.bet;

              // Sécurité sur les options sélectionnées
              if (!couponBet.selectedOptions || Object.keys(couponBet.selectedOptions).length === 0) {
                hasPending = true;
                continue;
              }

              const selected = Object.keys(couponBet.selectedOptions)[0];
              let resultValue: string | null = null;

              switch (bet.category) {
                case CategoryName.COMPETITION_WINNER:
                  resultValue = winnerTeam;
                  break;

                case CategoryName.COMPETITION_TOP_SCORER:
                  resultValue = topScorer?.id;
                  break;

                case CategoryName.COMPETITION_TOP_ASSIST:
                  resultValue = topAssist?.id;
                  break;
              }

              if (!resultValue) {
                hasPending = true;
                continue;
              }

              if (selected === resultValue) {
                couponBet.status = BetStatus.GAGNE;
              } else {
                couponBet.status = BetStatus.PERDU;
                hasLost = true;
              }

              await manager.save(couponBet);
            }

            if (hasLost) {
              lockedCoupon.etat = TournoiCouponState.LOOSE;
              const organizationId = await this.resolveOrganizationId(manager, lockedCoupon.id, coupon);
              if (organizationId) {
                const organizationAccount = await this.lockOrganizationAccount(manager, organizationId);
                const stake = asMoney(lockedCoupon.amount);
                const gains = asMoney(lockedCoupon.gains);
                organizationAccount.expositionOuverte =
                  asMoney(organizationAccount.expositionOuverte) - (gains - stake);
                await manager.save(organizationAccount);
              }
              await manager.save(lockedCoupon);
              losersCount++;

              this.tournoiCouponGateway.server?.emit('couponStatusUpdated', {
                couponId: lockedCoupon.id,
                userId: coupon.user?.id,
                newState: TournoiCouponState.LOOSE,
                gains: lockedCoupon.gains,
                timestamp: new Date()
              });
              this.logger.log(`📉 Coupon ${lockedCoupon.id} marqué comme PERDU`);
            } 
            else if (!hasPending) {
              lockedCoupon.etat = TournoiCouponState.WIN;
              await manager.save(lockedCoupon);
              winnersCount++;
              isWinner = true;

              this.tournoiCouponGateway.server?.emit('couponStatusUpdated', {
                couponId: lockedCoupon.id,
                userId: coupon.user?.id,
                newState: TournoiCouponState.WIN,
                gains: lockedCoupon.gains,
                timestamp: new Date()
              });
              this.logger.log(`🏆 Coupon ${lockedCoupon.id} marqué comme GAGNÉ`);
            }
            
            processedCount++;
          },
        );

        // Payer le coupon si gagnant
        if (isWinner) {
          await this.payoutUser(coupon);
          paidCount++;
        }
      } catch (error) {
        this.logger.error(`Erreur lors du traitement du coupon ${coupon.id}: ${error.message}`);
        // On continue avec le suivant au lieu de faire échouer toute la requête
      }
    }

    return {
      success: true,
      message: `${processedCount} coupons traités, ${winnersCount} gagnants, ${losersCount} perdants, ${paidCount} payés`,
      processedCount,
      winnersCount,
      losersCount,
      paidCount,
    };
  }


  private async payoutUser(coupon: TournoiCoupon): Promise<void> {
    try {
      await this.dataSource.transaction(async (manager) => {
        const lockedCoupon = await manager.findOne(TournoiCouponEntity, {
          where: { id: coupon.id },
          lock: { mode: 'pessimistic_write' },
        });

        if (!lockedCoupon) throw new Error('Coupon introuvable');
        if (lockedCoupon.isPaid) {
          this.logger.warn(`Coupon déjà payé`);
          return;
        }

        if (
          lockedCoupon.etat !== TournoiCouponState.WIN &&
          lockedCoupon.etat !== TournoiCouponState.EN_ATTENTE_TRESORERIE
        ) {
          this.logger.warn(`Coupon non gagnant, état actuel: ${lockedCoupon.etat}`);
          return;
        }

        const userId = lockedCoupon.user?.id ?? coupon.user?.id;
        if (!userId) throw new Error('userId introuvable sur le coupon');

        const user = await manager.findOne(UserEntity, {
          where: { id: userId },
          lock: { mode: 'pessimistic_write' },
        });

        if (!user) throw new Error('Utilisateur non trouvé');

        const organizationId = await this.resolveOrganizationId(manager, lockedCoupon.id, coupon);
        if (!organizationId) {
          throw new BadRequestException("Le coupon n'est rattaché à aucune organisation");
        }

        const organizationAccount = await this.lockOrganizationAccount(manager, organizationId);
        const gains = asMoney(lockedCoupon.gains);
        const stake = asMoney(lockedCoupon.amount);

        // OPTION A (active, true) : throw pour bloquer et alerter un admin.
        // OPTION B (false) : marquer EN_ATTENTE_TRESORERIE et ne pas payer.
        const blockOnInsufficientTreasury = true;
        if (asMoney(organizationAccount.tresorerie) < gains) {
          this.logger.error(
            `CRITIQUE: trésorerie insuffisante pour payer le coupon ${lockedCoupon.id} (org ${organizationId}, tresorerie=${organizationAccount.tresorerie}, gains=${gains})`,
          );
          if (blockOnInsufficientTreasury) {
            throw new BadRequestException('Trésorerie organisation insuffisante pour payer ce coupon');
          }
          lockedCoupon.etat = TournoiCouponState.EN_ATTENTE_TRESORERIE;
          await manager.save(lockedCoupon);
          return;
        }

        organizationAccount.tresorerie = asMoney(organizationAccount.tresorerie) - gains;
        organizationAccount.expositionOuverte =
          asMoney(organizationAccount.expositionOuverte) - (gains - stake);
        await manager.save(organizationAccount);

        user.solde = asMoney(user.solde) + gains;
        lockedCoupon.isPaid = true;
        lockedCoupon.etat = TournoiCouponState.WIN;

        await manager.save(user);
        await manager.save(lockedCoupon);

        this.tournoiCouponGateway.server?.emit('userPaid', {
          userId: user.id,
          couponId: lockedCoupon.id,
          amount: gains,
          timestamp: new Date(),
        });

        this.logger.log(`✅ Paiement de ${gains} FCFA à l'utilisateur ${user.id} pour le coupon ${lockedCoupon.id}`);
      });
    } catch (error) {
      this.logger.error(`❌ Erreur lors du paiement: ${error.message}`);
      throw error;
    }
  }

  private async lockOrganizationAccount(
    manager: EntityManager,
    organizationId: string,
  ): Promise<OrganizationAccountEntity> {
    let organizationAccount = await manager
      .createQueryBuilder(OrganizationAccountEntity, 'oa')
      .setLock('pessimistic_write')
      .where('oa.organization_id = :organizationId', { organizationId })
      .getOne();

    if (!organizationAccount) {
      this.logger.log(`Création automatique du compte de trésorerie pour l'organisation ${organizationId}`);
      const newAccount = manager.create(OrganizationAccountEntity, {
        organization: { id: organizationId } as any,
        tresorerie: 0,
        expositionOuverte: 0,
      });
      organizationAccount = await manager.save(newAccount);
    }
    return organizationAccount;
  }

  private async resolveOrganizationId(
    manager: EntityManager,
    couponId: string,
    fallback?: TournoiCoupon,
  ): Promise<string | null> {
    const related = await manager.findOne(TournoiCouponEntity, {
      where: { id: couponId },
      relations: { tournoi: { organization: true } },
    });
    return (
      related?.tournoi?.organization?.id ||
      (fallback?.tournoi as TournoiEntity | undefined)?.organization?.id ||
      null
    );
  }
}
