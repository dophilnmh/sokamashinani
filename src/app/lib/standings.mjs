const ELIGIBLE_STATUSES = new Set(["completed"]);

function pointsFor(result, rules) {
  if (result > 0) return rules.pointsForWin;
  if (result === 0) return rules.pointsForDraw;
  return rules.pointsForLoss;
}

function headToHeadPoints(teamId, opponentId, matches, rules) {
  return matches
    .filter(
      (match) =>
        match.stage !== "knockout" &&
        match.resultApproved &&
        ELIGIBLE_STATUSES.has(match.status) &&
        [match.homeTeamId, match.awayTeamId].some(
          (id) => String(id) === String(teamId)
        ) &&
        [match.homeTeamId, match.awayTeamId].some(
          (id) => String(id) === String(opponentId)
        )
    )
    .reduce((total, match) => {
      const home = String(match.homeTeamId) === String(teamId);
      const teamGoals = home ? match.homeScore : match.awayScore;
      const opponentGoals = home ? match.awayScore : match.homeScore;
      return total + pointsFor(Math.sign(teamGoals - opponentGoals), rules);
    }, 0);
}

export function calculateStandings(teams, matches, events = [], rules = {}) {
  const scoring = {
    pointsForWin: rules.pointsForWin ?? 3,
    pointsForDraw: rules.pointsForDraw ?? 1,
    pointsForLoss: rules.pointsForLoss ?? 0,
  };
  const rows = new Map(
    teams.map((team) => [
      String(team._id),
      {
        teamId: team._id,
        teamName: team.teamName,
        played: 0,
        wins: 0,
        draws: 0,
        losses: 0,
        goalsFor: 0,
        goalsAgainst: 0,
        goalDifference: 0,
        points: 0,
        yellowCards: 0,
        redCards: 0,
        fairPlay: 0,
      },
    ])
  );
  const completed = matches.filter(
    (match) =>
      match.resultApproved &&
      ELIGIBLE_STATUSES.has(match.status) &&
      match.stage !== "knockout" &&
      rows.has(String(match.homeTeamId)) &&
      rows.has(String(match.awayTeamId))
  );
  const completedIds = new Set(completed.map(({ _id }) => String(_id)));
  for (const match of completed) {
    const home = rows.get(String(match.homeTeamId));
    const away = rows.get(String(match.awayTeamId));
    const homeScore = Number(match.homeScore) || 0;
    const awayScore = Number(match.awayScore) || 0;
    home.played += 1;
    away.played += 1;
    home.goalsFor += homeScore;
    home.goalsAgainst += awayScore;
    away.goalsFor += awayScore;
    away.goalsAgainst += homeScore;
    if (homeScore > awayScore) {
      home.wins += 1;
      away.losses += 1;
      home.points += scoring.pointsForWin;
      away.points += scoring.pointsForLoss;
    } else if (homeScore < awayScore) {
      away.wins += 1;
      home.losses += 1;
      away.points += scoring.pointsForWin;
      home.points += scoring.pointsForLoss;
    } else {
      home.draws += 1;
      away.draws += 1;
      home.points += scoring.pointsForDraw;
      away.points += scoring.pointsForDraw;
    }
  }
  for (const event of events) {
    if (
      event.voidedAt ||
      !event.teamId ||
      !completedIds.has(String(event.matchId))
    ) continue;
    const row = rows.get(String(event.teamId));
    if (!row) continue;
    if (event.type === "yellow_card") {
      row.yellowCards += 1;
      row.fairPlay -= 1;
    }
    if (event.type === "red_card") {
      row.redCards += 1;
      row.fairPlay -= 3;
    }
  }
  for (const row of rows.values()) {
    row.goalDifference = row.goalsFor - row.goalsAgainst;
  }

  const eventStats = new Map();
  for (const event of events) {
    if (event.voidedAt || !event.playerId) continue;
    const playerId = String(event.playerId);
    const stats = eventStats.get(playerId) || {
      playerId: event.playerId,
      goals: 0,
      assists: 0,
      yellowCards: 0,
      redCards: 0,
      appearances: new Set(),
      cleanSheets: 0,
    };
    if (event.type === "goal" || event.type === "own_goal") {
      if (event.type === "goal") stats.goals += 1;
    } else if (event.type === "yellow_card") {
      stats.yellowCards += 1;
    } else if (event.type === "red_card") {
      stats.redCards += 1;
    }
    if (event.assistPlayerId) {
      const assistId = String(event.assistPlayerId);
      const assists = eventStats.get(assistId) || {
        playerId: event.assistPlayerId,
        goals: 0,
        assists: 0,
        yellowCards: 0,
        redCards: 0,
        appearances: new Set(),
        cleanSheets: 0,
      };
      assists.assists += 1;
      eventStats.set(assistId, assists);
    }
    if (event.matchId) stats.appearances.add(String(event.matchId));
    eventStats.set(playerId, stats);
  }

  for (const match of completed) {
    const eventRows = events.filter(
      (event) => String(event.matchId) === String(match._id) && !event.voidedAt
    );
    const appeared = new Set([
      ...(match.homeLineup?.starters || []).map((player) => String(player._id || player)),
      ...(match.awayLineup?.starters || []).map((player) => String(player._id || player)),
      ...eventRows
        .filter((event) => event.type === "substitution" && event.playerId)
        .map((event) => String(event.playerId._id || event.playerId)),
    ]);
    for (const playerId of appeared) {
      const current = eventStats.get(playerId) || {
        playerId,
        goals: 0,
        assists: 0,
        yellowCards: 0,
        redCards: 0,
        appearances: new Set(),
        cleanSheets: 0,
      };
      current.appearances.add(String(match._id));
      eventStats.set(playerId, current);
    }
    for (const [lineup, conceded] of [
      [match.homeLineup, Number(match.awayScore) || 0],
      [match.awayLineup, Number(match.homeScore) || 0],
    ]) {
      if (conceded !== 0) continue;
      const goalkeepers = (lineup?.starters || []).filter((player) =>
        /goal ?keeper/i.test(player.playingPosition || "")
      );
      for (const goalkeeper of goalkeepers) {
        const playerId = String(goalkeeper._id || goalkeeper);
        const current = eventStats.get(playerId);
        if (current) current.cleanSheets += 1;
        else {
          eventStats.set(playerId, {
            playerId,
            goals: 0,
            assists: 0,
            yellowCards: 0,
            redCards: 0,
            appearances: new Set([String(match._id)]),
            cleanSheets: 1,
          });
        }
      }
    }
  }

  const tieBreakers = Array.isArray(rules.tieBreakers)
    ? rules.tieBreakers
    : ["goal_difference", "goals_for", "head_to_head", "wins"];
  const ordered = [...rows.values()].sort((first, second) => {
    if (first.points !== second.points) return second.points - first.points;
    for (const criterion of tieBreakers) {
      let difference = 0;
      if (criterion === "goal_difference") difference = second.goalDifference - first.goalDifference;
      if (criterion === "goals_for") difference = second.goalsFor - first.goalsFor;
      if (criterion === "wins") difference = second.wins - first.wins;
      if (criterion === "head_to_head") {
        difference =
          headToHeadPoints(second.teamId, first.teamId, completed, scoring) -
          headToHeadPoints(first.teamId, second.teamId, completed, scoring);
      }
      if (criterion === "fair_play") difference = second.fairPlay - first.fairPlay;
      if (difference) return difference;
    }
    return first.teamName.localeCompare(second.teamName);
  });
  return {
    standings: ordered.map((row, index) => ({ ...row, position: index + 1 })),
    playerStats: [...eventStats.values()].map(({ appearances, ...stats }) => ({
      ...stats,
      appearances: appearances.size,
    })),
  };
}
