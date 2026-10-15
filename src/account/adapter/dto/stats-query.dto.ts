import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsUUID } from 'class-validator';

export enum SuperAdminStatsRange {
  D7 = '7d',
  D30 = '30d',
  M12 = '12m',
}

export enum OrganisationStatsRange {
  D7 = '7d',
  D30 = '30d',
  ALL = 'all',
}

export class SuperAdminStatsQueryDto {
  @ApiPropertyOptional({ enum: SuperAdminStatsRange, default: SuperAdminStatsRange.D30 })
  @IsOptional()
  @IsEnum(SuperAdminStatsRange)
  range?: SuperAdminStatsRange = SuperAdminStatsRange.D30;
}

export class OrganisationStatsQueryDto {
  @ApiPropertyOptional({ enum: OrganisationStatsRange, default: OrganisationStatsRange.D30 })
  @IsOptional()
  @IsEnum(OrganisationStatsRange)
  range?: OrganisationStatsRange = OrganisationStatsRange.D30;

  @ApiPropertyOptional({ format: 'uuid', description: 'Tournoi cible (doit appartenir à l’organisation)' })
  @IsOptional()
  @IsUUID()
  tournoiId?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Obligatoire pour SUPER_ADMIN. Ignoré pour un admin d’organisation.',
  })
  @IsOptional()
  @IsUUID()
  organisationId?: string;
}
