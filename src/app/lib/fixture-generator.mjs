export function generateRoundRobinFixtures(teamIds) {
  if (!Array.isArray(teamIds) || teamIds.length < 2) {
    throw new Error("At least two teams are required to generate fixtures.");
  }
  const teams = [...teamIds];
  if (teams.length % 2) teams.push(null);
  const fixtures = [];
  for (let roundNumber = 1; roundNumber < teams.length; roundNumber += 1) {
    for (let index = 0; index < teams.length / 2; index += 1) {
      let homeTeamId = teams[index];
      let awayTeamId = teams[teams.length - 1 - index];
      if (!homeTeamId || !awayTeamId) continue;
      if ((roundNumber + index) % 2 === 0) {
        [homeTeamId, awayTeamId] = [awayTeamId, homeTeamId];
      }
      fixtures.push({ roundNumber, homeTeamId, awayTeamId });
    }
    teams.splice(1, 0, teams.pop());
  }
  return fixtures;
}

export function generateGroupFixtures(teamIds, groupCount) {
  if (
    !Array.isArray(teamIds) ||
    teamIds.length < 2 ||
    !Number.isInteger(groupCount) ||
    groupCount < 2 ||
    groupCount * 2 > teamIds.length
  ) {
    throw new Error("Each group must have at least two registered teams.");
  }
  const groups = Array.from({ length: groupCount }, (_, index) => ({
    code: String.fromCharCode(65 + index),
    teamIds: [],
  }));
  const placements = Array.from(
    { length: Math.ceil(teamIds.length / groupCount) * groupCount },
    (_, index) => {
      const row = Math.floor(index / groupCount);
      const column = index % groupCount;
      return row % 2 === 0 ? column : groupCount - 1 - column;
    }
  );
  teamIds.forEach((teamId, index) => groups[placements[index]].teamIds.push(teamId));
  const fixtures = groups.flatMap((group) =>
    (group.teamIds.length < 2 ? [] : generateRoundRobinFixtures(group.teamIds)).map((fixture) => ({
      ...fixture,
      stage: "group_stage",
      groupCode: group.code,
    }))
  );
  return { groups, fixtures };
}

export function generateKnockoutRound(teamIds, roundNumber = 1) {
  if (!Array.isArray(teamIds) || teamIds.length < 2) {
    throw new Error("At least two advancing teams are required.");
  }
  const bracketSize = 2 ** Math.ceil(Math.log2(teamIds.length));
  const byeCount = bracketSize - teamIds.length;
  const fixtures = [];
  for (let index = 0; index < byeCount; index += 1) {
    fixtures.push({
      roundNumber,
      homeTeamId: teamIds[index],
      awayTeamId: null,
      status: "bye",
      winnerTeamId: teamIds[index],
    });
  }
  const playingTeams = teamIds.slice(byeCount);
  for (let index = 0; index < playingTeams.length; index += 2) {
    fixtures.push({
      roundNumber,
      homeTeamId: playingTeams[index],
      awayTeamId: playingTeams[index + 1],
      status: "draft",
    });
  }
  return fixtures;
}
