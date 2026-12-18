import { ApiError } from "@/app/lib/api";
import { isValidObjectId } from "@/app/lib/authz";
import { formationRows, requiredText } from "@/app/lib/standalone-matches.mjs";
import { validateLocation } from "@/app/lib/standalone-location";
import { validateWard } from "@/app/lib/standalone-wards.mjs";
import counties from "@/lib/kenyan_counties.json";
import wardsByCounty from "@/lib/kenyan_wards.json";

export function parseTeamInput(body, existingPlayers = []) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new ApiError(400, "Provide team details.");
  }
  const formation = requiredText(body.formation, "Formation", 20);
  formationRows(formation);
  if (!Array.isArray(body.players) || body.players.length > 40) {
    throw new ApiError(400, "Provide up to 40 players.");
  }
  const existingIds = new Set(existingPlayers.map((player) => String(player._id)));
  const seen = new Set();
  const players = body.players.map((player) => {
    const id = player?._id;
    if (id && (!isValidObjectId(id) || !existingIds.has(String(id)) || seen.has(String(id)))) {
      throw new ApiError(400, "Invalid or duplicate player.");
    }
    if (id) seen.add(String(id));
    return {
      ...(id ? { _id: id } : {}),
      firstName: requiredText(player?.firstName, "Player first name", 80),
      lastName: requiredText(player?.lastName, "Player last name", 80),
    };
  });
  return {
    teamName: requiredText(body.teamName, "Team name", 120),
    ...validateLocation(body.county, body.subCounty),
    ...validateWard(wardsByCounty, counties.find((item) => item.name === body.county)?.code, body.constituency, body.ward),
    coach: requiredText(body.coach, "Coach", 120),
    assistant: requiredText(body.assistant, "Assistant coach", 120),
    formation,
    players,
  };
}
