import Tournament from "@/app/models/Tournament";
import { getTournamentDateStatus } from "@/app/lib/tournament-schedule.mjs";

export const PUBLIC_TOURNAMENT_FILTER = {
  paymentStatus: "successful",
  approvalStatus: "approved",
  status: { $in: ["approved", "active", "published", "completed"] },
  startDate: { $exists: true },
  endDate: { $exists: true },
};

export function serializePublicTournament(tournament, now = new Date()) {
  return {
    id: String(tournament._id),
    name: tournament.name,
    description: tournament.description || "",
    bannerUrl: tournament.bannerUrl || "",
    logoUrl: tournament.logoUrl || "",
    location: tournament.location || "",
    county: tournament.county || "",
    startDate: tournament.startDate,
    endDate: tournament.endDate,
    dateStatus: getTournamentDateStatus(tournament, now),
    format: tournament.format || "",
  };
}

export async function findPublicTournament(tournamentId) {
  return Tournament.findOne({
    _id: tournamentId,
    ...PUBLIC_TOURNAMENT_FILTER,
  });
}
