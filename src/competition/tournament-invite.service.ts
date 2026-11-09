import {
  BadRequestException,
  ConflictException,
  GoneException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomBytes } from 'crypto';
import { Express } from 'express';
import { DataSource, EntityManager } from 'typeorm';
import { IFileStorage } from '../shared/domain/file-storage.interface';
import { RegistrationPlayerDto, RegistrationRequestDto } from './competition.dto';
import { CompetitionService } from './competition.service';
import {
  InviteRegistrationPlayerDto,
  InviteRegistrationRequestDto,
  UpdateTournamentInviteDto,
} from './tournament-invite.dto';

interface InviteRow {
  id: string;
  tournament_id: string;
  organization_id: string;
  token: string;
  is_active: boolean;
  expires_at: Date | null;
  max_requests: number | null;
  created_by: string;
  created_at: Date;
  request_count?: number | string;
  name?: string;
}

@Injectable()
export class TournamentInviteService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly competitionService: CompetitionService,
    @Inject('IFileStorage') private readonly fileStorage: IFileStorage,
  ) {}

  async generate(organizationId: string, tournamentId: string, createdBy: string) {
    await this.assertTournament(organizationId, tournamentId);
    const token = randomBytes(32).toString('base64url');
    const [invite] = await this.runInviteQuery(
      `INSERT INTO tournament_invites
        (tournament_id, organization_id, token, is_active, expires_at,
         max_requests, created_by)
       VALUES ($1, $2, $3, true, NULL, NULL, $4)
       ON CONFLICT (tournament_id) DO UPDATE
         SET organization_id = EXCLUDED.organization_id,
             token = EXCLUDED.token,
             is_active = true,
             expires_at = NULL,
             max_requests = NULL,
             created_by = EXCLUDED.created_by,
             created_at = now()
       RETURNING id, tournament_id AS "tournamentId",
                 organization_id AS "organizationId", token,
                 is_active AS "isActive", expires_at AS "expiresAt",
                 max_requests AS "maxRequests", created_by AS "createdBy",
                 created_at AS "createdAt"`,
      [tournamentId, organizationId, token, createdBy],
      this.dataSource,
    );
    return this.withRequestCount(invite);
  }

  async getAdminInvite(organizationId: string, tournamentId: string) {
    await this.assertTournament(organizationId, tournamentId);
    const [invite] = await this.runInviteQuery(
      `SELECT ti.id, ti.tournament_id AS "tournamentId",
              ti.organization_id AS "organizationId", ti.token,
              ti.is_active AS "isActive", ti.expires_at AS "expiresAt",
              ti.max_requests AS "maxRequests", ti.created_by AS "createdBy",
              ti.created_at AS "createdAt",
              COUNT(rr.id)::int AS "requestCount"
       FROM tournament_invites ti
       LEFT JOIN registration_requests rr ON rr.invite_id = ti.id
       WHERE ti.organization_id = $1 AND ti.tournament_id = $2
       GROUP BY ti.id`,
      [organizationId, tournamentId],
      this.dataSource,
    );
    return invite ?? null;
  }

  async update(
    organizationId: string,
    tournamentId: string,
    changes: UpdateTournamentInviteDto,
  ) {
    await this.assertTournament(organizationId, tournamentId);
    const set: string[] = [];
    const params: unknown[] = [organizationId, tournamentId];

    if (changes.isActive !== undefined) {
      params.push(changes.isActive);
      set.push(`is_active = $${params.length}`);
    }
    if (Object.prototype.hasOwnProperty.call(changes, 'expiresAt')) {
      params.push(changes.expiresAt ?? null);
      set.push(`expires_at = $${params.length}`);
    }
    if (Object.prototype.hasOwnProperty.call(changes, 'maxRequests')) {
      params.push(changes.maxRequests ?? null);
      set.push(`max_requests = $${params.length}`);
    }
    if (!set.length) {
      throw new BadRequestException('Aucune modification à enregistrer');
    }

    const [updated] = await this.runInviteQuery(
      `UPDATE tournament_invites
       SET ${set.join(', ')}
       WHERE organization_id = $1 AND tournament_id = $2
       RETURNING id`,
      params,
      this.dataSource,
    );
    if (!updated) throw new NotFoundException('Aucun lien d’invitation à modifier');
    return this.getAdminInvite(organizationId, tournamentId);
  }

  async getPublicInvite(token: string) {
    const invite = await this.findUsableInvite(token);
    return {
      id: invite.id,
      tournamentId: invite.tournament_id,
      name: invite.name,
      logo: null,
      startDate: null,
      endDate: null,
      isActive: true,
    };
  }

  async searchTeams(token: string, query: string, page = 1) {
    await this.findUsableInvite(token);
    const trimmed = query.trim();
    if (!trimmed) return { items: [], total: 0, page, limit: 10 };
    if (trimmed.length > 100) {
      throw new BadRequestException('La recherche ne peut pas dépasser 100 caractères');
    }
    if (!Number.isSafeInteger(page) || page < 1 || page > 100000) {
      throw new BadRequestException('Le numéro de page doit être supérieur à zéro');
    }

    const [normalized] = await this.dataSource.query(
      `SELECT lower(regexp_replace(trim(unaccent($1)), '[[:space:]]+', ' ', 'g')) AS value`,
      [trimmed],
    );
    const name = normalized.value as string;
    const offset = (page - 1) * 10;
    const [count] = await this.dataSource.query(
      `SELECT COUNT(*)::int AS total
       FROM teams t
       WHERE t.is_active = true
         AND similarity(COALESCE(t.name_normalized, ''), $1) > 0.25`,
      [name],
    );
    const items = await this.dataSource.query(
      `SELECT t.id, t.name, COALESCE(t.logo_url, t.logo) AS logo,
              t.city, t.licence_no AS "licenceNo",
              COUNT(tp.player_id) FILTER (
                WHERE tp.left_at IS NULL AND tp.deleted_at IS NULL
              )::int AS "playersCount"
       FROM teams t
       LEFT JOIN team_players tp ON tp.team_id = t.id
       WHERE t.is_active = true
         AND similarity(COALESCE(t.name_normalized, ''), $1) > 0.25
       GROUP BY t.id
       ORDER BY similarity(COALESCE(t.name_normalized, ''), $1) DESC, t.name
       LIMIT 10 OFFSET $2`,
      [name, offset],
    );
    return { items, total: Number(count?.total ?? 0), page, limit: 10 };
  }

  async getTeamPlayers(token: string, teamId: string) {
    await this.findUsableInvite(token);
    const [team] = await this.dataSource.query(
      `SELECT id FROM teams WHERE id = $1 AND is_active = true`,
      [teamId],
    );
    if (!team) throw new NotFoundException('Équipe introuvable');
    return this.dataSource.query(
      `SELECT p.id, p.first_name AS "firstName", p.last_name AS "lastName",
              tp.poste, tp."numeroMaillot" AS "numeroMaillot",
              p.photo_url AS "photoUrl", p.licence_no AS "licenceNo"
       FROM team_players tp
       JOIN players p ON p.id = tp.player_id
       WHERE tp.team_id = $1 AND tp.left_at IS NULL AND tp.deleted_at IS NULL
         AND p.is_suspended = false AND p.merged_into IS NULL
       ORDER BY p.last_name, p.first_name`,
      [teamId],
    );
  }

  async createRegistrationRequest(
    token: string,
    payload: InviteRegistrationRequestDto,
    logoFile?: Express.Multer.File,
  ) {
    await this.findUsableInvite(token);
    if (payload.team.existingTeamId && logoFile) {
      throw new BadRequestException('Le logo ne peut être envoyé que pour une nouvelle équipe');
    }
    if (logoFile) this.validateImage(logoFile);
    const logoUrl = logoFile
      ? await this.fileStorage.upload(logoFile, 'tournament-invites')
      : undefined;

    return this.dataSource.transaction(async (manager) => {
      const invite = await this.findUsableInvite(token, manager, true);
      if (
        invite.max_requests !== null &&
        Number(invite.request_count ?? 0) >= invite.max_requests
      ) {
        throw new ConflictException('Le nombre maximal de demandes pour ce lien est atteint');
      }

      const request = await this.toRegistrationRequest(
        manager,
        payload,
        logoUrl,
      );
      return this.competitionService.createRegistrationRequest(
        invite.tournament_id,
        request,
        manager,
        invite.id,
        payload.team.existingTeamId,
      );
    });
  }

  private async toRegistrationRequest(
    manager: EntityManager,
    payload: InviteRegistrationRequestDto,
    logoUrl?: string,
  ): Promise<RegistrationRequestDto> {
    const team = payload.team;
    const existingTeamId = team.existingTeamId;
    let teamLogoUrl = logoUrl;
    let teamName = team.name?.trim();
    let city = team.city?.trim();

    if (existingTeamId) {
      if (team.name || team.city) {
        throw new BadRequestException(
          'Une demande doit choisir une équipe existante ou renseigner une nouvelle équipe',
        );
      }
      const [existingTeam] = await manager.query(
        `SELECT id, name, city, commune, logo_url
         FROM teams WHERE id = $1 AND is_active = true`,
        [existingTeamId],
      );
      if (!existingTeam) {
        throw new NotFoundException('L’équipe sélectionnée est introuvable ou inactive');
      }
      teamName = existingTeam.name;
      city = existingTeam.city ?? existingTeam.commune ?? '';
      teamLogoUrl = existingTeam.logo_url ?? undefined;
    } else if (!teamName || !city) {
      throw new BadRequestException(
        'Le nom et la commune de la nouvelle équipe sont obligatoires',
      );
    }

    const players: RegistrationPlayerDto[] = [];
    for (const [index, player] of payload.players.entries()) {
      players.push(
        await this.toRegistrationPlayer(manager, player, existingTeamId, index),
      );
    }
    const jerseyNumbers = players
      .map((player) => player.numeroMaillot)
      .filter((number): number is number => number !== undefined);
    if (new Set(jerseyNumbers).size !== jerseyNumbers.length) {
      throw new BadRequestException('Deux joueurs ne peuvent pas porter le même numéro de maillot');
    }
    return {
      teamName: teamName as string,
      city: city as string,
      contactPhone: team.contactPhone.trim(),
      ...(teamLogoUrl ? { logoUrl: teamLogoUrl } : {}),
      ...(team.coach?.trim() ? { coach: { name: team.coach.trim() } } : {}),
      players,
    };
  }

  private async toRegistrationPlayer(
    manager: EntityManager,
    player: InviteRegistrationPlayerDto,
    existingTeamId: string | undefined,
    index: number,
  ) {
    const identifiers = [
      Boolean(player.playerId),
      Boolean(player.licenceNo),
      Boolean(player.firstName || player.lastName || player.dateNaissance || player.age !== undefined),
    ].filter(Boolean).length;
    if (identifiers !== 1) {
      throw new BadRequestException(
        `Ligne ${index + 1} : choisissez un joueur de l’équipe, une licence ou renseignez un nouveau joueur`,
      );
    }
    if (player.playerId) {
      if (!existingTeamId) {
        throw new BadRequestException(
          `Ligne ${index + 1} : un joueur existant nécessite une équipe déjà sélectionnée`,
        );
      }
      const [existingPlayer] = await manager.query(
        `SELECT p.licence_no, tp."numeroMaillot", tp.poste
         FROM team_players tp
         JOIN players p ON p.id = tp.player_id
         WHERE tp.team_id = $1 AND tp.player_id = $2
           AND tp.left_at IS NULL AND tp.deleted_at IS NULL
           AND p.is_suspended = false
           AND p.merged_into IS NULL`,
        [existingTeamId, player.playerId],
      );
      if (!existingPlayer?.licence_no) {
        throw new BadRequestException(
          `Ligne ${index + 1} : ce joueur ne fait pas partie de l’équipe sélectionnée`,
        );
      }
      return {
        hasLicence: true,
        licenceNo: existingPlayer.licence_no,
        numeroMaillot: player.numeroMaillot ?? existingPlayer.numeroMaillot ?? undefined,
        position: player.poste ?? existingPlayer.poste ?? undefined,
      };
    }
    if (player.licenceNo) {
      return {
        hasLicence: true,
        licenceNo: player.licenceNo.trim(),
        numeroMaillot: player.numeroMaillot,
        position: player.poste,
      };
    }
    if (!player.firstName?.trim() || !player.lastName?.trim()) {
      throw new BadRequestException(
        `Ligne ${index + 1} : prénom et nom sont obligatoires`,
      );
    }
    if (player.dateNaissance && player.age !== undefined) {
      throw new BadRequestException(
        `Ligne ${index + 1} : renseignez l’âge ou la date de naissance, pas les deux`,
      );
    }
    if (!player.dateNaissance && player.age === undefined) {
      throw new BadRequestException(
        `Ligne ${index + 1} : l’âge ou la date de naissance est obligatoire`,
      );
    }
    return {
      hasLicence: false,
      firstName: player.firstName.trim(),
      lastName: player.lastName.trim(),
      birthDate: player.dateNaissance,
      age: player.age,
      phone: player.phone?.trim() || undefined,
      photoUrl: player.photo?.trim() || undefined,
      position: player.poste?.trim() || undefined,
      numeroMaillot: player.numeroMaillot,
    };
  }

  private async assertTournament(organizationId: string, tournamentId: string) {
    const [tournament] = await this.dataSource.query(
      `SELECT id FROM tournois WHERE id = $1 AND organization_id = $2`,
      [tournamentId, organizationId],
    );
    if (!tournament) {
      throw new NotFoundException('Tournoi introuvable dans cette organisation');
    }
  }

  private async findUsableInvite(
    token: string,
    manager: EntityManager = this.dataSource.manager,
    lock = false,
  ): Promise<InviteRow> {
    if (!/^[A-Za-z0-9_-]{43,128}$/.test(token)) {
      throw new NotFoundException('Ce lien d’invitation est invalide');
    }
    const [invite] = await this.runInviteQuery<InviteRow>(
      `SELECT ti.id, ti.tournament_id, ti.organization_id, ti.token,
              ti.is_active, ti.expires_at, ti.max_requests, ti.created_by,
              ti.created_at, t.name,
              (SELECT COUNT(*)::int FROM registration_requests rr
               WHERE rr.invite_id = ti.id) AS request_count
       FROM tournament_invites ti
       JOIN tournois t ON t.id = ti.tournament_id
       WHERE ti.token = $1
       ${lock ? 'FOR UPDATE OF ti' : ''}`,
      [token],
      manager,
    );
    if (!invite) throw new NotFoundException('Ce lien d’invitation est invalide');
    if (!invite.is_active) {
      throw new GoneException('Ce lien d’invitation a été désactivé');
    }
    if (invite.expires_at && new Date(invite.expires_at as Date | string).getTime() <= Date.now()) {
      throw new GoneException('Ce lien d’invitation a expiré');
    }
    if (
      invite.max_requests !== null &&
      Number(invite.request_count ?? 0) >= invite.max_requests
    ) {
      throw new ConflictException('Le nombre maximal de demandes pour ce lien est atteint');
    }
    return invite as InviteRow;
  }

  private async withRequestCount(invite: Record<string, unknown>) {
    const [count] = await this.runInviteQuery(
      `SELECT COUNT(*)::int AS total
       FROM registration_requests WHERE invite_id = $1`,
      [invite.id],
      this.dataSource,
    );
    return { ...invite, requestCount: Number(count?.total ?? 0) };
  }

  private async ensureTournamentInviteSchema(
    manager: DataSource | EntityManager = this.dataSource,
  ): Promise<void> {
    const [inviteTableExists] = await manager.query(
      `SELECT to_regclass('public.tournament_invites') AS table_name`,
    );
    if (!inviteTableExists?.table_name) {
      await manager.query(`
        CREATE TABLE IF NOT EXISTS tournament_invites (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          tournament_id uuid NOT NULL UNIQUE REFERENCES tournois(id) ON DELETE CASCADE,
          organization_id uuid NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
          token varchar(128) NOT NULL UNIQUE,
          is_active boolean NOT NULL DEFAULT true,
          expires_at timestamptz,
          max_requests integer CHECK (max_requests IS NULL OR max_requests > 0),
          created_by uuid NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
          created_at timestamptz NOT NULL DEFAULT now()
        );
      `);
    }

    const [registrationRequestsExists] = await manager.query(
      `SELECT to_regclass('public.registration_requests') AS table_name`,
    );
    if (registrationRequestsExists?.table_name) {
      await manager.query(`
        ALTER TABLE registration_requests
          ADD COLUMN IF NOT EXISTS invite_id uuid;
        ALTER TABLE registration_requests
          DROP CONSTRAINT IF EXISTS registration_requests_invite_id_fkey;
        ALTER TABLE registration_requests
          ADD CONSTRAINT registration_requests_invite_id_fkey
            FOREIGN KEY (invite_id) REFERENCES tournament_invites(id) ON DELETE SET NULL;
        CREATE INDEX IF NOT EXISTS IDX_tournament_invites_org_tournament
          ON tournament_invites (organization_id, tournament_id);
        CREATE INDEX IF NOT EXISTS IDX_registration_requests_invite
          ON registration_requests (invite_id) WHERE invite_id IS NOT NULL;
      `);
    }
  }

  private async runInviteQuery<T = Record<string, unknown>>(
    sql: string,
    params: unknown[] = [],
    manager: DataSource | EntityManager = this.dataSource,
  ): Promise<T[]> {
    try {
      return await manager.query(sql, params);
    } catch (error) {
      const err = error as { code?: string; message?: string };
      const relationMissing =
        err.code === '42P01' || /relation .* does not exist|n'existe pas/i.test(err.message ?? '');
      if (!relationMissing) {
        throw error;
      }
      await this.ensureTournamentInviteSchema(manager as EntityManager);
      return await manager.query(sql, params);
    }
  }

  private validateImage(file: Express.Multer.File) {
    if (file.size > 2 * 1024 * 1024) {
      throw new BadRequestException('Le logo ne doit pas dépasser 2 Mo');
    }
    const bytes = file.buffer;
    const validJpeg =
      file.mimetype === 'image/jpeg' &&
      bytes.length >= 3 &&
      bytes[0] === 0xff &&
      bytes[1] === 0xd8 &&
      bytes[2] === 0xff;
    const validPng =
      file.mimetype === 'image/png' &&
      bytes.length >= 8 &&
      bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    const validWebp =
      file.mimetype === 'image/webp' &&
      bytes.length >= 12 &&
      bytes.toString('ascii', 0, 4) === 'RIFF' &&
      bytes.toString('ascii', 8, 12) === 'WEBP';
    if (!validJpeg && !validPng && !validWebp) {
      throw new BadRequestException('Le logo doit être une image JPG, PNG ou WebP valide');
    }
  }
}
