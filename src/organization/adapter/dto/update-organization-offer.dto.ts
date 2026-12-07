import { ApiProperty } from '@nestjs/swagger';
import { IsEnum } from 'class-validator';
import { OrganizationOffer } from '../../framework/database/schema/organization.entity';

export class UpdateOrganizationOfferDto {
  @ApiProperty({ enum: OrganizationOffer })
  @IsEnum(OrganizationOffer)
  offer: OrganizationOffer;
}
