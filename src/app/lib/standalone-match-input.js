import { ApiError } from "@/app/lib/api";
import { isValidObjectId } from "@/app/lib/authz";
import { parseMatchMinutes, requiredText } from "@/app/lib/standalone-matches.mjs";

export function parseMatchInput(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new ApiError(400, "Provide match details.");
  if (!isValidObjectId(body.homeTeamId) || !isValidObjectId(body.awayTeamId) ||
      String(body.homeTeamId).toLowerCase() === String(body.awayTeamId).toLowerCase()) {
    throw new ApiError(400, "Select two different teams.");
  }
  const kickoffAt = new Date(body.kickoffAt);
  if (typeof body.kickoffAt !== "string" || !body.kickoffAt || Number.isNaN(kickoffAt.getTime())) {
    throw new ApiError(400, "Enter a valid kickoff date and time.");
  }
  return {
    homeTeamId: body.homeTeamId,
    awayTeamId: body.awayTeamId,
    venue: requiredText(body.venue, "Venue", 160),
    kickoffAt,
    halfMinutes: parseMatchMinutes(body.halfMinutes, "Minutes per half", 1, 120),
    breakMinutes: parseMatchMinutes(body.breakMinutes, "Half-time break", 0, 120),
    firstHalfAdded: parseMatchMinutes(body.firstHalfAdded, "First-half stoppage time", 0, 30),
    secondHalfAdded: parseMatchMinutes(body.secondHalfAdded, "Second-half stoppage time", 0, 30),
  };
}
