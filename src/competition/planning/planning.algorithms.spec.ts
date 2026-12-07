import {
  distributeTeams,
  generateRoundRobin,
  suggestGroupCount,
} from './planning.algorithms';

describe('planning algorithms', () => {
  it.each([3, 4, 5, 6, 7, 8, 9, 10, 12, 16, 20, 24, 32])(
    'balances teams and fixtures for %i teams',
    (teamCount) => {
      const teams = Array.from({ length: teamCount }, (_, index) => `${index}`);
      const groups = distributeTeams(teams, () => 0.5);
      const sizes = groups.map((group) => group.length);

      expect(groups).toHaveLength(suggestGroupCount(teamCount));
      expect(new Set(groups.flat())).toEqual(new Set(teams));
      expect(Math.max(...sizes) - Math.min(...sizes)).toBeLessThanOrEqual(1);
      expect(Math.min(...sizes)).toBeGreaterThanOrEqual(3);

      const fixtures = groups.flatMap((group) => generateRoundRobin(group));
      expect(fixtures).toHaveLength(
        groups.reduce(
          (count, group) => count + (group.length * (group.length - 1)) / 2,
          0,
        ),
      );
      expect(
        new Set(
          fixtures.map((fixture) =>
            [fixture.homeTeamId, fixture.awayTeamId].sort().join(':'),
          ),
        ).size,
      ).toBe(fixtures.length);
      for (const roundNumber of new Set(
        fixtures.map(({ roundNumber }) => roundNumber),
      )) {
        const teamsInRound = fixtures
          .filter((fixture) => fixture.roundNumber === roundNumber)
          .flatMap(({ homeTeamId, awayTeamId }) => [homeTeamId, awayTeamId]);
        expect(new Set(teamsInRound).size).toBe(teamsInRound.length);
      }
    },
  );

  it('creates exactly two meetings per pair for a return leg', () => {
    const fixtures = generateRoundRobin(['a', 'b', 'c', 'd', 'e'], 2);
    const meetings = new Map<string, number>();

    for (const fixture of fixtures) {
      const pair = [fixture.homeTeamId, fixture.awayTeamId].sort().join(':');
      meetings.set(pair, (meetings.get(pair) ?? 0) + 1);
    }

    expect(fixtures).toHaveLength(20);
    expect([...meetings.values()]).toEqual([2, 2, 2, 2, 2, 2, 2, 2, 2, 2]);
  });
});
