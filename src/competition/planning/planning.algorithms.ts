export interface GeneratedFixture {
  roundNumber: number;
  homeTeamId: string;
  awayTeamId: string;
}

export function suggestGroupCount(teamCount: number): number {
  if (teamCount < 3) {
    throw new RangeError('Au moins 3 équipes sont nécessaires.');
  }

  let groupCount: number;
  if (teamCount <= 5) groupCount = 1;
  else if (teamCount <= 8) groupCount = 2;
  else if (teamCount <= 11) groupCount = 3;
  else if (teamCount <= 16) groupCount = 4;
  else if (teamCount <= 24) groupCount = 6;
  else if (teamCount <= 32) groupCount = 8;
  else groupCount = Math.ceil(teamCount / 4);

  while (Math.floor(teamCount / groupCount) < 3) {
    groupCount -= 1;
  }
  return groupCount;
}

export function distributeTeams(
  teamIds: string[],
  random: () => number = Math.random,
): string[][] {
  const groupCount = suggestGroupCount(teamIds.length);
  const shuffled = [...teamIds];

  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(random() * (index + 1));
    [shuffled[index], shuffled[swapIndex]] = [
      shuffled[swapIndex],
      shuffled[index],
    ];
  }

  const groups = Array.from({ length: groupCount }, () => [] as string[]);
  shuffled.forEach((teamId, index) => groups[index % groupCount].push(teamId));
  return groups;
}

export function generateRoundRobin(
  teamIds: string[],
  legs: 1 | 2 = 1,
): GeneratedFixture[] {
  if (teamIds.length < 2) {
    throw new RangeError('Une poule doit contenir au moins 2 équipes.');
  }

  const rotation: (string | null)[] = [...teamIds];
  if (rotation.length % 2 !== 0) rotation.push(null);

  const roundFixtures: GeneratedFixture[][] = [];
  const roundsPerLeg = rotation.length - 1;

  for (let roundIndex = 0; roundIndex < roundsPerLeg; roundIndex += 1) {
    const fixtures: GeneratedFixture[] = [];
    for (let pairIndex = 0; pairIndex < rotation.length / 2; pairIndex += 1) {
      const first = rotation[pairIndex];
      const second = rotation[rotation.length - 1 - pairIndex];
      if (first === null || second === null) continue;

      const homeTeamId = (roundIndex + pairIndex) % 2 === 0 ? first : second;
      const awayTeamId = homeTeamId === first ? second : first;
      fixtures.push({
        roundNumber: roundIndex + 1,
        homeTeamId,
        awayTeamId,
      });
    }
    roundFixtures.push(fixtures);

    const last = rotation.pop();
    rotation.splice(1, 0, last);
  }

  const firstLeg = roundFixtures.flat();
  if (legs === 1) return firstLeg;

  return [
    ...firstLeg,
    ...firstLeg.map((fixture) => ({
      roundNumber: fixture.roundNumber + roundsPerLeg,
      homeTeamId: fixture.awayTeamId,
      awayTeamId: fixture.homeTeamId,
    })),
  ];
}
