import { ConflictException, GoneException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { CompetitionService } from './competition.service';
import { TournamentInviteService } from './tournament-invite.service';

const token = 'a'.repeat(43);
const activeInvite = {
  id: 'invite-1',
  tournament_id: 'tournament-1',
  organization_id: 'organization-1',
  token,
  is_active: true,
  expires_at: null,
  max_requests: null,
  created_by: 'account-1',
  created_at: new Date('2026-01-01T00:00:00.000Z'),
  request_count: 0,
  name: 'Coupe Petitpoto',
};

function createService() {
  const transactionManager = { query: jest.fn() };
  const dataSource = {
    manager: { query: jest.fn().mockResolvedValue([activeInvite]) },
    query: jest.fn(),
    transaction: jest.fn((callback: (manager: typeof transactionManager) => unknown) =>
      callback(transactionManager),
    ),
  };
  const competitionService = {
    createRegistrationRequest: jest.fn().mockResolvedValue({ id: 'request-1', status: 'pending' }),
  };
  const fileStorage = { upload: jest.fn() };
  return {
    service: new TournamentInviteService(
      dataSource as unknown as DataSource,
      competitionService as unknown as CompetitionService,
      fileStorage as never,
    ),
    dataSource,
    transactionManager,
    competitionService,
  };
}

describe('TournamentInviteService', () => {
  it('creates a fresh 32-byte token and returns its request count', async () => {
    const { service, dataSource } = createService();
    dataSource.query
      .mockResolvedValueOnce([{ id: 'tournament-1' }])
      .mockResolvedValueOnce([{
        id: 'invite-1',
        tournamentId: 'tournament-1',
        organizationId: 'organization-1',
        token: 'new-token',
      }])
      .mockResolvedValueOnce([{ total: 3 }]);

    const result = await service.generate('organization-1', 'tournament-1', 'account-1');

    const generatedToken = dataSource.query.mock.calls[1][1][2] as string;
    expect(Buffer.from(generatedToken, 'base64url')).toHaveLength(32);
    expect(result.requestCount).toBe(3);
    expect(dataSource.query.mock.calls[1][0]).toContain('ON CONFLICT (tournament_id) DO UPDATE');
  });

  it('rejects inactive invitation tokens clearly', async () => {
    const { service, dataSource } = createService();
    dataSource.manager.query.mockResolvedValue([{ ...activeInvite, is_active: false }]);

    await expect(service.getPublicInvite(token)).rejects.toBeInstanceOf(GoneException);
  });

  it('reuses the existing registration-request service for invite submissions', async () => {
    const { service, transactionManager, competitionService } = createService();
    transactionManager.query.mockResolvedValue([activeInvite]);
    const payload = {
      team: {
        name: 'Les Aigles',
        city: 'Dakar',
        contactPhone: '+221770000000',
      },
      players: [{
        firstName: 'Awa',
        lastName: 'Diallo',
        dateNaissance: '2000-01-01',
        poste: 'Gardien',
        numeroMaillot: 1,
      }],
    };

    await service.createRegistrationRequest(token, payload);

    expect(competitionService.createRegistrationRequest).toHaveBeenCalledWith(
      'tournament-1',
      expect.objectContaining({
        teamName: 'Les Aigles',
        city: 'Dakar',
        contactPhone: '+221770000000',
        players: [{
          hasLicence: false,
          firstName: 'Awa',
          lastName: 'Diallo',
          birthDate: '2000-01-01',
          position: 'Gardien',
          numeroMaillot: 1,
        }],
      }),
      expect.any(Object),
      'invite-1',
      undefined,
    );
  });

  it('refuses submissions after the configured request cap is reached', async () => {
    const { service, dataSource } = createService();
    dataSource.manager.query.mockResolvedValue([{
      ...activeInvite,
      max_requests: 1,
      request_count: 1,
    }]);

    await expect(service.getPublicInvite(token)).rejects.toBeInstanceOf(ConflictException);
  });
});
