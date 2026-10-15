import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { AccountEntity } from '../../framework/database/schema/account.entity';
import { OrganizationEntity } from '../../../organization/framework/database/schema/organization.entity';
import { OrganizationAccountEntity } from '../../../organizationAccount/framework/database/schema/organization_account.entity';
import { TournoiEntity } from '../../../tournoi/framework/database/schema/tournoi.entity';
import { TransactionEntity } from '../../../transactions/framework/database/schema/transac.entity';
import { TransactionType } from '../../../transactions/domain';
import { TicketEntity } from '../../../ticket/framework/database/schema/ticket.entity';
import { TicketState } from '../../../ticket/domain/ticket.enum';
import { CouponEntity } from '../../../coupon/framework/schema/coupon.entity';
import { CouponState } from '../../../coupon/domain';
import { TournoiCouponEntity } from '../../../tournoiCoupon/framework/schema/tournoi_coupon.entity';
import { TournoiCouponState } from '../../../tournoiCoupon/domain';
import { TeamEntity } from '../../../team/framework/database/schema/team.entity';
import { MatchEntity } from '../../../match/framework/database/schema/match.entity';
import { MatchState, MatchType } from '../../../match/domain';
import { RoleArbitre } from '../../../arbitre/domain';
import {
  OrganisationStatsQueryDto,
  OrganisationStatsRange,
  SuperAdminStatsRange,
} from '../dto/stats-query.dto';
import { SuperAdminStatsDto } from '../dto/superadmin-stats.dto';
import {
  ClassementEquipeDto,
  ClassementPouleDto,
  OrganisationStatsDto,
} from '../dto/organisation-stats.dto';
import {
  bucketKey,
  buildBuckets,
  fillSparkline,
  kpi,
  num,
  resolvePeriod,
  StatsBucketUnit,
  StatsPeriod,
  truncExpr,
} from './account-stats.util';

@Injectable()
export class AccountStatsService {
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(AccountEntity)
    private readonly accountRepo: Repository<AccountEntity>,
  ) {}

  async getSuperAdminStats(range: SuperAdminStatsRange = SuperAdminStatsRange.D30): Promise<SuperAdminStatsDto> {
    const period = resolvePeriod(range);
    const buckets = buildBuckets(period.from, period.to, period.bucket);

    const [
      orgStock,
      orgSpark,
      orgPrev,
      tournoiStock,
      tournoiSpark,
      tournoiPrev,
      userStock,
      userSpark,
      userPrev,
      depots,
      retraits,
      frais,
      bettingNet,
      depotsSeries,
      retraitsSeries,
      tournoisParOrganisation,
      tickets,
      couponsParis,
      couponsTournoi,
      dernieresTransactions,
      topOrganisations,
    ] = await Promise.all([
      this.countCreated(this.dataSource.getRepository(OrganizationEntity), 'org', 'createdAt', new Date(0), period.to),
      this.seriesCount(this.dataSource.getRepository(OrganizationEntity), 'org', 'createdAt', period),
      this.countCreated(this.dataSource.getRepository(OrganizationEntity), 'org', 'createdAt', new Date(0), period.from),
      this.countActiveTournois(undefined, period.to),
      this.seriesCount(this.dataSource.getRepository(TournoiEntity), 't', 'createdAt', period, { status: 'ACTIVE' }),
      this.countActiveTournois(undefined, period.from),
      this.countCreated(this.accountRepo, 'a', 'createdAt', new Date(0), period.to),
      this.seriesCount(this.accountRepo, 'a', 'createdAt', period),
      this.countCreated(this.accountRepo, 'a', 'createdAt', new Date(0), period.from),
      this.sumTransactions(TransactionType.DEPOT, period.from, period.to),
      this.sumTransactions(TransactionType.RETRAIT, period.from, period.to),
      this.sumFrais(period.from, period.to),
      this.bettingNet(undefined, period.from, period.to),
      this.seriesSumTransactions(TransactionType.DEPOT, period),
      this.seriesSumTransactions(TransactionType.RETRAIT, period),
      this.tournoisParOrganisation(),
      this.ticketBreakdown(undefined, period.from, period.to),
      this.couponsParisBreakdown(undefined, period.from, period.to),
      this.couponsTournoiBreakdown(undefined, period.from, period.to),
      this.lastTransactions(),
      this.topOrganisations(period.from, period.to),
    ]);

    const depotsPrev = await this.sumTransactions(TransactionType.DEPOT, period.prevFrom, period.prevTo);
    const retraitsPrev = await this.sumTransactions(TransactionType.RETRAIT, period.prevFrom, period.prevTo);
    const gainsPrev =
      (await this.sumFrais(period.prevFrom, period.prevTo)) +
      (await this.bettingNet(undefined, period.prevFrom, period.prevTo));
    const gainsNow = frais + bettingNet;

    const depotsMap = this.toMap(depotsSeries, period.bucket);
    const retraitsMap = this.toMap(retraitsSeries, period.bucket);

    return {
      range,
      generatedAt: new Date().toISOString(),
      kpis: {
        organisations: kpi(orgStock, orgPrev, fillSparkline(orgSpark, buckets, period.bucket)),
        tournoisActifs: kpi(tournoiStock, tournoiPrev, fillSparkline(tournoiSpark, buckets, period.bucket)),
        utilisateurs: kpi(userStock, userPrev, fillSparkline(userSpark, buckets, period.bucket)),
        totalDepots: kpi(depots.value, depotsPrev.value, fillSparkline(depotsSeries, buckets, period.bucket)),
        totalRetraits: kpi(retraits.value, retraitsPrev.value, fillSparkline(retraitsSeries, buckets, period.bucket)),
        gainsPlateforme: kpi(
          gainsNow,
          gainsPrev,
          fillSparkline(
            await this.seriesGainsPlateforme(period),
            buckets,
            period.bucket,
          ),
        ),
      },
      depotsVsRetraits: buckets.map((date) => ({
        date,
        depots: depotsMap.get(date) ?? 0,
        retraits: retraitsMap.get(date) ?? 0,
      })),
      tournoisParOrganisation,
      tickets,
      couponsParis,
      couponsTournoi,
      dernieresTransactions,
      topOrganisations,
    };
  }

  async getOrganisationStats(
    organizationId: string,
    query: OrganisationStatsQueryDto,
  ): Promise<OrganisationStatsDto> {
    const range = query.range ?? OrganisationStatsRange.D30;
    const period = resolvePeriod(range);
    const buckets = buildBuckets(period.from, period.to, period.bucket);

    const orgRepo = this.dataSource.getRepository(OrganizationEntity);
    const organization = await orgRepo.findOne({ where: { id: organizationId } });
    if (!organization) {
      throw new NotFoundException('Organisation introuvable');
    }

    const wallet = await this.dataSource.getRepository(OrganizationAccountEntity).findOne({
      where: { organization: { id: organizationId } },
    });

    const tournois = await this.dataSource.getRepository(TournoiEntity).find({
      where: { organization: { id: organizationId } },
      order: { createdAt: 'DESC' },
    });

    const tournoi = await this.resolveTournoi(organizationId, query.tournoiId, tournois);
    const tournoiId = tournoi?.id;

    const emptyKpis = {
      equipes: 0,
      matchsJoues: 0,
      butsMarques: 0,
      ticketsVendus: 0,
      revenus: kpi(0, 0, buckets.map(() => 0)),
    };

    if (!tournoiId) {
      return {
        range,
        generatedAt: new Date().toISOString(),
        organisation: {
          id: organization.id,
          nom: organization.name,
          solde: num(wallet?.tresorerie),
        },
        tournoiSelectionne: null,
        tournoisDisponibles: tournois.map((t) => this.toTournoiDisponible(t)),
        kpis: emptyKpis,
        revenusParPeriode: buckets.map((date) => ({ date, montant: 0 })),
        prochainsMatchs: [],
        classementPoules: [],
        couponsParis: { gagnes: 0, perdus: 0, enCours: 0 },
      };
    }

    const [
      equipes,
      matchsJoues,
      butsMarques,
      ticketsVendus,
      revenusNow,
      revenusPrev,
      revenusSeries,
      prochainsMatchs,
      classementPoules,
      couponsParis,
    ] = await Promise.all([
      this.dataSource.getRepository(TeamEntity).count({ where: { tournoi: { id: tournoiId } } }),
      this.dataSource.getRepository(MatchEntity).count({
        where: { tournoi: { id: tournoiId }, etat: MatchState.TERMINER },
      }),
      this.sumButs(tournoiId),
      this.countTickets(tournoiId, period.from, period.to),
      this.sumTicketRevenue(tournoiId, period.from, period.to),
      this.sumTicketRevenue(tournoiId, period.prevFrom, period.prevTo),
      this.seriesTicketRevenue(tournoiId, period),
      this.nextMatches(tournoiId),
      this.classementPoules(tournoiId),
      this.couponsParisBreakdown(tournoiId, period.from, period.to),
    ]);

    const spark = fillSparkline(revenusSeries, buckets, period.bucket);

    return {
      range,
      generatedAt: new Date().toISOString(),
      organisation: {
        id: organization.id,
        nom: organization.name,
        solde: num(wallet?.tresorerie),
      },
      tournoiSelectionne: {
        id: tournoi.id,
        nom: tournoi.name,
        statut: tournoi.status ?? 'ACTIVE',
        dateDebut: tournoi.annee ?? tournoi.createdAt ?? null,
        dateFin: null,
      },
      tournoisDisponibles: tournois.map((t) => this.toTournoiDisponible(t)),
      kpis: {
        equipes,
        matchsJoues,
        butsMarques,
        ticketsVendus,
        revenus: kpi(revenusNow, revenusPrev, spark),
      },
      revenusParPeriode: buckets.map((date, i) => ({ date, montant: spark[i] ?? 0 })),
      prochainsMatchs,
      classementPoules,
      couponsParis: {
        gagnes: couponsParis.gagnes,
        perdus: couponsParis.perdus,
        enCours: couponsParis.enCours,
      },
    };
  }

  private toTournoiDisponible(t: TournoiEntity) {
    return {
      id: t.id,
      nom: t.name,
      statut: t.status ?? 'ACTIVE',
      dateDebut: t.annee ?? t.createdAt ?? null,
    };
  }

  private async resolveTournoi(
    organizationId: string,
    tournoiId: string | undefined,
    tournois: TournoiEntity[],
  ): Promise<TournoiEntity | null> {
    if (tournoiId) {
      const found = await this.dataSource.getRepository(TournoiEntity).findOne({
        where: { id: tournoiId },
        relations: { organization: true },
      });
      if (!found) {
        throw new NotFoundException('Tournoi introuvable');
      }
      if (found.organization?.id !== organizationId) {
        throw new ForbiddenException('Ce tournoi n’appartient pas à cette organisation');
      }
      return found;
    }
    const active = tournois.find((t) => (t.status ?? 'ACTIVE') === 'ACTIVE');
    return active ?? tournois[0] ?? null;
  }

  private async countCreated(
    repo: Repository<any>,
    alias: string,
    column: string,
    from: Date,
    to: Date,
    extra?: Record<string, string>,
  ): Promise<number> {
    const qb = repo
      .createQueryBuilder(alias)
      .where(`${alias}.${column} >= :from`, { from })
      .andWhere(`${alias}.${column} < :to`, { to });
    if (extra?.status) {
      qb.andWhere(`${alias}.status = :status`, { status: extra.status });
    }
    return qb.getCount();
  }

  private async countActiveTournois(organizationId: string | undefined, to: Date): Promise<number> {
    const qb = this.dataSource
      .getRepository(TournoiEntity)
      .createQueryBuilder('t')
      .where('t.status = :status', { status: 'ACTIVE' })
      .andWhere('t.createdAt < :to', { to });
    if (organizationId) {
      qb.innerJoin('t.organization', 'org').andWhere('org.id = :organizationId', { organizationId });
    }
    return qb.getCount();
  }

  private async seriesCount(
    repo: Repository<any>,
    alias: string,
    column: string,
    period: StatsPeriod,
    extra?: Record<string, string>,
  ): Promise<Array<{ date: string; value: number }>> {
    const qb = repo
      .createQueryBuilder(alias)
      .select(truncExpr(alias, column, period.bucket), 'date')
      .addSelect(`COUNT(${alias}.id)`, 'value')
      .where(`${alias}.${column} >= :from`, { from: period.from })
      .andWhere(`${alias}.${column} < :to`, { to: period.to })
      .groupBy('date')
      .orderBy('date', 'ASC');
    if (extra?.status) {
      qb.andWhere(`${alias}.status = :status`, { status: extra.status });
    }
    const rows = await qb.getRawMany();
    return rows.map((r) => ({ date: r.date, value: num(r.value) }));
  }

  private async sumTransactions(type: TransactionType, from: Date, to: Date): Promise<{ value: number }> {
    const raw = await this.dataSource
      .getRepository(TransactionEntity)
      .createQueryBuilder('tx')
      .select('COALESCE(SUM(CAST(tx.amount AS DECIMAL)), 0)', 'value')
      .where('tx.type = :type', { type })
      .andWhere('tx.createdAt >= :from', { from })
      .andWhere('tx.createdAt < :to', { to })
      .getRawOne();
    return { value: num(raw?.value) };
  }

  private async sumFrais(from: Date, to: Date): Promise<number> {
    const raw = await this.dataSource
      .getRepository(TransactionEntity)
      .createQueryBuilder('tx')
      .select('COALESCE(SUM(CAST(tx.frais AS DECIMAL)), 0)', 'value')
      .andWhere('tx.createdAt >= :from', { from })
      .andWhere('tx.createdAt < :to', { to })
      .getRawOne();
    return num(raw?.value);
  }

  private async bettingNet(tournoiId: string | undefined, from: Date, to: Date): Promise<number> {
    const qb = this.dataSource
      .getRepository(CouponEntity)
      .createQueryBuilder('c')
      .select(
        `COALESCE(SUM(CASE WHEN c.etat = :loose THEN c.amount ELSE 0 END), 0)
         - COALESCE(SUM(CASE WHEN c.etat = :win THEN c.gains - c.amount ELSE 0 END), 0)`,
        'value',
      )
      .where('c.isDeleted = false')
      .andWhere('c.createdAt >= :from', { from })
      .andWhere('c.createdAt < :to', { to })
      .andWhere('c.etat IN (:...states)', { states: [CouponState.WIN, CouponState.LOOSE] })
      .setParameters({ loose: CouponState.LOOSE, win: CouponState.WIN });
    if (tournoiId) {
      qb.innerJoin('c.tournoi', 'tournoi').andWhere('tournoi.id = :tournoiId', { tournoiId });
    }
    const raw = await qb.getRawOne();
    return num(raw?.value);
  }

  private async seriesSumTransactions(
    type: TransactionType,
    period: StatsPeriod,
  ): Promise<Array<{ date: string; value: number }>> {
    const rows = await this.dataSource
      .getRepository(TransactionEntity)
      .createQueryBuilder('tx')
      .select(truncExpr('tx', 'createdAt', period.bucket), 'date')
      .addSelect('COALESCE(SUM(CAST(tx.amount AS DECIMAL)), 0)', 'value')
      .where('tx.type = :type', { type })
      .andWhere('tx.createdAt >= :from', { from: period.from })
      .andWhere('tx.createdAt < :to', { to: period.to })
      .groupBy('date')
      .orderBy('date', 'ASC')
      .getRawMany();
    return rows.map((r) => ({ date: r.date, value: num(r.value) }));
  }

  private async seriesGainsPlateforme(period: StatsPeriod): Promise<Array<{ date: string; value: number }>> {
    const fraisRows = await this.dataSource
      .getRepository(TransactionEntity)
      .createQueryBuilder('tx')
      .select(truncExpr('tx', 'createdAt', period.bucket), 'date')
      .addSelect('COALESCE(SUM(CAST(tx.frais AS DECIMAL)), 0)', 'value')
      .where('tx.createdAt >= :from', { from: period.from })
      .andWhere('tx.createdAt < :to', { to: period.to })
      .groupBy('date')
      .getRawMany();

    const betRows = await this.dataSource
      .getRepository(CouponEntity)
      .createQueryBuilder('c')
      .select(truncExpr('c', 'createdAt', period.bucket), 'date')
      .addSelect(
        `COALESCE(SUM(CASE WHEN c.etat = :loose THEN c.amount ELSE 0 END), 0)
         - COALESCE(SUM(CASE WHEN c.etat = :win THEN c.gains - c.amount ELSE 0 END), 0)`,
        'value',
      )
      .where('c.isDeleted = false')
      .andWhere('c.createdAt >= :from', { from: period.from })
      .andWhere('c.createdAt < :to', { to: period.to })
      .andWhere('c.etat IN (:...states)', { states: [CouponState.WIN, CouponState.LOOSE] })
      .setParameters({ loose: CouponState.LOOSE, win: CouponState.WIN })
      .groupBy('date')
      .getRawMany();

    const map = new Map<string, number>();
    for (const r of fraisRows) {
      map.set(bucketKey(r.date, period.bucket), num(r.value));
    }
    for (const r of betRows) {
      const key = bucketKey(r.date, period.bucket);
      map.set(key, (map.get(key) ?? 0) + num(r.value));
    }
    return Array.from(map.entries()).map(([date, value]) => ({ date, value }));
  }

  private async tournoisParOrganisation() {
    const rows = await this.dataSource
      .getRepository(OrganizationEntity)
      .createQueryBuilder('org')
      .leftJoin('org.tournois', 'tournoi')
      .select('org.id', 'organisationId')
      .addSelect('org.name', 'nom')
      .addSelect('COUNT(tournoi.id)', 'count')
      .groupBy('org.id')
      .addGroupBy('org.name')
      .orderBy('count', 'DESC')
      .addOrderBy('org.name', 'ASC')
      .getRawMany();
    return rows.map((r) => ({
      organisationId: r.organisationId,
      nom: r.nom,
      count: num(r.count),
    }));
  }

  private async ticketBreakdown(tournoiId: string | undefined, from: Date, to: Date) {
    const qb = this.dataSource
      .getRepository(TicketEntity)
      .createQueryBuilder('ticket')
      .select('ticket.etat', 'etat')
      .addSelect('COUNT(ticket.id)', 'count')
      .where('ticket.isDeleted = false')
      .andWhere('ticket.date >= :from', { from })
      .andWhere('ticket.date < :to', { to })
      .groupBy('ticket.etat');
    if (tournoiId) {
      qb.innerJoin('ticket.tournoi', 'tournoi').andWhere('tournoi.id = :tournoiId', { tournoiId });
    }
    const rows = await qb.getRawMany();
    const byState = new Map(rows.map((r) => [r.etat, num(r.count)]));
    const vendus = byState.get(TicketState.VALIDE) ?? 0;
    const utilises = byState.get(TicketState.UTILISER) ?? 0;
    const expires = byState.get(TicketState.SUPPRIMER) ?? 0;
    return { vendus, utilises, expires, total: vendus + utilises + expires };
  }

  private async couponsParisBreakdown(tournoiId: string | undefined, from: Date, to: Date) {
    const qb = this.dataSource
      .getRepository(CouponEntity)
      .createQueryBuilder('c')
      .select('c.etat', 'etat')
      .addSelect('COUNT(c.id)', 'count')
      .addSelect('COALESCE(SUM(c.amount), 0)', 'montant')
      .where('c.isDeleted = false')
      .andWhere('c.createdAt >= :from', { from })
      .andWhere('c.createdAt < :to', { to })
      .groupBy('c.etat');
    if (tournoiId) {
      qb.innerJoin('c.tournoi', 'tournoi').andWhere('tournoi.id = :tournoiId', { tournoiId });
    }
    const rows = await qb.getRawMany();
    const byState = new Map(rows.map((r) => [r.etat, { count: num(r.count), montant: num(r.montant) }]));
    const gagnes = byState.get(CouponState.WIN)?.count ?? 0;
    const perdus = byState.get(CouponState.LOOSE)?.count ?? 0;
    const enCours = byState.get(CouponState.PENDING)?.count ?? 0;
    const montantTotalMise = rows.reduce((acc, r) => acc + num(r.montant), 0);
    return { gagnes, perdus, enCours, montantTotalMise };
  }

  private async couponsTournoiBreakdown(tournoiId: string | undefined, from: Date, to: Date) {
    const qb = this.dataSource
      .getRepository(TournoiCouponEntity)
      .createQueryBuilder('c')
      .select('COUNT(c.id)', 'total')
      .addSelect(
        `SUM(CASE WHEN c.etat IN (:pending, :attente) THEN 1 ELSE 0 END)`,
        'actifs',
      )
      .addSelect('COALESCE(SUM(c.amount), 0)', 'montantTotal')
      .where('c.isDeleted = false')
      .andWhere('c.createdAt >= :from', { from })
      .andWhere('c.createdAt < :to', { to })
      .setParameters({
        pending: TournoiCouponState.PENDING,
        attente: TournoiCouponState.EN_ATTENTE_TRESORERIE,
      });
    if (tournoiId) {
      qb.innerJoin('c.tournoi', 'tournoi').andWhere('tournoi.id = :tournoiId', { tournoiId });
    }
    const raw = await qb.getRawOne();
    return {
      total: num(raw?.total),
      actifs: num(raw?.actifs),
      montantTotal: num(raw?.montantTotal),
    };
  }

  private async lastTransactions() {
    const txs = await this.dataSource.getRepository(TransactionEntity).find({
      relations: { account: true },
      order: { createdAt: 'DESC' },
      take: 10,
    });
    const wins = await this.dataSource.getRepository(CouponEntity).find({
      where: { etat: CouponState.WIN, isPaid: true, isDeleted: false },
      relations: { account: true },
      order: { updatedAt: 'DESC' },
      take: 10,
    });

    const merged = [
      ...txs.map((t) => ({
        id: t.id,
        type: t.type === TransactionType.RETRAIT ? ('RETRAIT' as const) : ('DEPOT' as const),
        montant: num(t.amount),
        utilisateur: this.displayName(t.account),
        date: t.createdAt,
      })),
      ...wins.map((c) => ({
        id: c.id,
        type: 'GAIN' as const,
        montant: num(c.gains),
        utilisateur: this.displayName(c.account),
        date: c.updatedAt ?? c.createdAt,
      })),
    ]
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
      .slice(0, 10);

    return merged;
  }

  private displayName(account?: AccountEntity): string {
    if (!account) return '-';
    const name = `${account.firstname ?? ''} ${account.lastname ?? ''}`.trim();
    return name || account.phone || account.email || account.id;
  }

  private async topOrganisations(from: Date, to: Date) {
    const rows = await this.dataSource
      .getRepository(OrganizationEntity)
      .createQueryBuilder('org')
      .leftJoin('org.tournois', 'tournoi')
      .leftJoin(TicketEntity, 'ticket', 'ticket.tournoi_id = tournoi.id AND ticket.isDeleted = false AND ticket.date >= :from AND ticket.date < :to', { from, to })
      .select('org.id', 'organisationId')
      .addSelect('org.name', 'nom')
      .addSelect('COALESCE(SUM(CAST(ticket.amount AS DECIMAL)), 0)', 'revenus')
      .addSelect('COUNT(DISTINCT tournoi.id)', 'nbTournois')
      .groupBy('org.id')
      .addGroupBy('org.name')
      .orderBy('revenus', 'DESC')
      .addOrderBy('"nbTournois"', 'DESC')
      .limit(5)
      .getRawMany();
    return rows.map((r) => ({
      organisationId: r.organisationId,
      nom: r.nom,
      revenus: num(r.revenus),
      nbTournois: num(r.nbTournois),
    }));
  }

  private async sumButs(tournoiId: string): Promise<number> {
    const raw = await this.dataSource
      .getRepository(TeamEntity)
      .createQueryBuilder('team')
      .select('COALESCE(SUM(team.butMarques), 0)', 'value')
      .innerJoin('team.tournoi', 'tournoi')
      .where('tournoi.id = :tournoiId', { tournoiId })
      .getRawOne();
    return num(raw?.value);
  }

  private async countTickets(tournoiId: string, from: Date, to: Date): Promise<number> {
    return this.dataSource.getRepository(TicketEntity)
      .createQueryBuilder('ticket')
      .innerJoin('ticket.tournoi', 'tournoi')
      .where('tournoi.id = :tournoiId', { tournoiId })
      .andWhere('ticket.isDeleted = false')
      .andWhere('ticket.date >= :from', { from })
      .andWhere('ticket.date < :to', { to })
      .getCount();
  }

  private async sumTicketRevenue(tournoiId: string, from: Date, to: Date): Promise<number> {
    const raw = await this.dataSource
      .getRepository(TicketEntity)
      .createQueryBuilder('ticket')
      .select('COALESCE(SUM(CAST(ticket.amount AS DECIMAL)), 0)', 'value')
      .innerJoin('ticket.tournoi', 'tournoi')
      .where('tournoi.id = :tournoiId', { tournoiId })
      .andWhere('ticket.isDeleted = false')
      .andWhere('ticket.date >= :from', { from })
      .andWhere('ticket.date < :to', { to })
      .getRawOne();
    return num(raw?.value);
  }

  private async seriesTicketRevenue(tournoiId: string, period: StatsPeriod) {
    const rows = await this.dataSource
      .getRepository(TicketEntity)
      .createQueryBuilder('ticket')
      .select(truncExpr('ticket', 'date', period.bucket), 'date')
      .addSelect('COALESCE(SUM(CAST(ticket.amount AS DECIMAL)), 0)', 'value')
      .innerJoin('ticket.tournoi', 'tournoi')
      .where('tournoi.id = :tournoiId', { tournoiId })
      .andWhere('ticket.isDeleted = false')
      .andWhere('ticket.date >= :from', { from: period.from })
      .andWhere('ticket.date < :to', { to: period.to })
      .groupBy('date')
      .orderBy('date', 'ASC')
      .getRawMany();
    return rows.map((r) => ({ date: r.date, value: num(r.value) }));
  }

  private async nextMatches(tournoiId: string) {
    const matches = await this.dataSource
      .getRepository(MatchEntity)
      .createQueryBuilder('m')
      .innerJoinAndSelect('m.home', 'home')
      .innerJoinAndSelect('m.away', 'away')
      .leftJoinAndSelect('m.arbitres', 'arbitres')
      .innerJoin('m.tournoi', 'tournoi')
      .where('tournoi.id = :tournoiId', { tournoiId })
      .andWhere('m.date >= :now', { now: new Date() })
      .orderBy('m.date', 'ASC')
      .take(5)
      .getMany();
    return matches.map((m) => {
        const principal =
          m.arbitres?.find((a) => a.role === RoleArbitre.PRINCIPAL) ?? m.arbitres?.[0];
        return {
          id: m.id,
          equipeA: { nom: m.home?.name ?? '-', logo: m.home?.logo ?? null },
          equipeB: { nom: m.away?.name ?? '-', logo: m.away?.logo ?? null },
          date: m.date,
          terrain: m.lieu,
          arbitre: principal?.name ?? null,
          statut: m.etat ?? MatchState.A_VENIR,
        };
      });
  }

  private async classementPoules(tournoiId: string): Promise<ClassementPouleDto[]> {
    const teams = await this.dataSource.getRepository(TeamEntity).find({
      where: { tournoi: { id: tournoiId } },
      relations: { poule: true },
    });
    const matches = await this.dataSource.getRepository(MatchEntity).find({
      where: {
        tournoi: { id: tournoiId },
        etat: MatchState.TERMINER,
        type: MatchType.POULE,
      },
      relations: { home: true, away: true, poule: true },
    });

    const stats = new Map<string, ClassementEquipeDto & { poule: string }>();
    for (const team of teams) {
      if (!team.poule) continue;
      stats.set(team.id, {
        equipeId: team.id,
        nom: team.name,
        logo: team.logo ?? null,
        pts: 0,
        j: 0,
        g: 0,
        n: 0,
        p: 0,
        diff: 0,
        poule: team.poule.name,
      });
    }

    for (const match of matches) {
      const home = stats.get(match.home?.id);
      const away = stats.get(match.away?.id);
      if (!home || !away) continue;
      const hs = num(match.scores?.home);
      const as = num(match.scores?.away);
      home.j += 1;
      away.j += 1;
      home.diff += hs - as;
      away.diff += as - hs;
      if (hs > as) {
        home.g += 1;
        home.pts += 3;
        away.p += 1;
      } else if (hs < as) {
        away.g += 1;
        away.pts += 3;
        home.p += 1;
      } else {
        home.n += 1;
        away.n += 1;
        home.pts += 1;
        away.pts += 1;
      }
    }

    const byPoule = new Map<string, ClassementEquipeDto[]>();
    for (const row of stats.values()) {
      const list = byPoule.get(row.poule) ?? [];
      const { poule, ...equipe } = row;
      list.push(equipe);
      byPoule.set(poule, list);
    }

    return Array.from(byPoule.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([poule, equipes]) => ({
        poule,
        equipes: equipes.sort((a, b) => b.pts - a.pts || b.diff - a.diff || a.nom.localeCompare(b.nom)),
      }));
  }

  private toMap(rows: Array<{ date: string; value: number }>, unit: StatsBucketUnit) {
    const map = new Map<string, number>();
    for (const row of rows) {
      map.set(bucketKey(row.date, unit), num(row.value));
    }
    return map;
  }
}
