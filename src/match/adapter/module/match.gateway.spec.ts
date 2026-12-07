import { DataSource } from 'typeorm';
import { MatchEntity } from '../../../match/framework/database/schema/match.entity';
import { TournoiEntity } from '../../../tournoi/framework/database/schema/tournoi.entity';
import { MatchGateway } from './match.gateway';
import { describe, beforeEach, it } from 'node:test';

describe('MatchGateway rooms', () => {
  const matchA = '11111111-1111-4111-8111-111111111111';
  const matchB = '22222222-2222-4222-8222-222222222222';
  const tournamentA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const tournamentB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  let matchRepository: { find: jest.Mock; findOne: jest.Mock };
  let tournamentRepository: { find: jest.Mock };
  let gateway: MatchGateway;
  let socket: { join: jest.Mock; leave: jest.Mock; emit: jest.Mock };

  beforeEach(() => {
    matchRepository = {
      find: jest.fn().mockResolvedValue([
        { id: matchA, tournoi: { id: tournamentA } },
        { id: matchB, tournoi: { id: tournamentB } },
      ]),
      findOne: jest.fn(),
    };
    tournamentRepository = {
      find: jest.fn().mockResolvedValue([
        { id: tournamentA },
        { id: tournamentB },
      ]),
    };
    const dataSource = {
      getRepository: (entity: unknown) =>
        entity === MatchEntity ? matchRepository : tournamentRepository,
    } as unknown as DataSource;
    gateway = new MatchGateway({} as any, dataSource);
    socket = {
      join: jest.fn().mockResolvedValue(undefined),
      leave: jest.fn().mockResolvedValue(undefined),
      emit: jest.fn(),
    };
  });

  it('joins multiple active matches from different tournaments independently', async () => {
    await gateway.subscribeMatch(socket as any, { matchIds: [matchA, matchB] });

    expect(socket.join).toHaveBeenCalledTimes(2);
    expect(socket.join).toHaveBeenCalledWith(MatchGateway.matchRoom(matchA));
    expect(socket.join).toHaveBeenCalledWith(MatchGateway.matchRoom(matchB));
    expect(socket.emit).toHaveBeenCalledWith('matchSubscribed', {
      matchIds: [matchA, matchB],
      tournoiIds: [tournamentA, tournamentB],
    });
  });

  it('joins several tournament rooms in the same socket', async () => {
    await gateway.subscribeTournament(socket as any, {
      tournoiIds: [tournamentA, tournamentB],
    });

    expect(socket.join).toHaveBeenCalledWith(
      MatchGateway.tournamentRoom(tournamentA),
    );
    expect(socket.join).toHaveBeenCalledWith(
      MatchGateway.tournamentRoom(tournamentB),
    );
    expect(socket.emit).toHaveBeenCalledWith('tournamentSubscribed', {
      tournoiIds: [tournamentA, tournamentB],
    });
  });

  it('emits only to the corresponding match and tournament rooms', async () => {
    const emitter = {
      to: jest.fn(),
      emit: jest.fn(),
    };
    emitter.to.mockReturnValue(emitter);
    const server = { to: jest.fn().mockReturnValue(emitter) };
    gateway.server = server as any;

    await gateway.emitMatchEvent(
      'scoreUpdated',
      matchA,
      { id: matchA },
      tournamentA,
    );

    expect(server.to).toHaveBeenCalledWith(MatchGateway.matchRoom(matchA));
    expect(emitter.to).toHaveBeenCalledWith(
      MatchGateway.tournamentRoom(tournamentA),
    );
    expect(emitter.emit).toHaveBeenCalledWith('scoreUpdated', { id: matchA });
  });
});
