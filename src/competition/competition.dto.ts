import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsObject,
  IsString,
  IsUUID,
  Max,
  Min,
} from 'class-validator';

export class RegistrationPlayerDto {
  @IsBoolean()
  hasLicence: boolean;

  @IsOptional()
  @IsString()
  licenceNo?: string;

  @IsOptional()
  @IsString()
  firstName?: string;

  @IsOptional()
  @IsString()
  lastName?: string;

  @IsOptional()
  @IsDateString()
  birthDate?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(120)
  age?: number;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsOptional()
  @IsString()
  photoUrl?: string;

  @IsOptional()
  @IsString()
  position?: string;

  @IsOptional()
  @IsInt()
  numeroMaillot?: number;
}

export class RegistrationRequestDto {
  @IsString()
  teamName: string;

  @IsString()
  city: string;

  @IsOptional()
  @IsString()
  logoUrl?: string;

  @IsOptional()
  coach?: { name?: string; phone?: string };

  @IsOptional()
  @IsInt()
  captainIndex?: number;

  @IsString()
  contactPhone: string;

  @IsArray()
  players: RegistrationPlayerDto[];
}

export class RegistrationReviewDto {
  @IsOptional()
  @IsString()
  reviewNote?: string;
}

export class ApproveRegistrationDto {
  @IsOptional()
  @IsUUID()
  teamId?: string;

  @IsOptional()
  @IsObject()
  playerDecisions?: Record<string, RegistrationPlayerDecisionDto>;
}

export class RegistrationPlayerDecisionDto {
  @IsIn(['attach', 'create'])
  action: 'attach' | 'create';

  @IsOptional()
  @IsString()
  licenceNo?: string;

  @IsOptional()
  @IsString()
  justification?: string;
}

export class OrganizationLimitsDto {
  @IsOptional()
  @IsInt()
  maxTeamsCreated?: number | null;

  @IsOptional()
  @IsInt()
  maxPlayersCreated?: number | null;

  @IsOptional()
  @IsBoolean()
  isVerified?: boolean;
}

export class DecideTeamClaimDto {
  @IsIn(['approved', 'rejected'])
  status: 'approved' | 'rejected';

  @IsOptional()
  @IsString()
  reviewNote?: string;
}

export class CancelReviewEntityDto {
  @IsIn(['player', 'team'])
  entityType: 'player' | 'team';

  @IsUUID()
  entityId: string;

  @IsOptional()
  @IsString()
  reason?: string;
}

export class CreateParticipationDto {
  @IsUUID()
  teamId: string;

  @IsArray()
  playerIds: string[];

  @IsOptional()
  jerseyNumbers?: Record<string, number>;
}

export class DecideParticipationDto {
  @IsIn(['approved', 'rejected'])
  status: 'approved' | 'rejected';

  @IsOptional()
  @IsString()
  reason?: string;
}

export class CreateTransferDto {
  @IsUUID()
  playerId: string;

  @IsUUID()
  toTournamentTeamId: string;

  @IsIn(['transfer', 'loan'])
  type: 'transfer' | 'loan';

  @IsOptional()
  @IsDateString()
  loanUntil?: string;
}

export class DecideTransferDto {
  @IsIn(['approved', 'rejected'])
  status: 'approved' | 'rejected';
}

export class MergePlayersDto {
  @IsUUID()
  keepId: string;

  @IsUUID()
  mergeId: string;
}

export class ReviewPlayerDto {
  @IsBoolean()
  resolved: boolean;
}

export class CreateTeamPlayerInvitationDto {
  @IsOptional()
  @IsString()
  licenceNo?: string;

  @IsOptional()
  newPlayer?: RegistrationPlayerDto;
}

export class ListRegistrationRequestsDto {
  @IsOptional()
  @IsIn(['pending', 'approved', 'rejected', 'needs_info'])
  status?: string;

  @IsOptional()
  @IsUUID()
  tournamentId?: string;
}
