import { ApiProperty } from '@nestjs/swagger';
import { OrganisationStatsRange } from './stats-query.dto';
import { KpiMetricDto } from './superadmin-stats.dto';

export class OrganisationSoldeDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  nom: string;

  @ApiProperty()
  solde: number;
}

export class TournoiSelectionneDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  nom: string;

  @ApiProperty()
  statut: string;

  @ApiProperty({ nullable: true })
  dateDebut: Date | null;

  @ApiProperty({ nullable: true })
  dateFin: Date | null;
}

export class TournoiDisponibleDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  nom: string;

  @ApiProperty()
  statut: string;

  @ApiProperty({ nullable: true })
  dateDebut: Date | null;
}

export class OrganisationKpisDto {
  @ApiProperty()
  equipes: number;

  @ApiProperty()
  matchsJoues: number;

  @ApiProperty()
  butsMarques: number;

  @ApiProperty()
  ticketsVendus: number;

  @ApiProperty({ type: KpiMetricDto })
  revenus: KpiMetricDto;
}

export class RevenuPointDto {
  @ApiProperty()
  date: string;

  @ApiProperty()
  montant: number;
}

export class EquipeRefDto {
  @ApiProperty()
  nom: string;

  @ApiProperty({ nullable: true })
  logo: string | null;
}

export class ProchainMatchDto {
  @ApiProperty()
  id: string;

  @ApiProperty({ type: EquipeRefDto })
  equipeA: EquipeRefDto;

  @ApiProperty({ type: EquipeRefDto })
  equipeB: EquipeRefDto;

  @ApiProperty()
  date: Date;

  @ApiProperty()
  terrain: string;

  @ApiProperty({ nullable: true })
  arbitre: string | null;

  @ApiProperty()
  statut: string;
}

export class ClassementEquipeDto {
  @ApiProperty()
  equipeId: string;

  @ApiProperty()
  nom: string;

  @ApiProperty({ nullable: true })
  logo: string | null;

  @ApiProperty()
  pts: number;

  @ApiProperty()
  j: number;

  @ApiProperty()
  g: number;

  @ApiProperty()
  n: number;

  @ApiProperty()
  p: number;

  @ApiProperty()
  diff: number;
}

export class ClassementPouleDto {
  @ApiProperty()
  poule: string;

  @ApiProperty({ type: [ClassementEquipeDto] })
  equipes: ClassementEquipeDto[];
}

export class OrganisationCouponsParisDto {
  @ApiProperty()
  gagnes: number;

  @ApiProperty()
  perdus: number;

  @ApiProperty()
  enCours: number;
}

export class OrganisationStatsDto {
  @ApiProperty({ enum: OrganisationStatsRange })
  range: OrganisationStatsRange;

  @ApiProperty()
  generatedAt: string;

  @ApiProperty({ type: OrganisationSoldeDto })
  organisation: OrganisationSoldeDto;

  @ApiProperty({ type: TournoiSelectionneDto, nullable: true })
  tournoiSelectionne: TournoiSelectionneDto | null;

  @ApiProperty({ type: [TournoiDisponibleDto] })
  tournoisDisponibles: TournoiDisponibleDto[];

  @ApiProperty({ type: OrganisationKpisDto })
  kpis: OrganisationKpisDto;

  @ApiProperty({ type: [RevenuPointDto] })
  revenusParPeriode: RevenuPointDto[];

  @ApiProperty({ type: [ProchainMatchDto] })
  prochainsMatchs: ProchainMatchDto[];

  @ApiProperty({ type: [ClassementPouleDto] })
  classementPoules: ClassementPouleDto[];

  @ApiProperty({ type: OrganisationCouponsParisDto })
  couponsParis: OrganisationCouponsParisDto;
}
