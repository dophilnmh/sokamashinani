import { createHash } from "node:crypto";
import { validateMatchRules } from "./match-rules.mjs";

const GENDER_CATEGORIES = ["men", "women", "mixed", "open"];
const COMPETITION_FORMATS = [
  "knockout",
  "round_robin",
  "league",
  "group_stage",
  "group_knockout",
  "custom",
];
const PLAYER_GENDERS = ["male", "female", "other", "prefer_not_to_say"];
const TOURNAMENT_TEXT_FIELDS = {
  name: 120,
  description: 5000,
  sport: 60,
  location: 200,
  county: 80,
  rules: 10000,
};

const nonEmptyString = (value, maximum) =>
  typeof value === "string" && value.trim().length > 0 && value.trim().length <= maximum;

const optionalString = (value, maximum) =>
  value === undefined || (typeof value === "string" && value.trim().length <= maximum);

function parseDate(value) {
  if (value instanceof Date && Number.isFinite(value.getTime())) return value;
  if (typeof value !== "string" || !value.trim()) return null;
  const dateOnly = value.trim().match(/^(\d{4}-\d{2}-\d{2})$/);
  if (dateOnly) {
    const parsedDateOnly = new Date(`${dateOnly[1]}T00:00:00.000Z`);
    return parsedDateOnly.toISOString().slice(0, 10) === dateOnly[1]
      ? parsedDateOnly
      : null;
  }
  const parsed = new Date(value);
  return Number.isFinite(parsed.getTime()) ? parsed : null;
}

export function validateTournamentDetails(input, {
  partial = false,
  packageTeamLimit,
  packagePlayerLimit,
} = {}) {
  const errors = {};
  const values = {};
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { values, errors: { form: "Tournament details must be an object." } };
  }

  for (const [field, maximum] of Object.entries(TOURNAMENT_TEXT_FIELDS)) {
    if (input[field] === undefined && partial) continue;
    if (field === "description" || field === "rules") {
      if (!optionalString(input[field], maximum)) {
        errors[field] = `Must be ${maximum} characters or fewer.`;
      } else {
        values[field] = (input[field] || "").trim();
      }
    } else if (!nonEmptyString(input[field], maximum)) {
      errors[field] = `Provide a valid ${field}.`;
    } else {
      values[field] = input[field].trim();
    }
  }

  if (input.genderCategories !== undefined || !partial) {
    const categories = input.genderCategories;
    if (
      !Array.isArray(categories) ||
      categories.length === 0 ||
      categories.length > GENDER_CATEGORIES.length ||
      categories.some((category) => !GENDER_CATEGORIES.includes(category)) ||
      new Set(categories).size !== categories.length
    ) {
      errors.genderCategories = "Choose one or more valid gender categories.";
    } else {
      values.genderCategories = [...categories];
    }
  }

  if (input.ageCategories !== undefined || !partial) {
    const categories = input.ageCategories;
    if (
      !Array.isArray(categories) ||
      categories.length === 0 ||
      categories.length > 10 ||
      categories.some((category) => !nonEmptyString(category, 40))
    ) {
      errors.ageCategories = "Provide between 1 and 10 age categories.";
    } else {
      values.ageCategories = [...new Set(categories.map((category) => category.trim()))];
    }
  }

  for (const field of ["minimumAge", "maximumAge"]) {
    if (input[field] === undefined) {
      if (!partial) values[field] = undefined;
      continue;
    }
    if (!Number.isInteger(input[field]) || input[field] < 5 || input[field] > 100) {
      errors[field] = "Age must be a whole number from 5 to 100.";
    } else {
      values[field] = input[field];
    }
  }
  const minimumAge = values.minimumAge ?? input.minimumAge;
  const maximumAge = values.maximumAge ?? input.maximumAge;
  if (minimumAge !== undefined && maximumAge !== undefined && minimumAge > maximumAge) {
    errors.maximumAge = "Maximum age must be at least the minimum age.";
  }

  if (input.venues !== undefined || !partial) {
    if (
      !Array.isArray(input.venues) ||
      input.venues.length === 0 ||
      input.venues.length > 50 ||
      input.venues.some((venue) => !nonEmptyString(venue, 160))
    ) {
      errors.venues = "Provide between 1 and 50 valid venues.";
    } else {
      values.venues = [...new Set(input.venues.map((venue) => venue.trim()))];
    }
  }

  const dateFields = [
    "registrationOpensAt",
    "registrationClosesAt",
    "startDate",
    "endDate",
  ];
  for (const field of dateFields) {
    if (input[field] === undefined && partial) continue;
    let value = parseDate(input[field]);
    if (
      field === "registrationClosesAt" &&
      typeof input[field] === "string" &&
      /^\d{4}-\d{2}-\d{2}$/.test(input[field])
    ) {
      value = parseDate(`${input[field]}T23:59:59.999Z`);
    }
    if (!value) {
      errors[field] = "Provide a valid date.";
    } else {
      values[field] = value;
    }
  }
  const dates = Object.fromEntries(
    dateFields.map((field) => [field, values[field] || parseDate(input[field])])
  );
  if (
    Object.values(dates).every(Boolean) &&
    !(
      dates.registrationOpensAt < dates.registrationClosesAt &&
      dates.registrationClosesAt <= dates.startDate &&
      dates.startDate < dates.endDate
    )
  ) {
    errors.registrationOpensAt =
      "Dates must follow: registration opens, registration closes, tournament starts, tournament ends.";
  }

  if (input.teamLimit !== undefined || !partial) {
    if (
      !Number.isInteger(input.teamLimit) ||
      input.teamLimit < 2 ||
      (Number.isInteger(packageTeamLimit) && input.teamLimit > packageTeamLimit)
    ) {
      errors.teamLimit = Number.isInteger(packageTeamLimit)
        ? `Team limit must be 2–${packageTeamLimit} for the selected package.`
        : "Team limit must be a whole number of at least 2.";
    } else {
      values.teamLimit = input.teamLimit;
    }
  }

  if (input.maxPlayersPerTeam !== undefined || !partial) {
    const maxAllowed = Number.isInteger(packagePlayerLimit)
      ? packagePlayerLimit
      : Number.MAX_SAFE_INTEGER;
    if (
      !Number.isInteger(input.maxPlayersPerTeam) ||
      input.maxPlayersPerTeam < 1 ||
      input.maxPlayersPerTeam > maxAllowed
    ) {
      errors.maxPlayersPerTeam = `Per-team player limit must be between 1 and ${maxAllowed}.`;
    } else {
      values.maxPlayersPerTeam = input.maxPlayersPerTeam;
    }
  }

  if (input.competitionFormat !== undefined || !partial) {
    if (!COMPETITION_FORMATS.includes(input.competitionFormat)) {
      errors.competitionFormat = "Choose a valid competition format.";
    } else {
      values.competitionFormat = input.competitionFormat;
    }
  }

  if (input.matchRules !== undefined) {
    if (!input.matchRules || typeof input.matchRules !== "object" || Array.isArray(input.matchRules)) {
      errors.matchRules = "Match rules must be an object.";
    } else {
      const { values: ruleValues, errors: ruleErrors } = validateMatchRules(input.matchRules);
      if (Object.keys(ruleErrors).length) errors.matchRules = ruleErrors;
      else values.matchRules = ruleValues;
    }
  }
  if (
    values.matchRules &&
    Number.isInteger(values.teamLimit) &&
    ["group_stage", "group_knockout"].includes(values.competitionFormat) &&
    values.matchRules.groupCount * 2 > values.teamLimit
  ) {
    errors.matchRules = {
      ...(typeof errors.matchRules === "object" ? errors.matchRules : {}),
      groupCount: "The tournament team limit must allow at least two teams per group.",
    };
  }

  for (const field of ["allowDuplicateTeams", "requirePlayerIdentification"]) {
    if (input[field] === undefined && partial) continue;
    if (typeof input[field] !== "boolean") {
      errors[field] = "This setting must be true or false.";
    } else {
      values[field] = input[field];
    }
  }

  for (const field of ["logoUrl", "bannerUrl"]) {
    if (input[field] === undefined && partial) continue;
    if (input[field] && !isCloudinaryImageUrl(input[field])) {
      errors[field] = "Images must be uploaded to the configured image storage.";
    } else {
      values[field] = input[field] || "";
    }
  }

  return { values, errors };
}

export function validateTeamDetails(input) {
  const errors = {};
  const values = {};
  const fields = {
    teamName: 120,
    location: 200,
    county: 80,
    managerName: 120,
    managerEmail: 254,
    managerPhone: 30,
    registrationInfo: 2000,
    description: 3000,
  };
  for (const [field, maximum] of Object.entries(fields)) {
    const value =
      input?.[field] ??
      (["registrationInfo", "description"].includes(field) ? "" : undefined);
    if (["registrationInfo", "description"].includes(field) && optionalString(value, maximum)) {
      values[field] = value.trim();
    } else if (!nonEmptyString(value, maximum)) {
      errors[field] = `Provide a valid ${field}.`;
    } else {
      values[field] = value.trim();
    }
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.managerEmail || "")) {
    errors.managerEmail = "Provide a valid manager email address.";
  }
  return { values, errors };
}

export function validatePlayerDetails(input, { requireIdentification = false } = {}) {
  const errors = {};
  const values = {};
  if (!nonEmptyString(input?.fullName, 160)) {
    errors.fullName = "Provide the player's full name.";
  } else {
    values.fullName = input.fullName.trim().replace(/\s+/g, " ");
  }

  const dateOfBirth = parseDate(input?.dateOfBirth);
  if (!dateOfBirth || dateOfBirth >= new Date()) {
    errors.dateOfBirth = "Provide a valid date of birth in the past.";
  } else {
    values.dateOfBirth = dateOfBirth;
  }

  const gender = input?.gender || "prefer_not_to_say";
  if (!PLAYER_GENDERS.includes(gender)) {
    errors.gender = "Choose a valid gender value.";
  } else {
    values.gender = gender;
  }

  if (
    input?.jerseyNumber === undefined ||
    input.jerseyNumber === "" ||
    !Number.isInteger(Number(input.jerseyNumber)) ||
    Number(input.jerseyNumber) < 0 ||
    Number(input.jerseyNumber) > 999
  ) {
    errors.jerseyNumber = "Jersey number must be a whole number from 0 to 999.";
  } else {
    values.jerseyNumber = Number(input.jerseyNumber);
  }

  const optionalFields = {
    identificationType: 40,
    identificationNumber: 100,
    playingPosition: 60,
    nationality: 80,
    biography: 1200,
    phone: 30,
    email: 254,
  };
  for (const [field, maximum] of Object.entries(optionalFields)) {
    const value = input?.[field] || "";
    if (typeof value !== "string" || value.trim().length > maximum) {
      errors[field] = `${field} must be ${maximum} characters or fewer.`;
    } else {
      values[field] = value.trim();
    }
  }
  if (
    values.email &&
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email)
  ) {
    errors.email = "Provide a valid email address.";
  }
  if (requireIdentification && (!values.identificationType || !values.identificationNumber)) {
    errors.identificationNumber = "Identification type and number are required for this tournament.";
  }

  const photoUrl = input?.photoUrl || "";
  if (!optionalString(photoUrl, 1000) || (photoUrl && !isCloudinaryImageUrl(photoUrl))) {
    errors.photoUrl = "Upload a valid player photograph.";
  } else {
    values.photoUrl = photoUrl;
  }

  return { values, errors };
}

export function normalizeTeamName(value) {
  return String(value || "")
    .normalize("NFKC")
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

export function fingerprintPlayerIdentity({
  identificationNumber,
  fullName,
  dateOfBirth,
}) {
  const normalizedId = String(identificationNumber || "")
    .normalize("NFKC")
    .replace(/[\s-]/g, "")
    .toLowerCase();
  const normalizedName = String(fullName || "")
    .normalize("NFKC")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
  const source = normalizedId
    ? `id:${normalizedId}`
    : `bio:${normalizedName}|${parseDate(dateOfBirth)?.toISOString().slice(0, 10) || ""}`;
  return createHash("sha256").update(source).digest("hex");
}

export function ageAtDate(dateOfBirth, referenceDate) {
  const dob = parseDate(dateOfBirth);
  const reference = parseDate(referenceDate);
  if (!dob || !reference) return null;
  let age = reference.getUTCFullYear() - dob.getUTCFullYear();
  const beforeBirthday =
    reference.getUTCMonth() < dob.getUTCMonth() ||
    (reference.getUTCMonth() === dob.getUTCMonth() &&
      reference.getUTCDate() < dob.getUTCDate());
  if (beforeBirthday) age -= 1;
  return age;
}

export function isCloudinaryImageUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname === "res.cloudinary.com";
  } catch {
    return false;
  }
}

export function registrationIsOpen(tournament, now = new Date()) {
  return (
    ["approved", "active", "published"].includes(tournament.status) &&
    tournament.paymentStatus === "successful" &&
    tournament.approvalStatus === "approved" &&
    tournament.registrationOpensAt <= now &&
    now <= tournament.registrationClosesAt
  );
}

export { COMPETITION_FORMATS, PLAYER_GENDERS };
