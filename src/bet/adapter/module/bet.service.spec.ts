import { ConflictException } from '@nestjs/common';
import { IMatchRepository, Match } from '../../../match/domain';
import { IBetRepository } from '../../../bet/domain/data.abstract';
import { CategoryName } from '../../../bet/domain';
import { ITournoiRepository } from '../../../tournoi/domain';
import { BetService } from './bet.service';

describe('BetService', () => {
  const match = { id: 'match-1' } as Match;
  const betInput = {
    category: CategoryName.MATCH_RESULT,
    matchId: 'match-1',
    odds: { odds: { V1: 2, X: 3, V2: 4 } },
  };

  function createHarness(existingBet: object | null = null) {
    const bets = {
      findOne: jest.fn().mockResolvedValue(existingBet),
      create: jest.fn().mockResolvedValue({ id: 'bet-1' }),
    };
    const betsRepository = { bets } as unknown as IBetRepository;
    const matchRepository = {
      matchs: { findOneByID: jest.fn().mockResolvedValue(match) },
    } as unknown as IMatchRepository;
    const tournoiRepository = {
      tournois: { findOneByID: jest.fn() },
    } as unknown as ITournoiRepository;

    return {
      service: new BetService(
        betsRepository,
        matchRepository,
        tournoiRepository,
      ),
      bets,
    };
  }

  it('rejects a match-result market that already exists for the match', async () => {
    const { service, bets } = createHarness({ id: 'existing-bet' });

    await expect(service.add(betInput)).rejects.toBeInstanceOf(
      ConflictException,
    );

    expect(bets.findOne).toHaveBeenCalledWith({
      where: {
        category: CategoryName.MATCH_RESULT,
        match: { id: 'match-1' },
      },
    });
    expect(bets.create).not.toHaveBeenCalled();
  });

  it('translates a concurrent database duplicate into a conflict response', async () => {
    const { service, bets } = createHarness();
    bets.create.mockRejectedValue(
      Object.assign(new Error('duplicate key'), {
        driverError: {
          code: '23505',
          constraint: 'UQ_bets_match_result_match_active',
        },
      }),
    );

    await expect(service.add(betInput)).rejects.toBeInstanceOf(
      ConflictException,
    );
  });
});
