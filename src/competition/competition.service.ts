import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { DataSource, EntityManager } from 'typeorm';
import { PlatformRole } from '../account/domain/account.enum';
import {
  ApproveRegistrationDto,
  CreateParticipationDto,
  CreateTeamPlayerInvitationDto,
  CreateTransferDto,
  DecideTeamClaimDto,
  DecideParticipationDto,
  DecideTransferDto,
  OrganizationLimitsDto,
  RegistrationPlayerDto,
  RegistrationRequestDto,
} from './competition.dto';
import { LicenceService } from './licence.service';
import {
  NOTIFICATION_SERVICE,
  NotificationService,
} from './notification.service';
import { Inject } from '@nestjs/common';

interface AccountContext {
  id: string;
  platformRole: PlatformRole;
  firstname?: string;
  lastname?: string;
}

interface RegistrationScope {
  organizationId?: string;
  tournamentId?: string;
  superAdmin: boolean;
}

interface RegistrationPayload extends RegistrationRequestDto {
  existingTeamId?: string;
  suspects?: { teams: Record<string, unknown>[] };
}

interface PlayerRow {
  id: string;
  licence_no: string;
  first_name: string;
  last_name: string;
  phone: string | null;
  photo_url: string | null;
  user_id: string | null;
  is_suspended: boolean;
  merged_into: string | null;
  needs_review: boolean;
  name?: string;
}

@Injectable()
export class CompetitionService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly licenceService: LicenceService,
    @Inject(NOTIFICATION_SERVICE)
    private readonly notificationService: NotificationService,
  ) {}

  async createRegistrationRequest(
    tournamentId: string,
    data: RegistrationRequestDto,
    manager?: EntityManager,
    inviteId?: string,
    existingTeamId?: string,
  ) {
    const query = manager
      ? manager.query.bind(manager)
      : this.dataSource.query.bind(this.dataSource);
    const tournament = await this.getTournament(
      tournamentId,
      manager ?? this.dataSource.manager,
    );
    if (!tournament.registrations_open) {
      throw new ConflictException('Les inscriptions à ce tournoi sont fermées');
    }
    this.validateRegistration(
      data,
      tournament.min_players,
      tournament.max_players,
      Boolean(existingTeamId),
    );

    const claimedPlayers = new Set<string>();
    const submittedIdentities = new Set<string>();
    const submittedPhones = new Set<string>();
    const resolvedPlayerNames: Array<{ firstName?: string; lastName?: string }> = [];
    for (let index = 0; index < data.players.length; index += 1) {
      const player = data.players[index];
      if (player.hasLicence) {
        if (
          !player.licenceNo ||
          !this.licenceService.isValidLicence(player.licenceNo)
        ) {
          throw new BadRequestException(
            `Ligne ${index + 1} : numéro de licence absent ou invalide`,
          );
        }
        let found = await query(
          `SELECT id, licence_no, first_name, last_name, birth_date, phone,
                  is_suspended, merged_into
           FROM players WHERE licence_no = $1`,
          [player.licenceNo],
        );
        if (!found.length) {
          throw new BadRequestException(
            `Ligne ${index + 1} : cette licence n’existe pas`,
          );
        }
        let resolved = found[0] as {
          id: string;
          first_name: string;
          last_name: string;
          birth_date: string;
          phone: string | null;
          is_suspended: boolean;
          merged_into: string | null;
        };
        const visited = new Set<string>();
        while (resolved.merged_into) {
          if (visited.has(resolved.id)) {
            throw new ConflictException(
              'Une boucle de fusion de joueurs existe',
            );
          }
          visited.add(resolved.id);
          found = await query(
            `SELECT id, first_name, last_name, birth_date, phone,
                    is_suspended, merged_into
             FROM players WHERE id = $1`,
            [resolved.merged_into],
          );
          if (!found.length) {
            throw new ConflictException(
              'La fusion de cette licence est invalide',
            );
          }
          resolved = found[0];
        }
        if (resolved.is_suspended) {
          throw new BadRequestException(`Ligne ${index + 1} : joueur suspendu`);
        }
        const identity = this.personKey({
          firstName: resolved.first_name,
          lastName: resolved.last_name,
          birthDate: resolved.birth_date,
        });
        if (
          claimedPlayers.has(resolved.id) ||
          (identity !== '||' && submittedIdentities.has(identity)) ||
          (resolved.phone && submittedPhones.has(resolved.phone.trim()))
        ) {
          throw new BadRequestException(
            `Ligne ${index + 1} : joueur déjà présent dans la demande`,
          );
        }
        claimedPlayers.add(resolved.id);
        if (identity !== '||') submittedIdentities.add(identity);
        if (resolved.phone) submittedPhones.add(resolved.phone.trim());
        resolvedPlayerNames[index] = {
          firstName: resolved.first_name,
          lastName: resolved.last_name,
        };
      } else {
        this.validateNewPlayer(player, index);
        const personKey = this.personKey(player);
        if (
          submittedIdentities.has(personKey) ||
          (player.phone && submittedPhones.has(player.phone.trim()))
        ) {
          throw new BadRequestException(
            `Ligne ${index + 1} : joueur en doublon dans la demande`,
          );
        }
        submittedIdentities.add(personKey);
        if (player.phone) submittedPhones.add(player.phone.trim());
        resolvedPlayerNames[index] = {
          firstName: player.firstName,
          lastName: player.lastName,
        };
      }
    }
    if (
      data.captainIndex !== undefined &&
      (!Number.isInteger(data.captainIndex) ||
        data.captainIndex < 0 ||
        data.captainIndex >= data.players.length)
    ) {
      throw new BadRequestException('La référence du capitaine est invalide');
    }

    const nameNormalized = this.normalize(data.teamName);
    const cityNormalized = this.normalize(data.city);
    const suspects = await query(
      `SELECT id, name, city, licence_no, logo_url,
              similarity(name_normalized, $1) AS similarity
       FROM teams
       WHERE similarity(name_normalized, $1) > 0.5
         AND (city_normalized = $2 OR city_normalized IS NULL OR $2 = '')
       ORDER BY similarity DESC LIMIT 10`,
      [nameNormalized, cityNormalized],
    );
    const payload: RegistrationPayload = {
      ...data,
      players: data.players.map((player, index) => ({
        ...player,
        ...resolvedPlayerNames[index],
      })),
      ...(existingTeamId ? { existingTeamId } : {}),
      suspects: { teams: suspects },
    };
    const [request] = inviteId
      ? await query(
          `INSERT INTO registration_requests
            (tournament_id, payload, contact_phone, invite_id)
           VALUES ($1, $2::jsonb, $3, $4)
           RETURNING id, status`,
          [tournamentId, JSON.stringify(payload), data.contactPhone, inviteId],
        )
      : await query(
          `INSERT INTO registration_requests
            (tournament_id, payload, contact_phone)
           VALUES ($1, $2::jsonb, $3)
           RETURNING id, status`,
          [tournamentId, JSON.stringify(payload), data.contactPhone],
        );
    return request;
  }

  async listRegistrationRequests(filters: {
    status?: string;
    tournamentId?: string;
  }) {
    const clauses: string[] = [];
    const params: unknown[] = [];
    if (filters.status) {
      params.push(filters.status);
      clauses.push(`status = $${params.length}`);
    }
    if (filters.tournamentId) {
      params.push(filters.tournamentId);
      clauses.push(`tournament_id = $${params.length}`);
    }
    return this.dataSource.query(
      `SELECT id, tournament_id, status, contact_phone, review_note,
              created_team_id, created_at, payload
       FROM registration_requests
       ${clauses.length ? `WHERE ${clauses.join(' AND ')}` : ''}
       ORDER BY created_at DESC`,
      params,
    ).then((requests: Record<string, unknown>[]) =>
      requests.map((request) => this.withRegistrationTeamSummary(request)),
    );
  }

  async listOrganizationRegistrationRequests(
    organizationId: string,
    tournamentId: string,
    filters: { status?: string; tournamentId?: string },
    account: AccountContext,
  ) {
    await this.assertRegistrationScope(
      organizationId,
      tournamentId,
      account,
      account.platformRole === PlatformRole.SUPER_ADMIN,
    );
    if (filters.tournamentId && filters.tournamentId !== tournamentId) {
      throw new BadRequestException(
        'Le filtre tournoi doit correspondre au tournoi de la route',
      );
    }
    const params: unknown[] = [tournamentId];
    const statusClause = filters.status
      ? (params.push(filters.status), ` AND status = $${params.length}`)
      : '';
    return this.dataSource.query(
      `SELECT id, tournament_id, status, contact_phone, review_note,
              created_team_id, created_at, payload
       FROM registration_requests
       WHERE tournament_id = $1${statusClause}
       ORDER BY created_at DESC`,
      params,
    ).then((requests: Record<string, unknown>[]) =>
      requests.map((request) => this.withRegistrationTeamSummary(request)),
    );
  }

  private withRegistrationTeamSummary(request: Record<string, unknown>) {
    const { payload: rawPayload, ...summary } = request;
    const payload = rawPayload as RegistrationPayload;
    return {
      ...summary,
      team_summary: {
        teamName: payload.teamName,
        city: payload.city,
        logoUrl: payload.logoUrl ?? null,
        coachName: payload.coach?.name ?? null,
        playerCount: Array.isArray(payload.players) ? payload.players.length : 0,
        players: Array.isArray(payload.players)
          ? payload.players.map((player) => ({
              name: [player.firstName, player.lastName].filter(Boolean).join(' '),
              numeroMaillot: player.numeroMaillot ?? null,
              position: player.position ?? null,
            }))
          : [],
      },
    };
  }

  async getOrganizationRegistrationRequest(
    organizationId: string,
    tournamentId: string,
    requestId: string,
    account: AccountContext,
  ) {
    await this.assertRegistrationScope(
      organizationId,
      tournamentId,
      account,
      account.platformRole === PlatformRole.SUPER_ADMIN,
    );
    const request = await this.getRegistrationRequest(requestId, true);
    if (request.tournament_id !== tournamentId) {
      throw new NotFoundException('Demande introuvable dans ce tournoi');
    }
    return request;
  }

  async getRegistrationRequest(id: string, minimalSuspects = false) {
    const [request] = await this.dataSource.query(
      `SELECT * FROM registration_requests WHERE id = $1`,
      [id],
    );
    if (!request) throw new NotFoundException('Demande introuvable');
    const payload = request.payload as RegistrationPayload;
    const teamsSuspects = payload.suspects?.teams ?? [];
    const playerSuspects = [];
    for (const [index, player] of payload.players.entries()) {
      if (player.hasLicence) continue;
      const firstName = this.normalize(player.firstName ?? '');
      const lastName = this.normalize(player.lastName ?? '');
      const candidates = await this.dataSource.query(
        `SELECT id, licence_no, first_name, last_name, birth_date, phone,
                photo_url,
                (birth_date = $3::date AND lower(unaccent(first_name)) = $1
                 AND lower(unaccent(last_name)) = $2) AS exact_match
         FROM players
         WHERE merged_into IS NULL
           AND (
             (birth_date = $3::date AND lower(unaccent(first_name)) = $1
              AND lower(unaccent(last_name)) = $2)
             OR ($4::text IS NOT NULL AND phone = $4)
             OR similarity(lower(unaccent(coalesce(first_name, '') || ' ' ||
                                           coalesce(last_name, ''))), $5) > 0.5
           )
         ORDER BY exact_match DESC LIMIT 10`,
        [
          firstName,
          lastName,
          player.birthDate,
          player.phone ?? null,
          `${firstName} ${lastName}`,
        ],
      );
      playerSuspects.push({
        playerIndex: index,
        players: minimalSuspects
          ? candidates.map((candidate: Record<string, any>) => ({
              licenceNo: candidate.licence_no,
              firstName: candidate.first_name,
              lastNameInitial: candidate.last_name?.[0] ?? '',
              photoUrl: candidate.photo_url,
            }))
          : candidates,
      });
    }
    return {
      ...request,
      payload: minimalSuspects
        ? {
            ...payload,
            suspects: {
              teams: teamsSuspects.map((team: Record<string, any>) => ({
                name: team.name,
                city: team.city,
                licenceNo: team.licence_no,
                logoUrl: team.logo_url,
              })),
            },
          }
        : payload,
      playerSuspects,
      teamsSuspects: minimalSuspects
        ? teamsSuspects.map((team: Record<string, any>) => ({
            name: team.name,
            city: team.city,
            licenceNo: team.licence_no,
            logoUrl: team.logo_url,
          }))
        : (payload.suspects?.teams ?? []),
    };
  }

  async approveRegistrationRequest(
    requestId: string,
    reviewer: AccountContext,
    choices: ApproveRegistrationDto,
    scope: RegistrationScope = { superAdmin: true },
  ) {
    const result = await this.dataSource.transaction(async (manager) => {
      const [request] = await manager.query(
        `SELECT * FROM registration_requests WHERE id = $1 FOR UPDATE`,
        [requestId],
      );
      if (!request) throw new NotFoundException('Demande introuvable');
      if (request.status !== 'pending' && request.status !== 'needs_info') {
        throw new ConflictException('Cette demande a déjà été traitée');
      }
      await this.assertRegistrationScope(
        scope.organizationId,
        scope.tournamentId,
        reviewer,
        scope.superAdmin,
        manager,
        request.tournament_id,
      );
      const payload = request.payload as RegistrationPayload;
      const tournament = await this.getTournament(
        request.tournament_id,
        manager,
      );
      const [tournamentDetails] = await manager.query(
        `SELECT t.name, t.organization_id, o.name AS organization_name
         FROM tournois t
         LEFT JOIN organization o ON o.id = t.organization_id
         WHERE t.id = $1`,
        [request.tournament_id],
      );
      if (
        payload.players.length < tournament.min_players ||
        payload.players.length > tournament.max_players
      ) {
        throw new ConflictException(
          'L’effectif ne respecte plus les limites du tournoi',
        );
      }

      const city = payload.city.trim();
      const cityNormalized = this.normalize(city);
      const nameNormalized = this.normalize(payload.teamName);
      let teamId: string;
      let teamLicenceNo: string;
      let claimId: string | undefined;
      if (choices.teamId && !scope.superAdmin) {
        throw new ForbiddenException(
          'Seul le super-admin peut rattacher directement une équipe existante',
        );
      }
      if (choices.teamId) {
        const [team] = await manager.query(
          `SELECT id, licence_no FROM teams WHERE id = $1 AND is_active = true`,
          [choices.teamId],
        );
        if (!team)
          throw new BadRequestException(
            'Équipe de rattachement introuvable ou inactive',
          );
        teamId = team.id;
        teamLicenceNo = team.licence_no;
      } else if (payload.existingTeamId) {
        const [team] = await manager.query(
          `SELECT id, licence_no FROM teams WHERE id = $1 AND is_active = true`,
          [payload.existingTeamId],
        );
        if (!team) {
          throw new ConflictException(
            'L’équipe sélectionnée est introuvable ou inactive',
          );
        }
        teamId = team.id;
        teamLicenceNo = team.licence_no;
      } else {
        await manager.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [
          `${nameNormalized}|${cityNormalized}`,
        ]);
        const duplicate = await manager.query(
          `SELECT id FROM teams
           WHERE name_normalized = $1 AND city_normalized = $2
           LIMIT 1`,
          [nameNormalized, cityNormalized],
        );
        if (duplicate.length && !scope.superAdmin) {
          const [claim] = await manager.query(
            `INSERT INTO team_claim_requests
               (registration_request_id, team_id, organization_id)
             VALUES ($1, $2, $3)
             ON CONFLICT (registration_request_id) DO UPDATE
               SET team_id = EXCLUDED.team_id,
                   organization_id = EXCLUDED.organization_id,
                   status = CASE
                     WHEN team_claim_requests.status = 'rejected' THEN 'pending'
                     ELSE team_claim_requests.status
                   END
             RETURNING id, status, team_id`,
            [requestId, duplicate[0].id, tournamentDetails.organization_id],
          );
          if (claim.status !== 'approved') {
            await manager.query(
              `UPDATE registration_requests
               SET status = 'needs_info', review_note = $2,
                   reviewed_by = $3, reviewed_at = now()
               WHERE id = $1`,
              [
                requestId,
                'Une demande de rattachement à l’équipe existante est en attente',
                reviewer.id,
              ],
            );
            await this.writeAudit(manager, {
              actorUserId: reviewer.id,
              organizationId: tournamentDetails.organization_id,
              action: 'registration.team_claim_requested',
              entityType: 'registration_request',
              entityId: requestId,
              metadata: { claimId: claim.id, teamId: claim.team_id },
            });
            return {
              id: requestId,
              status: 'needs_info',
              claimRequestId: claim.id,
              notifications: [] as { phone?: string; licenceNo: string }[],
              event: null,
            };
          }
          teamId = claim.team_id;
          claimId = claim.id;
          const [claimedTeam] = await manager.query(
            `SELECT licence_no FROM teams WHERE id = $1`,
            [teamId],
          );
          teamLicenceNo = claimedTeam.licence_no;
        } else if (duplicate.length) {
          throw new ConflictException(
            'Une équipe similaire existe déjà : choisissez-la explicitement',
          );
        } else {
          const team = await this.createRegistrationTeam(
            manager,
            payload,
            reviewer,
            tournamentDetails.organization_id,
          );
          teamId = team.id;
          teamLicenceNo = team.licenceNo;
        }
      }

      const strongDuplicates = await this.findStrongRegistrationDuplicates(
        manager,
        payload.players,
      );
      const missingDecisions = strongDuplicates
        .filter(
          ({ playerIndex }) => !choices.playerDecisions?.[String(playerIndex)],
        )
        .map(({ playerIndex, candidates }) => ({
          playerIndex,
          candidates: candidates.map((candidate) => ({
            licenceNo: candidate.licence_no,
            firstName: candidate.first_name,
            lastNameInitial: candidate.last_name?.[0] ?? '',
            photoUrl: candidate.photo_url,
          })),
        }));
      if (missingDecisions.length) {
        throw new UnprocessableEntityException({
          message:
            'Une décision explicite est requise pour chaque doublon fort',
          players: missingDecisions,
        });
      }
      const newPlayersCount = payload.players.filter((submitted, index) => {
        if (submitted.hasLicence) return false;
        return choices.playerDecisions?.[String(index)]?.action !== 'attach';
      }).length;
      await this.assertOrganizationQuota(
        manager,
        tournamentDetails.organization_id,
        0,
        newPlayersCount,
      );

      const resolvedPlayers: {
        player: PlayerRow;
        phone?: string;
        licenceCreated: boolean;
      }[] = [];
      const notifications: { phone?: string; licenceNo: string }[] = [];
      notifications.push({ licenceNo: teamLicenceNo });
      for (const [index, submitted] of payload.players.entries()) {
        let player: PlayerRow | undefined;
        const decision = choices.playerDecisions?.[String(index)];
        const strongDuplicate = strongDuplicates.find(
          (candidate) => candidate.playerIndex === index,
        );
        if (decision?.action === 'attach') {
          if (
            !decision.licenceNo ||
            !strongDuplicate?.candidates.some(
              (candidate) => candidate.licence_no === decision.licenceNo,
            )
          ) {
            throw new BadRequestException(
              `Ligne ${index + 1} : choisissez une licence parmi les doublons forts proposés`,
            );
          }
          player = await this.findPlayerByIdOrLicence(
            manager,
            decision.licenceNo,
          );
          if (!player || player.is_suspended || player.merged_into) {
            throw new BadRequestException(
              `Ligne ${index + 1} : joueur de rattachement invalide`,
            );
          }
        } else if (submitted.hasLicence) {
          player = await this.resolveMergedPlayer(
            manager,
            (
              await this.findPlayerByIdOrLicence(
                manager,
                submitted.licenceNo as string,
              )
            )?.id,
          );
          if (!player || player.is_suspended || player.merged_into) {
            throw new BadRequestException(
              `Ligne ${index + 1} : licence invalide`,
            );
          }
        } else {
          this.validateNewPlayer(submitted, index);
          const duplicates = await manager.query(
            `SELECT id FROM players
             WHERE merged_into IS NULL AND (
               (lower(unaccent(first_name)) = $1
                AND lower(unaccent(last_name)) = $2)
               OR ($3::text IS NOT NULL AND phone = $3)
               OR similarity(lower(unaccent(coalesce(first_name, '') || ' ' ||
                                             coalesce(last_name, ''))), $4) > 0.5
             )
             LIMIT 1`,
            [
              this.normalize(submitted.firstName ?? ''),
              this.normalize(submitted.lastName ?? ''),
              submitted.phone ?? null,
              `${this.normalize(submitted.firstName ?? '')} ${this.normalize(submitted.lastName ?? '')}`,
            ],
          );
          const licenceNo = await this.licenceService.next(manager, 'player');
          if (
            decision?.action === 'create' &&
            !decision.justification?.trim()
          ) {
            throw new BadRequestException(
              `Ligne ${index + 1} : une justification est requise pour créer ce joueur`,
            );
          }
          const [created] = await manager.query(
            `INSERT INTO players
              (name, first_name, last_name, birth_date, age, phone, photo_url,
               position, licence_no, needs_review,
               created_by_organization_id, created_by_user_id)
             VALUES ($1, $2, $3, $4::date, COALESCE($5, 18), $6, $7, $8, $9, $10, $11, $12)
             RETURNING id, licence_no, first_name, last_name, phone, photo_url,
                       user_id, is_suspended, merged_into, needs_review`,
            [
              `${submitted.firstName} ${submitted.lastName}`.trim(),
              submitted.firstName?.trim(),
              submitted.lastName?.trim(),
              submitted.birthDate,
              submitted.age ?? null,
              submitted.phone ?? null,
              submitted.photoUrl ?? null,
              submitted.position ?? null,
              licenceNo,
              duplicates.length > 0 || decision?.action === 'create',
              tournamentDetails.organization_id,
              reviewer.id,
            ],
          );
          player = created;
          await this.writeAudit(manager, {
            actorUserId: reviewer.id,
            organizationId: tournamentDetails.organization_id,
            action: 'player.created_from_registration',
            entityType: 'player',
            entityId: player.id,
            metadata: {
              licenceNo,
              needsReview:
                duplicates.length > 0 || decision?.action === 'create',
              justification: decision?.justification,
            },
          });
          resolvedPlayers.push({
            player,
            phone: submitted.phone,
            licenceCreated: true,
          });
          notifications.push({ phone: submitted.phone, licenceNo });
          continue;
        }
        resolvedPlayers.push({
          player,
          phone: submitted.phone ?? player.phone ?? undefined,
          licenceCreated: false,
        });
      }

      const effectiveIds = new Set<string>();
      for (const { player } of resolvedPlayers) {
        if (effectiveIds.has(player.id)) {
          throw new BadRequestException(
            'Un même joueur apparaît plusieurs fois',
          );
        }
        effectiveIds.add(player.id);
      }

      for (const [index, { player }] of resolvedPlayers.entries()) {
        await manager.query(
          `INSERT INTO team_players
            (id, team_id, player_id, joined_at, buts, passes, statut,
             "numeroMaillot", poste)
           VALUES (gen_random_uuid(), $1, $2, now(), 0, 0, 'ACTIF', $3, $4)
           ON CONFLICT (player_id, team_id) DO UPDATE
             SET joined_at = now(), left_at = NULL, statut = 'ACTIF',
                 "numeroMaillot" = COALESCE(EXCLUDED."numeroMaillot", team_players."numeroMaillot"),
                 poste = COALESCE(EXCLUDED.poste, team_players.poste)`,
          [
            teamId,
            player.id,
            payload.players[index]?.numeroMaillot ?? null,
            payload.players[index]?.position ?? null,
          ],
        );
      }
      const captainIndex = payload.captainIndex;
      if (captainIndex !== undefined) {
        await manager.query(
          `UPDATE teams SET captain_player_id = $1 WHERE id = $2`,
          [resolvedPlayers[captainIndex].player.id, teamId],
        );
      }

      const [tournamentTeam] = await manager.query(
        `INSERT INTO tournament_teams
           (tournament_id, team_id, status, decided_by, decided_at)
         VALUES ($1, $2, 'approved', $3, now())
         ON CONFLICT (tournament_id, team_id) DO NOTHING
         RETURNING id`,
        [request.tournament_id, teamId, reviewer.id],
      );
      if (!tournamentTeam) {
        throw new ConflictException('Cette équipe participe déjà à ce tournoi');
      }
      for (const [index, { player }] of resolvedPlayers.entries()) {
        const active = await manager.query(
          `SELECT tt.team_id, t.name
           FROM tournament_rosters tr
           JOIN tournament_teams tt ON tt.id = tr.tournament_team_id
           JOIN teams t ON t.id = tt.team_id
           WHERE tr.tournament_id = $1 AND tr.player_id = $2
             AND tr.left_at IS NULL`,
          [request.tournament_id, player.id],
        );
        if (active.length) {
          throw new ConflictException(
            `Le joueur participe déjà dans l’équipe ${active[0].name}`,
          );
        }
        await manager.query(
          `INSERT INTO tournament_rosters
            (tournament_team_id, tournament_id, player_id, jersey_number, kind)
           VALUES ($1, $2, $3, $4, 'regular')`,
          [
            tournamentTeam.id,
            request.tournament_id,
            player.id,
            payload.players[index]?.numeroMaillot ?? null,
          ],
        );
      }
      await this.linkAvailableStaff(manager, teamId, payload, resolvedPlayers);
      await manager.query(
        `UPDATE registration_requests
         SET status = 'approved', created_team_id = $2,
             reviewed_by = $3, reviewed_at = now()
         WHERE id = $1`,
        [requestId, teamId, reviewer.id],
      );
      await this.writeAudit(manager, {
        actorUserId: reviewer.id,
        organizationId: tournamentDetails.organization_id,
        action: 'registration.approved',
        entityType: 'registration_request',
        entityId: requestId,
        metadata: {
          teamId,
          tournamentTeamId: tournamentTeam.id,
          claimId,
          playerIds: resolvedPlayers.map(({ player }) => player.id),
        },
      });
      return {
        id: requestId,
        status: 'approved',
        teamId,
        notifications,
        event: {
          actorName: [reviewer.firstname, reviewer.lastname]
            .filter(Boolean)
            .join(' '),
          tournamentName: tournamentDetails.name,
          organizationId: tournamentDetails.organization_id,
        },
      };
    });
    if (result.status === 'approved' && result.event) {
      await this.notificationService.emitLicencesIssued({
        licences: result.notifications,
        ...result.event,
      });
    }
    const {
      notifications: _notifications,
      event: _event,
      ...response
    } = result;
    return response;
  }

  async updateRegistrationRequest(
    id: string,
    status: 'rejected' | 'needs_info',
    reviewNote: string,
    reviewer: AccountContext,
    scope: RegistrationScope = { superAdmin: true },
  ) {
    if (!reviewNote?.trim()) {
      throw new BadRequestException('Le motif de revue est obligatoire');
    }
    return this.dataSource.transaction(async (manager) => {
      const [request] = await manager.query(
        `SELECT id, tournament_id, status FROM registration_requests
         WHERE id = $1 FOR UPDATE`,
        [id],
      );
      if (!request) throw new NotFoundException('Demande introuvable');
      await this.assertRegistrationScope(
        scope.organizationId,
        scope.tournamentId,
        reviewer,
        scope.superAdmin,
        manager,
        request.tournament_id,
      );
      if (request.status !== 'pending' && request.status !== 'needs_info') {
        throw new ConflictException('Cette demande a déjà été traitée');
      }
      const [row] = await manager.query(
        `UPDATE registration_requests
         SET status = $2, review_note = $3, reviewed_by = $4, reviewed_at = now()
         WHERE id = $1
         RETURNING id, status, tournament_id`,
        [id, status, reviewNote.trim(), reviewer.id],
      );
      const [tournament] = await manager.query(
        `SELECT organization_id FROM tournois WHERE id = $1`,
        [request.tournament_id],
      );
      await this.writeAudit(manager, {
        actorUserId: reviewer.id,
        organizationId: tournament.organization_id,
        action: `registration.${status}`,
        entityType: 'registration_request',
        entityId: id,
        metadata: { reviewNote: reviewNote.trim() },
      });
      return { id: row.id, status: row.status };
    });
  }

  async getMyTeams(accountId: string) {
    return this.dataSource.query(
      `SELECT t.id, t.name, t.licence_no, t.city, t.logo_url, ts.role,
              COALESCE(json_agg(json_build_object(
                'id', p.id, 'licenceNo', p.licence_no,
                'firstName', p.first_name, 'lastName', p.last_name
              )) FILTER (WHERE p.id IS NOT NULL), '[]') AS players
       FROM team_staff ts
       JOIN teams t ON t.id = ts.team_id
       LEFT JOIN team_players tp ON tp.team_id = t.id AND tp.left_at IS NULL
       LEFT JOIN players p ON p.id = tp.player_id AND p.merged_into IS NULL
       WHERE ts.user_id = $1 AND t.is_active = true
       GROUP BY t.id, ts.role
       ORDER BY t.name`,
      [accountId],
    );
  }

  async createParticipation(
    tournamentId: string,
    data: CreateParticipationDto,
  ) {
    const tournament = await this.getTournament(tournamentId);
    if (!tournament.registrations_open) {
      throw new ConflictException('Les inscriptions à ce tournoi sont fermées');
    }
    this.validatePlayerIds(
      data.playerIds,
      tournament.min_players,
      tournament.max_players,
    );
    const numbers = Object.values(data.jerseyNumbers ?? {});
    if (
      numbers.some((number) => !Number.isInteger(number) || number < 0) ||
      new Set(numbers).size !== numbers.length
    ) {
      throw new BadRequestException(
        'Les numéros de maillot doivent être uniques et valides',
      );
    }

    return this.dataSource.transaction(async (manager) => {
      const [team] = await manager.query(
        `SELECT id, name FROM teams WHERE id = $1 AND is_active = true FOR UPDATE`,
        [data.teamId],
      );
      if (!team) throw new NotFoundException('Équipe introuvable ou inactive');
      const [existing] = await manager.query(
        `SELECT id FROM tournament_teams WHERE tournament_id = $1 AND team_id = $2`,
        [tournamentId, data.teamId],
      );
      if (existing)
        throw new ConflictException('Cette équipe participe déjà à ce tournoi');
      const memberships = await manager.query(
        `SELECT p.id, p.is_suspended
         FROM players p
         JOIN team_players tp ON tp.player_id = p.id
         WHERE tp.team_id = $1 AND tp.left_at IS NULL
           AND p.merged_into IS NULL AND p.id = ANY($2::uuid[])`,
        [data.teamId, data.playerIds],
      );
      if (memberships.length !== data.playerIds.length) {
        throw new BadRequestException(
          'Tous les joueurs doivent appartenir à l’effectif actif',
        );
      }
      if (
        memberships.some(
          (player: { is_suspended: boolean }) => player.is_suspended,
        )
      ) {
        throw new BadRequestException(
          'Un joueur suspendu ne peut pas être inscrit',
        );
      }
      const conflicts = await manager.query(
        `SELECT DISTINCT t.name
         FROM tournament_rosters tr
         JOIN tournament_teams tt ON tt.id = tr.tournament_team_id
         JOIN teams t ON t.id = tt.team_id
         WHERE tr.tournament_id = $1 AND tr.player_id = ANY($2::uuid[])
           AND tr.left_at IS NULL`,
        [tournamentId, data.playerIds],
      );
      if (conflicts.length) {
        throw new ConflictException(
          `Joueur déjà inscrit dans l’équipe ${conflicts[0].name}`,
        );
      }
      const [tournamentTeam] = await manager.query(
        `INSERT INTO tournament_teams (tournament_id, team_id, status)
         VALUES ($1, $2, 'pending') RETURNING id`,
        [tournamentId, data.teamId],
      );
      for (const playerId of data.playerIds) {
        const jersey = data.jerseyNumbers?.[playerId] ?? null;
        await manager.query(
          `INSERT INTO tournament_rosters
            (tournament_team_id, tournament_id, player_id, jersey_number, kind)
           VALUES ($1, $2, $3, $4, 'regular')`,
          [tournamentTeam.id, tournamentId, playerId, jersey],
        );
      }
      return { id: tournamentTeam.id, status: 'pending' };
    });
  }

  async decideParticipation(
    organizationId: string,
    tournamentId: string,
    participationId: string,
    data: DecideParticipationDto,
    account: AccountContext,
  ) {
    await this.assertTournamentOrganizer(organizationId, tournamentId, account);
    return this.dataSource.transaction(async (manager) => {
      const [row] = await manager.query(
        `UPDATE tournament_teams tt
         SET status = $3, decided_by = $4, decided_at = now()
         WHERE tt.id = $1 AND tt.tournament_id = $2 AND tt.status = 'pending'
         RETURNING tt.id, tt.status`,
        [participationId, tournamentId, data.status, account.id],
      );
      if (!row) {
        throw new NotFoundException('Participation en attente introuvable');
      }
      if (data.status === 'rejected') {
        await manager.query(
          `UPDATE tournament_rosters SET left_at = now()
           WHERE tournament_team_id = $1 AND left_at IS NULL`,
          [participationId],
        );
      }
      return { ...row, reason: data.reason };
    });
  }

  async addTeamPlayerInvitation(
    teamId: string,
    data: CreateTeamPlayerInvitationDto,
    accountId: string,
  ) {
    const [activeTeam] = await this.dataSource.query(
      `SELECT id FROM teams WHERE id = $1 AND is_active = true`,
      [teamId],
    );
    if (!activeTeam)
      throw new NotFoundException('Équipe introuvable ou inactive');
    if (data.newPlayer) {
      this.validateNewPlayer(data.newPlayer, 0);
      if (data.newPlayer.hasLicence) {
        throw new BadRequestException(
          'Un joueur avec licence doit être ajouté avec licenceNo',
        );
      }
      const [invitation] = await this.dataSource.query(
        `INSERT INTO team_player_invitations (team_id, payload, invited_by)
         VALUES ($1, $2::jsonb, $3)
         RETURNING id, status`,
        [teamId, JSON.stringify(data.newPlayer), accountId],
      );
      return invitation;
    }
    if (
      !data.licenceNo ||
      !this.licenceService.isValidLicence(data.licenceNo)
    ) {
      throw new BadRequestException(
        'Un numéro de licence valide est obligatoire',
      );
    }
    const player = await this.findPlayerByLicence(
      this.dataSource.manager,
      data.licenceNo,
    );
    if (!player || player.is_suspended || player.merged_into) {
      throw new NotFoundException('Joueur introuvable, suspendu ou fusionné');
    }
    const [invitation] = await this.dataSource.query(
      `INSERT INTO team_player_invitations (team_id, player_id, invited_by)
       VALUES ($1, $2, $3)
       ON CONFLICT (team_id, player_id) DO UPDATE
         SET status = 'pending', invited_by = EXCLUDED.invited_by,
             created_at = now()
       RETURNING id, status`,
      [teamId, player.id, accountId],
    );
    return invitation;
  }

  async approveTeamPlayerInvitation(id: string) {
    const result = await this.dataSource.transaction(async (manager) => {
      const [invitation] = await manager.query(
        `SELECT * FROM team_player_invitations WHERE id = $1 FOR UPDATE`,
        [id],
      );
      if (!invitation) throw new NotFoundException('Invitation introuvable');
      if (invitation.status !== 'pending') {
        throw new ConflictException('Cette invitation a déjà été traitée');
      }
      let playerId = invitation.player_id as string | null;
      let licenceNo: string | undefined;
      if (invitation.payload) {
        const submitted = invitation.payload as RegistrationPlayerDto;
        this.validateNewPlayer(submitted, 0);
        const [duplicate] = await manager.query(
          `SELECT id FROM players
           WHERE merged_into IS NULL AND (
             (lower(unaccent(first_name)) = $1
              AND lower(unaccent(last_name)) = $2)
             OR ($3::text IS NOT NULL AND phone = $3)
             OR similarity(lower(unaccent(coalesce(first_name, '') || ' ' ||
                                           coalesce(last_name, ''))), $4) > 0.5
           ) LIMIT 1`,
          [
            this.normalize(submitted.firstName ?? ''),
            this.normalize(submitted.lastName ?? ''),
            submitted.phone ?? null,
            `${this.normalize(submitted.firstName ?? '')} ${this.normalize(submitted.lastName ?? '')}`,
          ],
        );
        licenceNo = await this.licenceService.next(manager, 'player');
        const [created] = await manager.query(
          `INSERT INTO players
            (name, first_name, last_name, birth_date, phone, photo_url,
             position, licence_no, needs_review)
           VALUES ($1, $2, $3, $4::date, $5, $6, $7, $8, $9)
           RETURNING id`,
          [
            `${submitted.firstName} ${submitted.lastName}`.trim(),
            submitted.firstName?.trim(),
            submitted.lastName?.trim(),
            submitted.birthDate,
            submitted.phone ?? null,
            submitted.photoUrl ?? null,
            submitted.position ?? null,
            licenceNo,
            duplicate.length > 0,
          ],
        );
        playerId = created.id;
      }
      if (!playerId) throw new BadRequestException('Invitation sans joueur');
      await manager.query(
        `INSERT INTO team_players
          (id, team_id, player_id, joined_at, buts, passes, statut)
         VALUES (gen_random_uuid(), $1, $2, now(), 0, 0, 'ACTIF')
         ON CONFLICT (player_id, team_id) DO UPDATE
         SET joined_at = now(), left_at = NULL, statut = 'ACTIF'`,
        [invitation.team_id, playerId],
      );
      await manager.query(
        `UPDATE team_player_invitations SET status = 'approved' WHERE id = $1`,
        [id],
      );
      return { id, status: 'approved', playerId, licenceNo };
    });
    if (result.licenceNo) {
      await this.notificationService.sendLicences([
        { licenceNo: result.licenceNo },
      ]);
    }
    return result;
  }

  async lookupPlayer(licenceNo: string) {
    if (!this.licenceService.isValidLicence(licenceNo)) {
      throw new BadRequestException('Numéro de licence invalide');
    }
    const [player] = await this.dataSource.query(
      `SELECT first_name, last_name, photo_url, licence_no
       FROM players
       WHERE licence_no = $1 AND is_suspended = false AND merged_into IS NULL`,
      [licenceNo],
    );
    if (!player) throw new NotFoundException('Joueur introuvable');
    return {
      firstName: player.first_name,
      lastName: player.last_name ?? '',
      photoUrl: player.photo_url,
      licenceNo: player.licence_no,
    };
  }

  async lookupPublicLicence(licenceNo: string) {
    if (!this.licenceService.isValidLicence(licenceNo)) {
      throw new BadRequestException('Numéro de licence invalide');
    }
    if (licenceNo.startsWith('PP-')) {
      const [player] = await this.dataSource.query(
        `SELECT first_name, last_name, photo_url, is_suspended, merged_into
         FROM players WHERE licence_no = $1`,
        [licenceNo],
      );
      if (!player) throw new NotFoundException('Licence introuvable');
      return {
        type: 'joueur',
        name: `${player.first_name ?? ''} ${player.last_name?.[0] ?? ''}`.trim(),
        photo: player.photo_url,
        status:
          player.is_suspended || player.merged_into ? 'suspendue' : 'active',
      };
    }
    const [team] = await this.dataSource.query(
      `SELECT name, logo_url, is_active FROM teams WHERE licence_no = $1`,
      [licenceNo],
    );
    if (!team) throw new NotFoundException('Licence introuvable');
    return {
      type: 'équipe',
      name: team.name,
      photo: team.logo_url,
      status: team.is_active ? 'active' : 'suspendue',
    };
  }

  async getReviewQueue() {
    const [players, claims, duplicates] = await Promise.all([
      this.dataSource.query(
        `SELECT id, licence_no, first_name, last_name, photo_url,
                created_by_organization_id, created_by_user_id, "createdAt"
         FROM players WHERE needs_review = true AND merged_into IS NULL
         ORDER BY "createdAt" ASC`,
      ),
      this.dataSource.query(
        `SELECT tcr.id, tcr.registration_request_id, tcr.team_id,
                t.name AS team_name, t.city, t.licence_no,
                tcr.organization_id, tcr.status, tcr.created_at
         FROM team_claim_requests tcr
         JOIN teams t ON t.id = tcr.team_id
         WHERE tcr.status = 'pending'
         ORDER BY tcr.created_at ASC`,
      ),
      this.listPlayerDuplicates(),
    ]);
    return { players, teamClaims: claims, duplicates };
  }

  async setOrganizationLimits(
    organizationId: string,
    limits: OrganizationLimitsDto,
    actor: AccountContext,
  ) {
    const [organization] = await this.dataSource.query(
      `SELECT id FROM organization WHERE id = $1`,
      [organizationId],
    );
    if (!organization) throw new NotFoundException('Organisation introuvable');
    const [result] = await this.dataSource.query(
      `INSERT INTO organization_limits
         (organization_id, max_teams_created, max_players_created,
          is_verified, updated_by, updated_at)
       VALUES ($1, $2, $3, $4, $5, now())
       ON CONFLICT (organization_id) DO UPDATE SET
         max_teams_created = CASE WHEN $6 THEN $2
                                  ELSE organization_limits.max_teams_created END,
         max_players_created = CASE WHEN $7 THEN $3
                                    ELSE organization_limits.max_players_created END,
         is_verified = CASE WHEN $8 THEN $4
                            ELSE organization_limits.is_verified END,
         updated_by = $5, updated_at = now()
       RETURNING organization_id, max_teams_created, max_players_created,
                 is_verified, updated_by, updated_at`,
      [
        organizationId,
        limits.maxTeamsCreated ?? null,
        limits.maxPlayersCreated ?? null,
        limits.isVerified ?? false,
        actor.id,
        Object.prototype.hasOwnProperty.call(limits, 'maxTeamsCreated'),
        Object.prototype.hasOwnProperty.call(limits, 'maxPlayersCreated'),
        Object.prototype.hasOwnProperty.call(limits, 'isVerified'),
      ],
    );
    return result;
  }

  async getOrganizationLimits(organizationId: string) {
    const [organization] = await this.dataSource.query(
      `SELECT id FROM organization WHERE id = $1`,
      [organizationId],
    );
    if (!organization) throw new NotFoundException('Organisation introuvable');
    const [limits] = await this.dataSource.query(
      `SELECT organization_id, max_teams_created, max_players_created,
              is_verified, updated_by, updated_at
       FROM organization_limits WHERE organization_id = $1`,
      [organizationId],
    );
    return (
      limits ?? {
        organization_id: organizationId,
        max_teams_created: null,
        max_players_created: null,
        is_verified: false,
      }
    );
  }

  async decideTeamClaim(
    claimId: string,
    decision: DecideTeamClaimDto,
    actor: AccountContext,
    scope: { teamId?: string; superAdmin: boolean },
  ) {
    if (decision.status === 'rejected' && !decision.reviewNote?.trim()) {
      throw new BadRequestException('Le motif du refus est obligatoire');
    }
    return this.dataSource.transaction(async (manager) => {
      const [claim] = await manager.query(
        `SELECT * FROM team_claim_requests WHERE id = $1 FOR UPDATE`,
        [claimId],
      );
      if (!claim)
        throw new NotFoundException('Demande de rattachement introuvable');
      if (!scope.superAdmin) {
        if (claim.team_id !== scope.teamId) {
          throw new ForbiddenException(
            'Demande de rattachement hors de votre équipe',
          );
        }
        await this.assertTeamStaff(manager, claim.team_id, actor);
      }
      if (claim.status !== 'pending') {
        throw new ConflictException('Cette demande a déjà été traitée');
      }
      await manager.query(
        `UPDATE team_claim_requests
         SET status = $2, decided_by = $3, decided_at = now(), review_note = $4
         WHERE id = $1`,
        [
          claimId,
          decision.status,
          actor.id,
          decision.reviewNote?.trim() ?? null,
        ],
      );
      if (decision.status === 'approved') {
        await manager.query(
          `UPDATE registration_requests
           SET status = 'pending', review_note = NULL
           WHERE id = $1 AND status = 'needs_info'`,
          [claim.registration_request_id],
        );
      }
      await this.writeAudit(manager, {
        actorUserId: actor.id,
        organizationId: claim.organization_id,
        action: `team_claim.${decision.status}`,
        entityType: 'team_claim_request',
        entityId: claimId,
        metadata: { teamId: claim.team_id, reviewNote: decision.reviewNote },
      });
      return { id: claimId, status: decision.status };
    });
  }

  async setPlayerSuspension(
    playerId: string,
    suspended: boolean,
    actor: AccountContext,
  ) {
    return this.dataSource.transaction(async (manager) => {
      const [player] = await manager.query(
        `UPDATE players SET is_suspended = $2
         WHERE id = $1
         RETURNING id, is_suspended`,
        [playerId, suspended],
      );
      if (!player) throw new NotFoundException('Joueur introuvable');
      await this.writeAudit(manager, {
        actorUserId: actor.id,
        action: suspended ? 'player.suspended' : 'player.unsuspended',
        entityType: 'player',
        entityId: playerId,
      });
      return { id: playerId, isSuspended: player.is_suspended };
    });
  }

  async togglePlayerSuspension(playerId: string, actor: AccountContext) {
    const [player] = await this.dataSource.query(
      `SELECT is_suspended FROM players WHERE id = $1`,
      [playerId],
    );
    if (!player) throw new NotFoundException('Joueur introuvable');
    return this.setPlayerSuspension(playerId, !player.is_suspended, actor);
  }

  async setTeamSuspension(
    teamId: string,
    active: boolean,
    actor: AccountContext,
  ) {
    return this.dataSource.transaction(async (manager) => {
      const [team] = await manager.query(
        `UPDATE teams SET is_active = $2 WHERE id = $1
         RETURNING id, is_active`,
        [teamId, active],
      );
      if (!team) throw new NotFoundException('Équipe introuvable');
      await this.writeAudit(manager, {
        actorUserId: actor.id,
        action: active ? 'team.unsuspended' : 'team.suspended',
        entityType: 'team',
        entityId: teamId,
      });
      return { id: teamId, isActive: team.is_active };
    });
  }

  async toggleTeamSuspension(
    teamId: string,
    actor: AccountContext,
  ): Promise<boolean> {
    const [team] = await this.dataSource.query(
      `SELECT is_active FROM teams WHERE id = $1`,
      [teamId],
    );
    if (!team) throw new NotFoundException('Équipe introuvable');
    await this.setTeamSuspension(teamId, !team.is_active, actor);
    return true;
  }

  async cancelCreatedEntity(
    entityType: 'player' | 'team',
    entityId: string,
    reason: string | undefined,
    actor: AccountContext,
  ) {
    return this.dataSource.transaction(async (manager) => {
      if (entityType === 'player') {
        const [player] = await manager.query(
          `SELECT id, created_by_organization_id, created_by_user_id
           FROM players WHERE id = $1 FOR UPDATE`,
          [entityId],
        );
        if (!player) throw new NotFoundException('Joueur introuvable');
        if (!player.created_by_organization_id && !player.created_by_user_id) {
          throw new ConflictException(
            'Annulation réservée aux joueurs créés via le nouveau workflow',
          );
        }
        const evidence = await manager.query(
          `SELECT 1 FROM match_events WHERE "playerId" = $1
           UNION ALL
           SELECT 1 FROM team_players
             WHERE player_id = $1 AND (COALESCE(buts, 0) <> 0 OR COALESCE(passes, 0) <> 0)
           UNION ALL
           SELECT 1 FROM mvp_votes mv
             JOIN team_players tp ON tp.id = mv.team_player_id
             WHERE tp.player_id = $1
           LIMIT 1`,
          [entityId],
        );
        if (evidence.length) {
          throw new ConflictException(
            'Annulation impossible : le joueur possède un match ou des statistiques',
          );
        }
        await manager.query(`DELETE FROM team_players WHERE player_id = $1`, [
          entityId,
        ]);
        await manager.query(
          `DELETE FROM tournament_rosters WHERE player_id = $1`,
          [entityId],
        );
        await this.writeAudit(manager, {
          actorUserId: actor.id,
          organizationId: player.created_by_organization_id,
          action: 'player.creation_cancelled',
          entityType: 'player',
          entityId,
          metadata: { reason },
        });
        await manager.query(`DELETE FROM players WHERE id = $1`, [entityId]);
        return { entityType, entityId, status: 'cancelled' };
      }

      const [team] = await manager.query(
        `SELECT id, created_by_organization_id, created_by_user_id FROM teams
         WHERE id = $1 FOR UPDATE`,
        [entityId],
      );
      if (!team) throw new NotFoundException('Équipe introuvable');
      if (!team.created_by_organization_id && !team.created_by_user_id) {
        throw new ConflictException(
          'Annulation réservée aux équipes créées via le nouveau workflow',
        );
      }
      const evidence = await manager.query(
        `SELECT 1 FROM matchs WHERE home = $1 OR away = $1
         UNION ALL
         SELECT 1 FROM teams
           WHERE id = $1 AND (
             COALESCE(points, 0) <> 0 OR COALESCE("matchJoues", 0) <> 0
             OR COALESCE("butMarques", 0) <> 0
             OR COALESCE("butConcedes", 0) <> 0
           )
         UNION ALL
         SELECT 1 FROM team_players
           WHERE team_id = $1 AND
             (COALESCE(buts, 0) <> 0 OR COALESCE(passes, 0) <> 0)
         UNION ALL
         SELECT 1 FROM match_events e
           JOIN tournament_teams tt ON tt.id = e.tournament_team_id
           WHERE tt.team_id = $1
         LIMIT 1`,
        [entityId],
      );
      if (evidence.length) {
        throw new ConflictException(
          'Annulation impossible : l’équipe possède un match ou des statistiques',
        );
      }
      await this.writeAudit(manager, {
        actorUserId: actor.id,
        organizationId: team.created_by_organization_id,
        action: 'team.creation_cancelled',
        entityType: 'team',
        entityId,
        metadata: { reason },
      });
      await manager.query(`DELETE FROM team_players WHERE team_id = $1`, [
        entityId,
      ]);
      await manager.query(`DELETE FROM tournament_teams WHERE team_id = $1`, [
        entityId,
      ]);
      await manager.query(`DELETE FROM team_staff WHERE team_id = $1`, [
        entityId,
      ]);
      await manager.query(`DELETE FROM teams WHERE id = $1`, [entityId]);
      return { entityType, entityId, status: 'cancelled' };
    });
  }

  async listPlayerDuplicates() {
    return this.dataSource.query(`
      SELECT json_agg(json_build_object(
        'id', p.id, 'licenceNo', p.licence_no, 'firstName', p.first_name,
        'lastName', p.last_name, 'birthDate', p.birth_date, 'phone', p.phone
      )) AS players,
      'identity' AS reason
      FROM players p
      WHERE p.merged_into IS NULL
      GROUP BY lower(unaccent(p.first_name)), lower(unaccent(p.last_name)), p.birth_date
      HAVING count(*) > 1
      UNION ALL
      SELECT json_agg(json_build_object(
        'id', p.id, 'licenceNo', p.licence_no, 'firstName', p.first_name,
        'lastName', p.last_name, 'birthDate', p.birth_date, 'phone', p.phone
      )) AS players,
      'phone' AS reason
      FROM players p
      WHERE p.phone IS NOT NULL AND p.merged_into IS NULL
      GROUP BY p.phone
      HAVING count(*) > 1
    `);
  }

  async mergePlayers(keepId: string, mergeId: string, actor?: AccountContext) {
    if (keepId === mergeId)
      throw new BadRequestException('Les joueurs doivent être différents');
    return this.dataSource.transaction(async (manager) => {
      const [keeper] = await manager.query(
        `SELECT id FROM players WHERE id = $1 FOR UPDATE`,
        [keepId],
      );
      const [merged] = await manager.query(
        `SELECT id, merged_into FROM players WHERE id = $1 FOR UPDATE`,
        [mergeId],
      );
      if (!keeper || !merged || merged.merged_into) {
        throw new NotFoundException(
          'Joueur à fusionner introuvable ou déjà fusionné',
        );
      }
      const activeConflicts = await manager.query(
        `SELECT 1 FROM tournament_rosters a
         JOIN tournament_rosters b
           ON a.tournament_id = b.tournament_id
          AND a.left_at IS NULL AND b.left_at IS NULL
         WHERE a.player_id = $1 AND b.player_id = $2 LIMIT 1`,
        [keepId, mergeId],
      );
      if (activeConflicts.length) {
        throw new ConflictException(
          'Les deux joueurs sont actifs dans le même tournoi et ne peuvent pas être fusionnés',
        );
      }
      await manager.query(
        `INSERT INTO team_players
          (id, team_id, player_id, joined_at, left_at, "numeroMaillot",
          "poste", buts, passes, statut, "createdAt", "updatedAt", deleted_at)
         SELECT gen_random_uuid(), team_id, $1, joined_at, left_at, "numeroMaillot",
               "poste", buts, passes, statut, "createdAt", "updatedAt", deleted_at
         FROM team_players WHERE player_id = $2
         ON CONFLICT (player_id, team_id) DO UPDATE
          SET buts = COALESCE(team_players.buts, 0) + COALESCE(EXCLUDED.buts, 0),
              passes = COALESCE(team_players.passes, 0) + COALESCE(EXCLUDED.passes, 0),
               joined_at = LEAST(team_players.joined_at, EXCLUDED.joined_at),
               left_at = CASE
                 WHEN team_players.left_at IS NULL OR EXCLUDED.left_at IS NULL
                   THEN NULL
                 ELSE LEAST(team_players.left_at, EXCLUDED.left_at)
              END,
              deleted_at = CASE
                WHEN team_players.deleted_at IS NULL OR EXCLUDED.deleted_at IS NULL
                  THEN NULL
                ELSE LEAST(team_players.deleted_at, EXCLUDED.deleted_at)
              END`,
        [keepId, mergeId],
      );
      await manager.query(`DELETE FROM team_players WHERE player_id = $1`, [
        mergeId,
      ]);
      await manager.query(
        `UPDATE tournament_rosters SET player_id = $1 WHERE player_id = $2`,
        [keepId, mergeId],
      );
      await manager.query(
        `UPDATE match_events SET "playerId" = $1 WHERE "playerId" = $2`,
        [keepId, mergeId],
      );
      await manager.query(
        `UPDATE teams SET captain_player_id = $1 WHERE captain_player_id = $2`,
        [keepId, mergeId],
      );
      await manager.query(
        `UPDATE players SET merged_into = $1, is_suspended = true WHERE id = $2`,
        [keepId, mergeId],
      );
      await this.writeAudit(manager, {
        actorUserId: actor?.id,
        action: 'player.merged',
        entityType: 'player',
        entityId: mergeId,
        metadata: { keepId, mergeId },
      });
      return { keepId, mergedId: mergeId };
    });
  }

  async reviewPlayer(
    playerId: string,
    resolved: boolean,
    account: AccountContext,
  ) {
    const player = await this.dataSource.query(
      `SELECT id FROM players WHERE id = $1`,
      [playerId],
    );
    if (!player.length) throw new NotFoundException('Joueur introuvable');
    if (account.platformRole !== PlatformRole.SUPER_ADMIN) {
      const access = await this.dataSource.query(
        `SELECT 1
         FROM tournament_rosters tr
         JOIN tournament_teams tt ON tt.id = tr.tournament_team_id
         JOIN tournois t ON t.id = tt.tournament_id
         JOIN organization_member om ON om.organization_id = t.organization_id
         WHERE tr.player_id = $1 AND om.account_id = $2
           AND om."isActive" = true
           AND om.role IN ('OWNER', 'ADMIN', 'MANAGER')
         LIMIT 1`,
        [playerId, account.id],
      );
      if (!access.length)
        throw new ForbiddenException('Accès refusé à ce joueur');
    }
    await this.dataSource.query(
      `UPDATE players SET needs_review = $2 WHERE id = $1`,
      [playerId, !resolved],
    );
    return { id: playerId, needsReview: !resolved };
  }

  async createTransfer(
    tournamentId: string,
    data: CreateTransferDto,
    account: AccountContext,
  ) {
    const tournament = await this.getTournament(tournamentId);
    await this.assertTournamentOrganizer(
      undefined,
      tournamentId,
      account,
    );
    if (!tournament.allow_transfers) {
      throw new ConflictException(
        'Les transferts sont désactivés pour ce tournoi',
      );
    }
    const now = Date.now();
    if (
      (tournament.transfer_window_start &&
        now < new Date(tournament.transfer_window_start).getTime()) ||
      (tournament.transfer_window_end &&
        now > new Date(tournament.transfer_window_end).getTime())
    ) {
      throw new ConflictException('La période de transfert est fermée');
    }
    if (
      data.type === 'loan' &&
      (!data.loanUntil || new Date(data.loanUntil) <= new Date())
    ) {
      throw new BadRequestException('La date de fin du prêt doit être future');
    }
    return this.dataSource.transaction(async (manager) => {
      const [origin] = await manager.query(
        `SELECT tr.tournament_team_id, tr.kind, tt.team_id
         FROM tournament_rosters tr
         JOIN tournament_teams tt ON tt.id = tr.tournament_team_id
         JOIN players p ON p.id = tr.player_id
         WHERE tr.tournament_id = $1 AND tr.player_id = $2 AND tr.left_at IS NULL
           AND tt.status = 'approved' AND p.is_suspended = false
         FOR UPDATE`,
        [tournamentId, data.playerId],
      );
      if (!origin)
        throw new NotFoundException('Joueur actif introuvable dans ce tournoi');
      if (origin.kind === 'loan') {
        throw new ConflictException(
          'Un joueur prêté ne peut pas être transféré avant la fin du prêt',
        );
      }
      const [destination] = await manager.query(
        `SELECT tt.id, tt.team_id FROM tournament_teams tt
         JOIN teams t ON t.id = tt.team_id
         WHERE tt.id = $1 AND tt.tournament_id = $2
           AND tt.status = 'approved' AND t.is_active = true`,
        [data.toTournamentTeamId, tournamentId],
      );
      if (!destination)
        throw new NotFoundException(
          'Équipe d’arrivée introuvable ou non approuvée',
        );
      if (destination.id === origin.tournament_team_id) {
        throw new BadRequestException('Le joueur est déjà dans cette équipe');
      }
      const pendingTransfer = await manager.query(
        `SELECT id FROM player_transfers
         WHERE tournament_id = $1 AND player_id = $2 AND status = 'pending'
         LIMIT 1`,
        [tournamentId, data.playerId],
      );
      if (pendingTransfer.length) {
        throw new ConflictException(
          'Une demande de transfert est déjà en attente pour ce joueur',
        );
      }
      const [bounds] = await manager.query(
        `SELECT min_players, max_players FROM tournois WHERE id = $1`,
        [tournamentId],
      );
      const [originCount] = await manager.query(
        `SELECT count(*)::int AS count FROM tournament_rosters
         WHERE tournament_team_id = $1 AND left_at IS NULL`,
        [origin.tournament_team_id],
      );
      const [destinationCount] = await manager.query(
        `SELECT count(*)::int AS count FROM tournament_rosters
         WHERE tournament_team_id = $1 AND left_at IS NULL`,
        [destination.id],
      );
      const reservedReturns = await this.countLoanReturns(
        manager,
        tournamentId,
        destination.id,
      );
      if (originCount.count - 1 < bounds.min_players) {
        throw new ConflictException(
          'Le transfert ferait passer l’équipe de départ sous le minimum',
        );
      }
      if (destinationCount.count + reservedReturns + 1 > bounds.max_players) {
        throw new ConflictException(
          'L’équipe d’arrivée a atteint son effectif maximum',
        );
      }
      const [transfer] = await manager.query(
        `INSERT INTO player_transfers
          (tournament_id, player_id, from_tournament_team_id,
           to_tournament_team_id, type, loan_until, requested_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING id, status`,
        [
          tournamentId,
          data.playerId,
          origin.tournament_team_id,
          destination.id,
          data.type,
          data.loanUntil ?? null,
          account.id,
        ],
      );
      return transfer;
    });
  }

  async listTransferTeams(tournamentId: string) {
    await this.getTournament(tournamentId);
    return this.dataSource.query(
      `SELECT tt.id AS tournament_team_id,
              t.id AS team_id,
              t.name,
              t.logo_url,
              t.city
       FROM tournament_teams tt
       JOIN teams t ON t.id = tt.team_id
       WHERE tt.tournament_id = $1
         AND tt.status = 'approved'
         AND t.is_active = true
       ORDER BY t.name`,
      [tournamentId],
    );
  }

  async listTransfers(tournamentId: string) {
    await this.getTournament(tournamentId);
    return this.dataSource.query(
      `SELECT pt.id, pt.player_id, pt.type, pt.status, pt.loan_until,
              pt.created_at, p.first_name, p.last_name, p.photo_url,
              from_team.name AS from_team_name,
              to_team.name AS to_team_name
       FROM player_transfers pt
       JOIN players p ON p.id = pt.player_id
       JOIN tournament_teams from_tournament_team
         ON from_tournament_team.id = pt.from_tournament_team_id
       JOIN teams from_team ON from_team.id = from_tournament_team.team_id
       JOIN tournament_teams to_tournament_team
         ON to_tournament_team.id = pt.to_tournament_team_id
       JOIN teams to_team ON to_team.id = to_tournament_team.team_id
       WHERE pt.tournament_id = $1
       ORDER BY pt.created_at DESC`,
      [tournamentId],
    );
  }

  async decideTransfer(
    tournamentId: string,
    transferId: string,
    data: DecideTransferDto,
    account: AccountContext,
  ) {
    const [tournament] = await this.dataSource.query(
      `SELECT organization_id FROM tournois WHERE id = $1`,
      [tournamentId],
    );
    if (!tournament) throw new NotFoundException('Tournoi introuvable');
    await this.assertTournamentOrganizer(
      tournament.organization_id,
      tournamentId,
      account,
    );
    return this.dataSource.transaction(async (manager) => {
      const [transfer] = await manager.query(
        `SELECT * FROM player_transfers
         WHERE id = $1 AND tournament_id = $2 FOR UPDATE`,
        [transferId, tournamentId],
      );
      if (!transfer) throw new NotFoundException('Transfert introuvable');
      if (transfer.status !== 'pending')
        throw new ConflictException('Transfert déjà traité');
      if (data.status === 'rejected') {
        await manager.query(
          `UPDATE player_transfers SET status = 'rejected', approved_by = $2 WHERE id = $1`,
          [transferId, account.id],
        );
        return { id: transferId, status: 'rejected' };
      }
      await manager.query(
        `SELECT id FROM tournament_teams
         WHERE id = ANY($1::uuid[])
         ORDER BY id FOR UPDATE`,
        [[transfer.from_tournament_team_id, transfer.to_tournament_team_id]],
      );
      const activeOrigin = await manager.query(
        `SELECT id FROM tournament_rosters
         WHERE tournament_team_id = $1 AND tournament_id = $2
           AND player_id = $3 AND left_at IS NULL
         FOR UPDATE`,
        [transfer.from_tournament_team_id, tournamentId, transfer.player_id],
      );
      if (!activeOrigin.length) {
        throw new ConflictException(
          'Le joueur a déjà quitté l’équipe de départ',
        );
      }
      const [originCount] = await manager.query(
        `SELECT count(*)::int AS count FROM tournament_rosters
         WHERE tournament_team_id = $1 AND left_at IS NULL`,
        [transfer.from_tournament_team_id],
      );
      const [destinationCount] = await manager.query(
        `SELECT count(*)::int AS count FROM tournament_rosters
         WHERE tournament_team_id = $1 AND left_at IS NULL`,
        [transfer.to_tournament_team_id],
      );
      const reservedReturns = await this.countLoanReturns(
        manager,
        tournamentId,
        transfer.to_tournament_team_id,
      );
      const [bounds] = await manager.query(
        `SELECT min_players, max_players FROM tournois WHERE id = $1`,
        [tournamentId],
      );
      if (originCount.count - 1 < bounds.min_players) {
        throw new ConflictException(
          'L’équipe de départ n’atteint plus l’effectif minimum requis',
        );
      }
      if (destinationCount.count + reservedReturns + 1 > bounds.max_players) {
        throw new ConflictException(
          'L’équipe d’arrivée a atteint son effectif maximum',
        );
      }
      await manager.query(
        `UPDATE tournament_rosters SET left_at = now()
         WHERE tournament_team_id = $1 AND tournament_id = $2
           AND player_id = $3 AND left_at IS NULL`,
        [transfer.from_tournament_team_id, tournamentId, transfer.player_id],
      );
      await manager.query(
        `INSERT INTO tournament_rosters
          (tournament_team_id, tournament_id, player_id, kind, loan_until)
         VALUES ($1, $2, $3, $4, $5)`,
        [
          transfer.to_tournament_team_id,
          tournamentId,
          transfer.player_id,
          transfer.type,
          transfer.type === 'loan' ? transfer.loan_until : null,
        ],
      );
      await manager.query(
        `UPDATE player_transfers
         SET status = 'completed', approved_by = $2 WHERE id = $1`,
        [transferId, account.id],
      );
      return { id: transferId, status: 'completed' };
    });
  }

  @Cron('0 0 * * *')
  async returnExpiredLoans(): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      const loans = await manager.query(
        `SELECT id, tournament_id, player_id, from_tournament_team_id,
                to_tournament_team_id
         FROM player_transfers
         WHERE type = 'loan' AND status = 'completed'
           AND loan_until <= now()
         FOR UPDATE SKIP LOCKED`,
      );
      for (const loan of loans) {
        await manager.query(
          `UPDATE tournament_rosters SET left_at = now()
           WHERE tournament_team_id = $1 AND tournament_id = $2
             AND player_id = $3 AND left_at IS NULL`,
          [loan.to_tournament_team_id, loan.tournament_id, loan.player_id],
        );
        await manager.query(
          `INSERT INTO tournament_rosters
            (tournament_team_id, tournament_id, player_id, kind)
           VALUES ($1, $2, $3, 'regular')`,
          [loan.from_tournament_team_id, loan.tournament_id, loan.player_id],
        );
        await manager.query(
          `UPDATE player_transfers SET status = 'completed', loan_until = NULL
           WHERE id = $1`,
          [loan.id],
        );
      }
    });
  }

  private async assertTeamStaff(
    manager: EntityManager,
    teamId: string,
    account: AccountContext,
  ) {
    if (account.platformRole === PlatformRole.SUPER_ADMIN) return;
    const rows = await manager.query(
      `SELECT 1 FROM team_staff WHERE team_id = $1 AND user_id = $2`,
      [teamId, account.id],
    );
    if (!rows.length)
      throw new ForbiddenException('Accès réservé au staff de l’équipe');
  }

  private async countLoanReturns(
    manager: EntityManager,
    tournamentId: string,
    tournamentTeamId: string,
  ): Promise<number> {
    const [row] = await manager.query(
      `SELECT count(*)::int AS count FROM player_transfers
       WHERE tournament_id = $1 AND from_tournament_team_id = $2
         AND type = 'loan' AND status = 'completed' AND loan_until > now()`,
      [tournamentId, tournamentTeamId],
    );
    return row.count;
  }

  private async createRegistrationTeam(
    manager: EntityManager,
    payload: RegistrationPayload,
    reviewer: AccountContext,
    organizationId: string,
  ): Promise<{ id: string; licenceNo: string }> {
    await this.assertOrganizationQuota(manager, organizationId, 1, 0);
    const city = payload.city.trim();
    const cityNormalized = this.normalize(city);
    const nameNormalized = this.normalize(payload.teamName);
    const licenceNo = await this.licenceService.next(manager, 'team');
    const [team] = await manager.query(
      `INSERT INTO teams
        (name, licence_no, name_normalized, city, city_normalized, logo_url,
         is_active, created_by_organization_id, created_by_user_id)
       VALUES ($1, $2, $3, $4, $5, $6, true, $7, $8)
       RETURNING id`,
      [
        payload.teamName.trim(),
        licenceNo,
        nameNormalized,
        city,
        cityNormalized,
        payload.logoUrl ?? null,
        organizationId,
        reviewer.id,
      ],
    );
    await this.writeAudit(manager, {
      actorUserId: reviewer.id,
      organizationId,
      action: 'team.created_from_registration',
      entityType: 'team',
      entityId: team.id,
      metadata: { licenceNo },
    });
    return { id: team.id, licenceNo };
  }

  private async findStrongRegistrationDuplicates(
    manager: EntityManager,
    players: RegistrationPlayerDto[],
  ): Promise<
    {
      playerIndex: number;
      candidates: {
        id: string;
        licence_no: string;
        first_name: string;
        last_name: string;
        photo_url: string | null;
      }[];
    }[]
  > {
    const duplicates = [];
    for (const [playerIndex, player] of players.entries()) {
      if (player.hasLicence) continue;
      const [firstName, lastName] = [
        this.normalize(player.firstName ?? ''),
        this.normalize(player.lastName ?? ''),
      ];
      const candidates = await manager.query(
        `SELECT id, licence_no, first_name, last_name, photo_url
         FROM players
         WHERE merged_into IS NULL AND (
           (birth_date = $3::date
            AND lower(unaccent(first_name)) = $1
            AND lower(unaccent(last_name)) = $2)
           OR ($4::text IS NOT NULL AND phone = $4)
         )
         ORDER BY id
         LIMIT 10`,
        [firstName, lastName, player.birthDate, player.phone ?? null],
      );
      if (candidates.length) duplicates.push({ playerIndex, candidates });
    }
    return duplicates;
  }

  private async assertOrganizationQuota(
    manager: EntityManager,
    organizationId: string,
    additionalTeams: number,
    additionalPlayers: number,
  ): Promise<void> {
    const [limits] = await manager.query(
      `SELECT max_teams_created, max_players_created
       FROM organization_limits WHERE organization_id = $1`,
      [organizationId],
    );
    if (!limits) return;
    const [counts] = await manager.query(
      `SELECT
         (SELECT count(*)::int FROM teams
          WHERE created_by_organization_id = $1) AS teams,
         (SELECT count(*)::int FROM players
          WHERE created_by_organization_id = $1) AS players`,
      [organizationId],
    );
    if (
      limits.max_teams_created !== null &&
      counts.teams + additionalTeams > limits.max_teams_created
    ) {
      throw new ConflictException(
        `Quota d’équipes dépassé (${limits.max_teams_created}) pour cette organisation`,
      );
    }
    if (
      limits.max_players_created !== null &&
      counts.players + additionalPlayers > limits.max_players_created
    ) {
      throw new ConflictException(
        `Quota de joueurs dépassé (${limits.max_players_created}) pour cette organisation`,
      );
    }
  }

  private async writeAudit(
    manager: EntityManager,
    entry: {
      actorUserId?: string;
      organizationId?: string | null;
      action: string;
      entityType: string;
      entityId: string;
      metadata?: Record<string, unknown>;
    },
  ): Promise<void> {
    await manager.query(
      `INSERT INTO audit_log
         (actor_user_id, organization_id, action, entity_type, entity_id, metadata)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
      [
        entry.actorUserId ?? null,
        entry.organizationId ?? null,
        entry.action,
        entry.entityType,
        entry.entityId,
        JSON.stringify(entry.metadata ?? {}),
      ],
    );
  }

  private async assertRegistrationScope(
    organizationId: string | undefined,
    tournamentId: string | undefined,
    account: AccountContext,
    superAdmin: boolean,
    manager: EntityManager = this.dataSource.manager,
    requestTournamentId?: string,
  ): Promise<void> {
    if (superAdmin) {
      if (account.platformRole !== PlatformRole.SUPER_ADMIN) {
        throw new ForbiddenException('Accès réservé au super-admin');
      }
      if (
        requestTournamentId &&
        tournamentId &&
        requestTournamentId !== tournamentId
      ) {
        throw new NotFoundException('Demande introuvable dans ce tournoi');
      }
      if (organizationId && tournamentId) {
        const [ownedTournament] = await manager.query(
          `SELECT 1 FROM tournois
           WHERE id = $1 AND organization_id = $2`,
          [tournamentId, organizationId],
        );
        if (!ownedTournament) {
          throw new NotFoundException(
            'Tournoi introuvable dans cette organisation',
          );
        }
      }
      return;
    }
    if (!organizationId || !tournamentId) {
      throw new ForbiddenException('Organisation et tournoi requis');
    }
    const expectedTournamentId = requestTournamentId ?? tournamentId;
    const access = await manager.query(
      `SELECT 1
       FROM tournois t
       JOIN organization_member om ON om.organization_id = t.organization_id
       WHERE t.id = $1 AND t.organization_id = $2
         AND om.account_id = $3 AND om."isActive" = true
         AND om.role IN ('OWNER', 'ADMIN', 'MANAGER')
       LIMIT 1`,
      [expectedTournamentId, organizationId, account.id],
    );
    if (!access.length || expectedTournamentId !== tournamentId) {
      throw new ForbiddenException(
        'Accès réservé au staff du tournoi',
      );
    }
  }

  private async assertTournamentOrganizer(
    organizationId: string | undefined,
    tournamentId: string,
    account: AccountContext,
  ) {
    const [tournament] = await this.dataSource.query(
      `SELECT id, organization_id FROM tournois WHERE id = $1`,
      [tournamentId],
    );
    if (
      !tournament ||
      (organizationId && tournament.organization_id !== organizationId)
    ) {
      throw new NotFoundException(
        'Tournoi introuvable dans cette organisation',
      );
    }
    if (account.platformRole === PlatformRole.SUPER_ADMIN) return;
    const membership = await this.dataSource.query(
      `SELECT 1 FROM organization_member
       WHERE organization_id = $1 AND account_id = $2
         AND "isActive" = true AND role IN ('OWNER', 'ADMIN', 'MANAGER')`,
      [tournament.organization_id, account.id],
    );
    if (!membership.length) {
      throw new ForbiddenException(
        'Accès réservé aux organisateurs du tournoi',
      );
    }
  }

  private async getTournament(
    id: string,
    manager: EntityManager = this.dataSource.manager,
  ) {
    const [tournament] = await manager.query(
      `SELECT id, min_players, max_players, allow_transfers,
              transfer_window_start, transfer_window_end, registrations_open
       FROM tournois WHERE id = $1`,
      [id],
    );
    if (!tournament) throw new NotFoundException('Tournoi introuvable');
    return tournament as {
      id: string;
      min_players: number;
      max_players: number;
      allow_transfers: boolean;
      transfer_window_start: Date | null;
      transfer_window_end: Date | null;
      registrations_open: boolean;
    };
  }

  private validateRegistration(
    data: RegistrationRequestDto,
    minimum: number,
    maximum: number,
    existingTeamSelected = false,
  ) {
    if (!data || typeof data.teamName !== 'string' || !data.teamName.trim()) {
      throw new BadRequestException('Le nom de l’équipe est obligatoire');
    }
    if (
      !existingTeamSelected &&
      (typeof data.city !== 'string' || !data.city.trim())
    ) {
      throw new BadRequestException('La ville ou le quartier est obligatoire');
    }
    if (typeof data.contactPhone !== 'string' || !data.contactPhone.trim()) {
      throw new BadRequestException('Le téléphone de contact est obligatoire');
    }
    if (
      !Array.isArray(data.players) ||
      data.players.length < minimum ||
      data.players.length > maximum
    ) {
      throw new BadRequestException(
        `L’effectif doit comprendre entre ${minimum} et ${maximum} joueurs`,
      );
    }
  }

  private validateNewPlayer(player: RegistrationPlayerDto, index: number) {
    const parsedBirthDate = player.birthDate
      ? new Date(`${player.birthDate}T00:00:00.000Z`)
      : null;
    const validBirthDate =
      /^\d{4}-\d{2}-\d{2}$/.test(player.birthDate ?? '') &&
      parsedBirthDate !== null &&
      !Number.isNaN(parsedBirthDate.getTime()) &&
      parsedBirthDate.toISOString().slice(0, 10) === player.birthDate;
    const validAge =
      Number.isInteger(player.age) && (player.age as number) >= 0 && (player.age as number) <= 120;
    if (
      player.hasLicence ||
      !player.firstName?.trim() ||
      !player.lastName?.trim() ||
      (!validBirthDate && !validAge)
    ) {
      throw new BadRequestException(
        `Ligne ${index + 1} : prénom, nom et âge ou date de naissance sont obligatoires`,
      );
    }
  }

  private validatePlayerIds(ids: string[], minimum: number, maximum: number) {
    if (
      !Array.isArray(ids) ||
      ids.length < minimum ||
      ids.length > maximum ||
      new Set(ids).size !== ids.length
    ) {
      throw new BadRequestException(
        `La liste doit contenir entre ${minimum} et ${maximum} joueurs distincts`,
      );
    }
    if (
      ids.some(
        (id) =>
          !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
            id,
          ),
      )
    ) {
      throw new BadRequestException('Un identifiant joueur est invalide');
    }
  }

  private normalize(value: string): string {
    return value
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLocaleLowerCase()
      .trim()
      .replace(/\s+/g, ' ');
  }

  private personKey(
    player: Pick<RegistrationPlayerDto, 'firstName' | 'lastName' | 'birthDate'>,
  ): string {
    return [
      this.normalize(player.firstName ?? ''),
      this.normalize(player.lastName ?? ''),
      player.birthDate,
    ].join('|');
  }

  private async findPlayerByIdOrLicence(
    manager: EntityManager,
    identifier: string,
  ): Promise<PlayerRow | undefined> {
    const [player] = await manager.query(
      `SELECT id, licence_no, first_name, last_name, phone, photo_url,
              user_id, is_suspended, merged_into, needs_review
       FROM players WHERE id::text = $1 OR licence_no = $1 LIMIT 1`,
      [identifier],
    );
    return player;
  }

  private async resolveMergedPlayer(
    manager: EntityManager,
    playerId?: string,
  ): Promise<PlayerRow | undefined> {
    if (!playerId) return undefined;
    const visited = new Set<string>();
    let currentId: string | null = playerId;
    while (currentId) {
      if (visited.has(currentId)) {
        throw new ConflictException('Une boucle de fusion de joueurs existe');
      }
      visited.add(currentId);
      const [player] = await manager.query(
        `SELECT id, licence_no, first_name, last_name, phone, photo_url,
                user_id, is_suspended, merged_into, needs_review
         FROM players WHERE id = $1`,
        [currentId],
      );
      if (!player) return undefined;
      if (!player.merged_into) return player;
      currentId = player.merged_into;
    }
    return undefined;
  }

  private async findPlayerByLicence(
    manager: EntityManager,
    licenceNo: string,
  ): Promise<PlayerRow | undefined> {
    const [player] = await manager.query(
      `SELECT id, licence_no, first_name, last_name, phone, photo_url,
              user_id, is_suspended, merged_into, needs_review
       FROM players WHERE licence_no = $1 LIMIT 1`,
      [licenceNo],
    );
    return player;
  }

  private async linkAvailableStaff(
    manager: EntityManager,
    teamId: string,
    payload: RegistrationPayload,
    players: { player: PlayerRow }[],
  ) {
    if (payload.coach?.phone) {
      const [coach] = await manager.query(
        `SELECT id FROM accounts WHERE phone = $1`,
        [payload.coach.phone],
      );
      if (coach) {
        await manager.query(
          `INSERT INTO team_staff (team_id, user_id, role)
           VALUES ($1, $2, 'coach') ON CONFLICT (team_id, user_id) DO NOTHING`,
          [teamId, coach.id],
        );
      }
    }
    const captain =
      payload.captainIndex === undefined
        ? undefined
        : players[payload.captainIndex]?.player;
    if (captain?.user_id) {
      await manager.query(
        `INSERT INTO team_staff (team_id, user_id, role)
         VALUES ($1, $2, 'manager') ON CONFLICT (team_id, user_id) DO NOTHING`,
        [teamId, captain.user_id],
      );
    }
  }
}
