import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsDefined,
  IsInt,
  IsUrl,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

export class UpdateTournamentInviteDto {
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsDateString()
  expiresAt?: string | null;

  @IsOptional()
  @IsInt()
  @Min(1)
  maxRequests?: number | null;
}

export class PublicInviteTeamSearchDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100000)
  page?: number;
}

export class InviteRegistrationTeamDto {
  @IsOptional()
  @IsUUID()
  existingTeamId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  coach?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  city?: string;

  @IsString()
  @MaxLength(32)
  contactPhone: string;
}

export class InviteRegistrationPlayerDto {
  @IsOptional()
  @IsUUID()
  playerId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  licenceNo?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  firstName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  lastName?: string;

  @IsOptional()
  @IsDateString()
  dateNaissance?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(120)
  age?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(999)
  numeroMaillot?: number;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  poste?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  phone?: string;

  @IsOptional()
  @IsUrl({ protocols: ['http', 'https'], require_protocol: true })
  @MaxLength(2048)
  photo?: string;
}

export class InviteRegistrationRequestDto {
  @IsDefined()
  @ValidateNested()
  @Type(() => InviteRegistrationTeamDto)
  team: InviteRegistrationTeamDto;

  @IsDefined()
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => InviteRegistrationPlayerDto)
  players: InviteRegistrationPlayerDto[];
}
