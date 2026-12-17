import { ageAtDate, fingerprintPlayerIdentity } from "@/app/lib/competition-validation.mjs";
import { ApiError } from "@/app/lib/api";

export function validatePlayerForTournament(values, tournament) {
  const age = ageAtDate(values.dateOfBirth, tournament.startDate || new Date());
  if (
    age === null ||
    (Number.isInteger(tournament.minimumAge) && age < tournament.minimumAge) ||
    (Number.isInteger(tournament.maximumAge) && age > tournament.maximumAge)
  ) {
    throw new ApiError(400, "Player does not meet the tournament age requirements.", {
      fields: { dateOfBirth: "Player age is outside the configured tournament range." },
    });
  }
  const categories = tournament.genderCategories || [];
  if (
    categories.length &&
    !categories.includes("open") &&
    !categories.includes("mixed") &&
    ((categories.includes("men") && !categories.includes("women") && values.gender !== "male") ||
      (categories.includes("women") && !categories.includes("men") && values.gender !== "female"))
  ) {
    throw new ApiError(400, "Player does not meet the tournament gender category.", {
      fields: { gender: "Player gender does not match the tournament category." },
    });
  }
}

export function playerIdentityKey(values) {
  return fingerprintPlayerIdentity(values);
}

export function serializePlayer(player) {
  const source = player.toObject ? player.toObject() : player;
  return {
    _id: source._id,
    tournamentId: source.tournamentId,
    teamId: source.teamId,
    fullName: source.fullName,
    photoUrl: source.photoUrl,
    dateOfBirth: source.dateOfBirth,
    gender: source.gender,
    jerseyNumber: source.jerseyNumber,
    playingPosition: source.playingPosition,
    nationality: source.nationality,
    biography: source.biography,
    phone: source.phone,
    email: source.email,
    status: source.status,
    reviewNotes: source.reviewNotes,
    duplicateReviewStatus: source.duplicateReviewStatus,
    duplicateResolution: source.duplicateResolution,
    duplicateReviewNotes: source.duplicateReviewNotes,
    registrationNumber: source.registrationNumber,
    verifiedAt: source.verifiedAt,
    createdAt: source.createdAt,
  };
}
