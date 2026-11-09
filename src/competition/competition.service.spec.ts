import { ConflictException, ForbiddenException, UnprocessableEntityException } from '@nestjs/common';
import { PlatformRole } from '../account/domain/account.enum';
import { CompetitionService } from './competition.service';
import { RegistrationReviewGuard } from './competition.guard';

const organizationId = 'organization-1';
const tournamentId = 'tournament-1';
const requestId = 'request-1';
const teamId = 'team-1';
const account = {
  id: 'reviewer-1',
  firstname: 'Awa',
  lastname: 'Diallo',
  platformRole: PlatformRole.SUPER_ADMIN,
};

function registration(payload: Record<string, unknown>) {
  return {
    id: requestId,
    tournament_id: tournamentId,
    status: 'pending',
    payload: {
      teamName: 'Les Aigles',
      city: 'Dakar',
      contactPhone: '+221770000000',
      players: [
        {
          hasLicence: false,
          firstName: 'Awa',
          lastName: 'Diallo',
          birthDate: '2000-01-01',
        },
      ],
      ...payload,
    },
  };
}

function createService(
  request: ReturnType<typeof registration>,
  queryMock: jest.Mock,
) {
  const manager = { query: queryMock };
  const dataSource = {
    manager,
    query: jest.fn(),
    transaction: jest.fn(
      (callback: (transactionManager: typeof manager) => unknown) =>
        callback(manager),
    ),
  };
  const licenceService = {
    next: jest.fn().mockResolvedValue('PP-1000009'),
    isValidLicence: jest.fn().mockReturnValue(true),
  };
  const notificationService = {
    sendLicences: jest.fn().mockResolvedValue(undefined),
    emitLicencesIssued: jest.fn().mockResolvedValue(undefined),
  };
  queryMock.mockImplementation(async (sql: string) => {
    if (sql.includes('SELECT * FROM registration_requests')) return [request];
    if (sql.includes('SELECT id, min_players, max_players')) {
      return [{
        id: tournamentId,
        min_players: 1,
        max_players: 20,
        registrations_open: true,
      }];
    }
    if (sql.includes('SELECT t.name, t.organization_id')) {
      return [{
        name: 'Coupe 2026',
        organization_id: organizationId,
        organization_name: 'Ligue',
      }];
    }
    if (sql.includes('SELECT id, licence_no FROM teams')) {
      return [{ id: teamId, licence_no: 'EQ-10009' }];
    }
    if (sql.includes('SELECT max_teams_created, max_players_created')) {
      return [];
    }
    if (sql.includes('SELECT id, is_suspended, merged_into')) return [];
    if (sql.includes('SELECT id, licence_no, first_name, last_name, photo_url')) {
      return [];
    }
    if (sql.includes('SELECT id FROM players')) return [];
    if (sql.includes('INSERT INTO players')) {
      return [{
        id: 'player-1',
        licence_no: 'PP-1000009',
        first_name: 'Awa',
        last_name: 'Diallo',
        phone: null,
        photo_url: null,
        user_id: null,
        is_suspended: false,
        merged_into: null,
        needs_review: false,
      }];
    }
    if (sql.includes('INSERT INTO tournament_teams')) {
      return [{ id: 'tournament-team-1' }];
    }
    if (sql.includes('SELECT tt.team_id, t.name')) return [];
    if (sql.includes('UPDATE registration_requests')) {
      return [{ id: requestId, status: 'approved' }];
    }
    return [];
  });
  return {
    service: new CompetitionService(
      dataSource as any,
      licenceService as any,
      notificationService as any,
    ),
    dataSource,
    licenceService,
    notificationService,
  };
}

describe('CompetitionService registration review', () => {
  it('approves in one step and emits issued licences only after the transaction', async () => {
    const managerQuery = jest.fn();
    const { service, notificationService } = createService(
      registration({}),
      managerQuery,
    );

    const result = await service.approveRegistrationRequest(
      requestId,
      account,
      { teamId },
      { superAdmin: true },
    );

    expect(result).toEqual({
      id: requestId,
      status: 'approved',
      teamId,
    });
    expect(managerQuery).toHaveBeenCalledWith(
      expect.stringContaining("VALUES ($1, $2, 'approved', $3, now())"),
      [tournamentId, teamId, account.id],
    );
    expect(managerQuery).not.toHaveBeenCalledWith(
      expect.stringContaining("'pending')"),
      expect.anything(),
    );
    expect(notificationService.emitLicencesIssued).toHaveBeenCalledWith(
      expect.objectContaining({
        actorName: 'Awa Diallo',
        tournamentName: 'Coupe 2026',
        organizationId,
        licences: expect.arrayContaining([
          { licenceNo: 'EQ-10009' },
          { licenceNo: 'PP-1000009', phone: undefined },
        ]),
      }),
    );
  });

  it('returns 422 when a strong duplicate has no explicit decision', async () => {
    const managerQuery = jest.fn();
    const { service } = createService(registration({}), managerQuery);
    managerQuery.mockImplementation(async (sql: string) => {
      if (sql.includes('SELECT * FROM registration_requests')) {
        return [registration({})];
      }
      if (sql.includes('SELECT id, min_players, max_players')) {
        return [{
          id: tournamentId,
          min_players: 1,
          max_players: 20,
          registrations_open: true,
        }];
      }
      if (sql.includes('SELECT t.name, t.organization_id')) {
        return [{
          name: 'Coupe 2026',
          organization_id: organizationId,
          organization_name: 'Ligue',
        }];
      }
      if (sql.includes('SELECT id, licence_no FROM teams')) {
        return [{ id: teamId, licence_no: 'EQ-10009' }];
      }
      if (sql.includes('SELECT id, licence_no, first_name, last_name, photo_url')) {
        return [{
          id: 'existing-player',
          licence_no: 'PP-1000017',
          first_name: 'Awa',
          last_name: 'Diallo',
          photo_url: null,
        }];
      }
      return [];
    });

    await expect(
      service.approveRegistrationRequest(
        requestId,
        account,
        { teamId },
        { superAdmin: true },
      ),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
    expect(managerQuery).not.toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO players'),
      expect.anything(),
    );
  });

  it('rejects a direct team attachment by an organization reviewer', async () => {
    const managerQuery = jest.fn(async (sql: string) => {
      if (sql.includes('SELECT * FROM registration_requests')) {
        return [registration({})];
      }
      if (sql.includes('FROM tournois t') && sql.includes('organization_member')) {
        return [{ '?column?': 1 }];
      }
      if (sql.includes('SELECT id, min_players, max_players')) {
        return [{
          id: tournamentId,
          min_players: 1,
          max_players: 20,
          registrations_open: true,
        }];
      }
      if (sql.includes('SELECT t.name, t.organization_id')) {
        return [{
          name: 'Coupe 2026',
          organization_id: organizationId,
          organization_name: 'Ligue',
        }];
      }
      return [];
    });
    const { service } = createService(registration({}), managerQuery);
    const organizer = { ...account, platformRole: PlatformRole.USER };

    await expect(
      service.approveRegistrationRequest(
        requestId,
        organizer,
        { teamId },
        { organizationId, tournamentId, superAdmin: false },
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('refuses approval when the organization player quota is exceeded', async () => {
    const managerQuery = jest.fn();
    const { service } = createService(registration({}), managerQuery);
    managerQuery.mockImplementation(async (sql: string) => {
      if (sql.includes('SELECT * FROM registration_requests')) {
        return [registration({})];
      }
      if (sql.includes('SELECT id, min_players, max_players')) {
        return [{
          id: tournamentId,
          min_players: 1,
          max_players: 20,
          registrations_open: true,
        }];
      }
      if (sql.includes('SELECT t.name, t.organization_id')) {
        return [{
          name: 'Coupe 2026',
          organization_id: organizationId,
          organization_name: 'Ligue',
        }];
      }
      if (sql.includes('SELECT id, licence_no FROM teams')) {
        return [{ id: teamId, licence_no: 'EQ-10009' }];
      }
      if (sql.includes('SELECT max_teams_created, max_players_created')) {
        return [{ max_teams_created: null, max_players_created: 0 }];
      }
      if (sql.includes('AS teams')) return [{ teams: 0, players: 0 }];
      return [];
    });

    await expect(
      service.approveRegistrationRequest(
        requestId,
        account,
        { teamId },
        { superAdmin: true },
      ),
    ).rejects.toBeInstanceOf(ConflictException);
  });
});

describe('CompetitionService player transfers', () => {
  function createTransferService(hasOrganizationMembership: boolean) {
    const managerQuery = jest.fn();
    const { service, dataSource } = createService(
      registration({}),
      managerQuery,
    );
    managerQuery.mockImplementation(async (sql: string) => {
      if (sql.includes('SELECT id, min_players, max_players, allow_transfers')) {
        return [{
          id: tournamentId,
          organization_id: organizationId,
          min_players: 1,
          max_players: 20,
          allow_transfers: true,
          transfer_window_start: null,
          transfer_window_end: null,
        }];
      }
      if (sql.includes('SELECT tr.tournament_team_id, tr.kind, tt.team_id')) {
        return [{
          tournament_team_id: 'from-tournament-team',
          kind: 'player',
          team_id: teamId,
        }];
      }
      if (sql.includes('SELECT tt.id, tt.team_id FROM tournament_teams')) {
        return [{ id: 'to-tournament-team', team_id: 'destination-team' }];
      }
      if (sql.includes('SELECT id FROM player_transfers')) return [];
      if (sql.includes('SELECT min_players, max_players')) {
        return [{ min_players: 1, max_players: 20 }];
      }
      if (sql.includes('SELECT count(*)::int AS count FROM tournament_rosters')) {
        return [{ count: 2 }];
      }
      if (sql.includes('SELECT count(*)::int AS count FROM player_transfers')) {
        return [{ count: 0 }];
      }
      if (sql.includes('INSERT INTO player_transfers')) {
        return [{ id: 'transfer-1', status: 'pending' }];
      }
      return [];
    });
    dataSource.query.mockImplementation(async (sql: string) => {
      if (sql.includes('SELECT id, organization_id FROM tournois')) {
        return [{ id: tournamentId, organization_id: organizationId }];
      }
      if (sql.includes('FROM organization_member')) {
        return hasOrganizationMembership ? [{ '?column?': 1 }] : [];
      }
      return [];
    });
    return { service, dataSource, managerQuery };
  }

  it('allows organization staff to request a player transfer', async () => {
    const { service, managerQuery } = createTransferService(true);
    const organizer = {
      ...account,
      id: 'organizer-1',
      platformRole: PlatformRole.USER,
    };

    await expect(
      service.createTransfer(
        tournamentId,
        {
          playerId: 'player-1',
          toTournamentTeamId: 'to-tournament-team',
          type: 'transfer',
        },
        organizer,
      ),
    ).resolves.toEqual({ id: 'transfer-1', status: 'pending' });
    expect(managerQuery).not.toHaveBeenCalledWith(
      expect.stringContaining('team_staff'),
      expect.anything(),
    );
  });

  it('rejects transfer requests from accounts outside the organization staff', async () => {
    const { service, dataSource } = createTransferService(false);
    const organizer = {
      ...account,
      id: 'other-organizer',
      platformRole: PlatformRole.USER,
    };

    await expect(
      service.createTransfer(
        tournamentId,
        {
          playerId: 'player-1',
          toTournamentTeamId: 'to-tournament-team',
          type: 'transfer',
        },
        organizer,
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(dataSource.transaction).not.toHaveBeenCalled();
  });
});

describe('RegistrationReviewGuard', () => {
  const context = (request: Record<string, any>) =>
    ({
      switchToHttp: () => ({ getRequest: () => request }),
    }) as any;

  it('allows an owner/admin of the tournament organization', async () => {
    const dataSource = {
      query: jest.fn().mockResolvedValue([{ '?column?': 1 }]),
    };
    const guard = new RegistrationReviewGuard(dataSource as any);
    await expect(
      guard.canActivate(
        context({
          account: { id: 'organizer-1', platformRole: PlatformRole.USER },
          params: { orgId: organizationId, id: tournamentId },
        }),
      ),
    ).resolves.toBe(true);
    expect(dataSource.query).toHaveBeenCalledWith(
      expect.stringContaining("om.role IN ('OWNER', 'ADMIN', 'MANAGER')"),
      [tournamentId, organizationId, 'organizer-1'],
    );
  });

  it('denies an organizer whose membership does not own the requested organization', async () => {
    const dataSource = { query: jest.fn().mockResolvedValue([]) };
    const guard = new RegistrationReviewGuard(dataSource as any);
    await expect(
      guard.canActivate(
        context({
          account: { id: 'other-organizer', platformRole: PlatformRole.USER },
          params: { orgId: organizationId, id: tournamentId },
        }),
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});
