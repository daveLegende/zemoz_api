import { ApiProperty } from '@nestjs/swagger';
import { SuperAdminStatsRange } from './stats-query.dto';

export class KpiMetricDto {
  @ApiProperty()
  value: number;

  @ApiProperty({ description: 'Variation vs période précédente de même durée' })
  trendPct: number;

  @ApiProperty({ type: [Number] })
  sparkline: number[];
}

export class SuperAdminKpisDto {
  @ApiProperty({ type: KpiMetricDto })
  organisations: KpiMetricDto;

  @ApiProperty({ type: KpiMetricDto })
  tournoisActifs: KpiMetricDto;

  @ApiProperty({ type: KpiMetricDto })
  utilisateurs: KpiMetricDto;

  @ApiProperty({ type: KpiMetricDto })
  totalDepots: KpiMetricDto;

  @ApiProperty({ type: KpiMetricDto })
  totalRetraits: KpiMetricDto;

  @ApiProperty({ type: KpiMetricDto })
  gainsPlateforme: KpiMetricDto;
}

export class DepotRetraitPointDto {
  @ApiProperty()
  date: string;

  @ApiProperty()
  depots: number;

  @ApiProperty()
  retraits: number;
}

export class TournoisParOrganisationDto {
  @ApiProperty()
  organisationId: string;

  @ApiProperty()
  nom: string;

  @ApiProperty()
  count: number;
}

export class TicketsStatsDto {
  @ApiProperty()
  vendus: number;

  @ApiProperty()
  utilises: number;

  @ApiProperty()
  expires: number;

  @ApiProperty()
  total: number;
}

export class CouponsParisStatsDto {
  @ApiProperty()
  gagnes: number;

  @ApiProperty()
  perdus: number;

  @ApiProperty()
  enCours: number;

  @ApiProperty()
  montantTotalMise: number;
}

export class CouponsTournoiStatsDto {
  @ApiProperty()
  total: number;

  @ApiProperty()
  actifs: number;

  @ApiProperty()
  montantTotal: number;
}

export class DerniereTransactionDto {
  @ApiProperty()
  id: string;

  @ApiProperty({ enum: ['DEPOT', 'RETRAIT', 'GAIN'] })
  type: 'DEPOT' | 'RETRAIT' | 'GAIN';

  @ApiProperty()
  montant: number;

  @ApiProperty()
  utilisateur: string;

  @ApiProperty()
  date: Date;
}

export class TopOrganisationDto {
  @ApiProperty()
  organisationId: string;

  @ApiProperty()
  nom: string;

  @ApiProperty()
  revenus: number;

  @ApiProperty()
  nbTournois: number;
}

export class SuperAdminStatsDto {
  @ApiProperty({ enum: SuperAdminStatsRange })
  range: SuperAdminStatsRange;

  @ApiProperty()
  generatedAt: string;

  @ApiProperty({ type: SuperAdminKpisDto })
  kpis: SuperAdminKpisDto;

  @ApiProperty({ type: [DepotRetraitPointDto] })
  depotsVsRetraits: DepotRetraitPointDto[];

  @ApiProperty({ type: [TournoisParOrganisationDto] })
  tournoisParOrganisation: TournoisParOrganisationDto[];

  @ApiProperty({ type: TicketsStatsDto })
  tickets: TicketsStatsDto;

  @ApiProperty({ type: CouponsParisStatsDto })
  couponsParis: CouponsParisStatsDto;

  @ApiProperty({ type: CouponsTournoiStatsDto })
  couponsTournoi: CouponsTournoiStatsDto;

  @ApiProperty({ type: [DerniereTransactionDto] })
  dernieresTransactions: DerniereTransactionDto[];

  @ApiProperty({ type: [TopOrganisationDto] })
  topOrganisations: TopOrganisationDto[];
}
