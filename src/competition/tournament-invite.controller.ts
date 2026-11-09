import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { plainToInstance } from 'class-transformer';
import { validateSync, ValidationError } from 'class-validator';
import { Express } from 'express';
import { memoryStorage } from 'multer';
import { AccountGuard } from '../account/adapter/guard/account.guard';
import { OrganizationRoleGuard } from './competition.guard';
import {
  InviteRegistrationRequestDto,
  PublicInviteTeamSearchDto,
  UpdateTournamentInviteDto,
} from './tournament-invite.dto';
import { TournamentInviteService } from './tournament-invite.service';

const validationMessages = (errors: ValidationError[]): string[] =>
  errors.flatMap((error) => [
    ...Object.values(error.constraints ?? {}),
    ...validationMessages(error.children ?? []),
  ]);

@ApiTags('tournament invites')
@ApiBearerAuth()
@UseGuards(AccountGuard, OrganizationRoleGuard)
@UsePipes(new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  forbidUnknownValues: true,
  transform: true,
}))
@Controller('organizations/:orgId/tournaments/:id/invite')
export class OrganizationTournamentInviteController {
  constructor(private readonly inviteService: TournamentInviteService) {}

  @Post()
  generate(
    @Param('orgId') organizationId: string,
    @Param('id') tournamentId: string,
    @Req() request: any,
  ) {
    return this.inviteService.generate(
      organizationId,
      tournamentId,
      request.account.id,
    );
  }

  @Get()
  get(
    @Param('orgId') organizationId: string,
    @Param('id') tournamentId: string,
  ) {
    return this.inviteService.getAdminInvite(organizationId, tournamentId);
  }

  @Patch()
  update(
    @Param('orgId') organizationId: string,
    @Param('id') tournamentId: string,
    @Body() changes: UpdateTournamentInviteDto,
  ) {
    return this.inviteService.update(organizationId, tournamentId, changes);
  }
}

@ApiTags('public tournament invites')
@UsePipes(new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  forbidUnknownValues: true,
  transform: true,
}))
@Controller('public/invites')
export class PublicTournamentInviteController {
  constructor(private readonly inviteService: TournamentInviteService) {}

  @Get(':token')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  get(@Param('token') token: string) {
    return this.inviteService.getPublicInvite(token);
  }

  @Get(':token/teams')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  searchTeams(
    @Param('token') token: string,
    @Query() query: PublicInviteTeamSearchDto,
  ) {
    return this.inviteService.searchTeams(token, query.q ?? '', query.page ?? 1);
  }

  @Get(':token/teams/:teamId/players')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  getTeamPlayers(
    @Param('token') token: string,
    @Param('teamId', new ParseUUIDPipe()) teamId: string,
  ) {
    return this.inviteService.getTeamPlayers(token, teamId);
  }

  @Post(':token/registration-requests')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiConsumes('multipart/form-data', 'application/json')
  @UseInterceptors(
    FileInterceptor('logo', {
      storage: memoryStorage(),
      limits: { fileSize: 2 * 1024 * 1024 },
      fileFilter: (_request, file, callback) => {
        if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)) {
          callback(new BadRequestException('Le logo doit être une image JPG, PNG ou WebP'), false);
          return;
        }
        callback(null, true);
      },
    }),
  )
  createRegistrationRequest(
    @Param('token') token: string,
    @Body() body: unknown,
    @UploadedFile() logo?: Express.Multer.File,
  ) {
    const value = this.readPayload(body);
    const payload = plainToInstance(InviteRegistrationRequestDto, value);
    const errors = validateSync(payload, {
      whitelist: true,
      forbidNonWhitelisted: true,
      forbidUnknownValues: true,
      validationError: { target: false, value: false },
    });
    if (errors.length) {
      throw new BadRequestException(validationMessages(errors));
    }
    return this.inviteService.createRegistrationRequest(token, payload, logo);
  }

  private readPayload(body: unknown): unknown {
    if (typeof body !== 'object' || body === null || Array.isArray(body)) {
      throw new BadRequestException('Le contenu de la demande est invalide');
    }
    const formPayload = (body as Record<string, unknown>).payload;
    if (typeof formPayload !== 'string') return body;
    let payload: unknown;
    try {
      payload = JSON.parse(formPayload);
    } catch {
      throw new BadRequestException('Le contenu JSON de la demande est invalide');
    }
    if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) {
      throw new BadRequestException('Le contenu de la demande est invalide');
    }
    return payload;
  }
}
