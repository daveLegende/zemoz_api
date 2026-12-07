import { DataSource } from 'typeorm';
import { IFileStorage } from '../../../shared/domain/file-storage.interface';
import { TeamEntity } from '../../framework/database/schema/team.entity';
import { TeamService } from './team.service';

describe('TeamService', () => {
  it('creates a platform team attached to the tournament', async () => {
    let savedTeam: Partial<TeamEntity>;
    const manager = {
      findOne: jest.fn(async (_entity, options) =>
        options.where.name ? null : savedTeam,
      ),
      save: jest.fn(async (_entity, team) => {
        savedTeam = { ...team, id: 'team-1' };
        return savedTeam;
      }),
      query: jest.fn().mockResolvedValue([]),
    };
    const dataSource = {
      transaction: jest.fn((callback) => callback(manager)),
    } as unknown as DataSource;
    const cloudinary = { upload: jest.fn() } as unknown as IFileStorage;
    const licenceService = {
      next: jest.fn().mockResolvedValue('EQ-10001'),
    };
    const service = new TeamService(
      {} as never,
      {} as never,
      {} as never,
      cloudinary,
      dataSource,
      licenceService as never,
    );

    await service.add(
      {
        name: 'Équipe de test',
        coach: undefined,
        commune: undefined,
        joueurs: [],
      },
      undefined,
      'tournoi-1',
    );

    expect(manager.save).toHaveBeenCalledWith(
      TeamEntity,
      expect.objectContaining({
        createdByOrganizationId: null,
        tournoi: { id: 'tournoi-1' },
      }),
    );
    expect(manager.query).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO tournament_teams'),
      ['tournoi-1', 'team-1'],
    );
  });

  it('records the owning organization for a team created in its tournament', async () => {
    let savedTeam: Partial<TeamEntity>;
    const manager = {
      findOne: jest.fn(async (_entity, options) =>
        options.where.name ? null : savedTeam,
      ),
      save: jest.fn(async (_entity, team) => {
        savedTeam = { ...team, id: 'team-2' };
        return savedTeam;
      }),
      query: jest.fn().mockResolvedValue([]),
    };
    const dataSource = {
      transaction: jest.fn((callback) => callback(manager)),
    } as unknown as DataSource;
    const cloudinary = { upload: jest.fn() } as unknown as IFileStorage;
    const licenceService = {
      next: jest.fn().mockResolvedValue('EQ-10002'),
    };
    const service = new TeamService(
      {} as never,
      {} as never,
      {} as never,
      cloudinary,
      dataSource,
      licenceService as never,
    );

    await service.add(
      {
        name: 'Équipe organisationnelle',
        coach: undefined,
        commune: undefined,
        joueurs: [],
      },
      undefined,
      'tournament-1',
      'organization-1',
    );

    expect(manager.save).toHaveBeenCalledWith(
      TeamEntity,
      expect.objectContaining({
        createdByOrganizationId: 'organization-1',
        tournoi: { id: 'tournament-1' },
      }),
    );
    expect(manager.query).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO tournament_teams'),
      ['tournament-1', 'team-2'],
    );
  });
});
