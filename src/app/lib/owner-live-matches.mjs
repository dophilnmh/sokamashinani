import { standaloneClock } from "./standalone-matches.mjs";

export function ownerMatchCategory(match, now = Date.now()) {
  const status = match.kind === "standalone" ? standaloneClock(match, now).status : match.status;
  if (status === "scheduled") return "upcoming";
  if (["live", "paused", "half_time", "extra_time", "penalty_shootout"].includes(status)) return "live";
  if (["completed", "full_time"].includes(status)) return "completed";
  return null;
}

export function ownerLiveMatches(options, now = Date.now()) {
  const tournaments = new Map((options.tournaments || []).map((tournament) => [String(tournament._id), tournament]));
  return [
    ...(options.matches || []).map((match) => {
      const tournament = tournaments.get(String(match.tournamentId));
      return {
        ...match, kind: "tournament", tournamentName: tournament?.name || "Tournament",
        publicMatch: Boolean(match.published && tournament?.paymentStatus === "successful" && tournament.approvalStatus === "approved" && ["approved", "active", "published", "completed"].includes(tournament.status)),
      };
    }),
    ...(options.standaloneMatches || []).map((match) => ({ ...match, kind: "standalone", tournamentName: "Standalone match", publicMatch: true })),
  ].map((match) => ({ ...match, category: ownerMatchCategory(match, now) }))
    .filter((match) => match.category)
    .sort((a, b) => (a.kickoffAt ? new Date(a.kickoffAt).getTime() : Infinity) - (b.kickoffAt ? new Date(b.kickoffAt).getTime() : Infinity));
}

export function matchBroadcast(match, broadcasts) {
  const matching = broadcasts.filter((broadcast) => {
    const id = match.kind === "standalone" ? broadcast.standaloneMatchId : broadcast.matchId;
    return String(id || "") === String(match._id) && !broadcast.removedAt && !broadcast.endedAt;
  });
  return matching.find((item) => item.source === "mux" && item.status === "live")
    || matching.find((item) => item.source !== "mux" && item.approvalStatus === "approved" && item.published && ["live", "upcoming"].includes(item.availability))
    || matching.find((item) => item.source === "mux" && ["scheduled", "preparing"].includes(item.status))
    || matching.find((item) => item.approvalStatus === "submitted")
    || matching.find((item) => item.approvalStatus === "approved")
    || null;
}
