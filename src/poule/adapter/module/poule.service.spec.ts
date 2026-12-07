import { PouleService } from './poule.service';
import { Team } from '../../../team/domain';
import { Poule } from '../../domain';
import { PouleFactory } from '../poule.factory';

describe('PouleService', () => {
  it('returns a poule without circular team references', () => {
    const poule = Object.assign(new Poule(), {
      id: 'poule-1',
      name: 'Poule A',
      equipes: [],
    });
    const team = Object.assign(new Team(), {
      id: 'team-1',
      name: 'Équipe A',
      poule,
    });
    poule.equipes = [team];

    const result = PouleFactory.getPoule(poule);

    expect(result.equipes?.[0]).not.toHaveProperty('poule');
    expect(() => JSON.stringify(result)).not.toThrow();
  });

  it('persists team assignments when creating a poule', async () => {
    const team = { id: 'team-1', createdByOrganizationId: 'org-1' } as Team;
    const pouleRepository = {
      poules: {
        findOne: jest.fn().mockResolvedValue(null),
        create: jest.fn(async (poule) => ({ ...poule, id: 'poule-1' })),
        update: jest.fn(async (poule) => poule),
      },
    };
    const teamRepository = {
      teams: {
        find: jest.fn().mockResolvedValue([team]),
        updateMany: jest.fn().mockResolvedValue([team]),
      },
    };
    const service = new PouleService(
      pouleRepository as never,
      teamRepository as never,
    );

    const result = await service.add(
      { name: 'Poule A', equipes: ['team-1'] },
      'tournament-1',
      'org-1',
    );

    expect(team.poule).toEqual({ id: 'poule-1' });
    expect(pouleRepository.poules.create).toHaveBeenCalledWith(
      expect.objectContaining({
        tournoi: { id: 'tournament-1' },
      }),
    );
    expect(pouleRepository.poules.update).not.toHaveBeenCalled();
    expect(teamRepository.teams.updateMany).toHaveBeenCalledWith([team]);
    expect(result.equipes).toEqual([team]);
  });

  it('updates only owned team assignments while preserving foreign teams', async () => {
    const foreignPoule = { id: 'poule-1' } as Poule;
    const foreignTeam = {
      id: 'foreign-team',
      createdByOrganizationId: 'other-org',
      poule: foreignPoule,
    } as Team;
    const ownedTeam = {
      id: 'owned-team',
      createdByOrganizationId: 'org-1',
      poule: { id: 'poule-1' },
    } as Team;
    const newOwnedTeam = {
      id: 'new-owned-team',
      createdByOrganizationId: 'org-1',
    } as Team;
    const poule = {
      id: 'poule-1',
      name: 'Poule A',
      equipes: [ownedTeam, foreignTeam],
    } as Poule;
    const pouleRepository = {
      poules: {
        findOne: jest.fn().mockResolvedValue(poule),
        update: jest.fn(async (value) => value),
      },
    };
    const teamRepository = {
      teams: {
        find: jest.fn().mockResolvedValue([newOwnedTeam]),
        updateMany: jest.fn().mockResolvedValue([ownedTeam, newOwnedTeam]),
      },
    };
    const service = new PouleService(
      pouleRepository as never,
      teamRepository as never,
    );

    const result = await service.edit(
      { id: 'poule-1', equipes: ['new-owned-team'] },
      'tournament-1',
      'org-1',
    );

    expect(ownedTeam.poule).toBeNull();
    expect(newOwnedTeam.poule).toEqual({ id: 'poule-1' });
    expect(foreignTeam.poule).toBe(foreignPoule);
    expect(teamRepository.teams.updateMany).toHaveBeenCalledWith([
      ownedTeam,
      newOwnedTeam,
    ]);
    expect(result.equipes).toEqual([foreignTeam, newOwnedTeam]);
  });
});
