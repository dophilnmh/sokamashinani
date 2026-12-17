import test from "node:test";
import assert from "node:assert/strict";
import * as XLSX from "xlsx";
import {
  ageAtDate,
  fingerprintPlayerIdentity,
  normalizeTeamName,
  registrationIsOpen,
  validatePlayerDetails,
  validateTeamDetails,
  validateTournamentDetails,
} from "../src/app/lib/competition-validation.mjs";
import {
  createPlayerWorkbook,
  readPlayerWorkbook,
} from "../src/app/lib/player-import.mjs";
import {
  createPlayerPass,
  createRegistrationNumber,
  verifyPlayerPass,
} from "../src/app/lib/player-pass.js";

const tournament = {
  name: "Community Cup",
  description: "Local tournament",
  sport: "Football",
  genderCategories: ["open"],
  ageCategories: ["Open"],
  location: "Nairobi",
  county: "Nairobi",
  venues: ["Main ground"],
  registrationOpensAt: "2026-01-01",
  registrationClosesAt: "2026-01-15",
  startDate: "2026-01-20",
  endDate: "2026-01-21",
  teamLimit: 12,
  maxPlayersPerTeam: 20,
  competitionFormat: "round_robin",
  rules: "",
  allowDuplicateTeams: false,
  requirePlayerIdentification: false,
};

test("validates tournament package limits, date order and required details", () => {
  const valid = validateTournamentDetails(tournament, {
    packageTeamLimit: 16,
    packagePlayerLimit: 300,
  });
  assert.deepEqual(valid.errors, {});
  assert.equal(valid.values.teamLimit, 12);
  assert.equal(valid.values.registrationClosesAt.toISOString(), "2026-01-15T23:59:59.999Z");

  const grouped = validateTournamentDetails({
    ...tournament,
    competitionFormat: "group_stage",
    matchRules: {
      groupCount: 4,
      pointsForWin: 3,
      pointsForDraw: 1,
      pointsForLoss: 0,
    },
  }, {
    packageTeamLimit: 16,
    packagePlayerLimit: 300,
  });
  assert.deepEqual(grouped.errors, {});
  assert.equal(grouped.values.matchRules.pointsForWin, 3);
  assert.equal(grouped.values.matchRules.pointsForDraw, 1);
  const groupsExceedTeamLimit = validateTournamentDetails({
    ...tournament,
    teamLimit: 7,
    competitionFormat: "group_stage",
    matchRules: { groupCount: 4 },
  });
  assert.ok(groupsExceedTeamLimit.errors.matchRules.groupCount);

  const invalid = validateTournamentDetails(
    { ...tournament, teamLimit: 17, endDate: "2026-01-10" },
    { packageTeamLimit: 16, packagePlayerLimit: 300 }
  );
  assert.ok(invalid.errors.teamLimit);
  assert.ok(invalid.errors.registrationOpensAt);
});

test("normalizes team names and identifies likely duplicate players", () => {
  assert.equal(normalizeTeamName("  Umoja  FC "), "umoja fc");
  assert.equal(
    fingerprintPlayerIdentity({
      fullName: "Amina Wanjiku",
      dateOfBirth: "2008-07-12",
      gender: "female",
    }),
    fingerprintPlayerIdentity({
      fullName: "amina  wanjiku",
      dateOfBirth: "2008-07-12",
      gender: "female",
    })
  );
  assert.equal(ageAtDate("2008-07-12", "2026-07-11"), 17);
  assert.equal(ageAtDate("2008-07-12", "2026-07-12"), 18);
});

test("enforces player identity requirements and tournament registration windows", () => {
  const player = validatePlayerDetails(
    {
      fullName: " Amina Wanjiku ",
      dateOfBirth: "2008-07-12",
      gender: "female",
      jerseyNumber: 8,
      identificationType: "National ID",
      identificationNumber: "12345678",
    },
    { requireIdentification: true }
  );
  assert.deepEqual(player.errors, {});
  assert.equal(player.values.fullName, "Amina Wanjiku");
  assert.ok(
    validatePlayerDetails(
      { fullName: "Amina Wanjiku", dateOfBirth: "2008-07-12", jerseyNumber: "" },
      { requireIdentification: true }
    ).errors.jerseyNumber
  );

  const openTournament = {
    status: "approved",
    paymentStatus: "successful",
    approvalStatus: "approved",
    registrationOpensAt: new Date("2026-01-01T00:00:00Z"),
    registrationClosesAt: new Date("2026-01-15T23:59:59Z"),
  };
  assert.equal(registrationIsOpen(openTournament, new Date("2026-01-10T12:00:00Z")), true);
  assert.equal(registrationIsOpen(openTournament, new Date("2026-01-16T00:00:00Z")), false);
});

test("validates optional public team and player profile details", () => {
  const team = validateTeamDetails({
    teamName: "Umoja FC",
    location: "Nairobi",
    county: "Nairobi",
    managerName: "Amina Wanjiku",
    managerEmail: "amina@example.com",
    managerPhone: "0712345678",
    description: "  Community football team.  ",
  });
  assert.deepEqual(team.errors, {});
  assert.equal(team.values.description, "Community football team.");

  const player = validatePlayerDetails({
    fullName: "Amina Wanjiku",
    dateOfBirth: "2008-07-12",
    jerseyNumber: 8,
    nationality: "  Kenyan ",
    biography: "  A local midfielder.  ",
  });
  assert.deepEqual(player.errors, {});
  assert.equal(player.values.nationality, "Kenyan");
  assert.equal(player.values.biography, "A local midfielder.");
  assert.ok(
    validatePlayerDetails({
      fullName: "Amina Wanjiku",
      dateOfBirth: "2008-07-12",
      jerseyNumber: 8,
      biography: "x".repeat(1201),
    }).errors.biography
  );
});

test("creates and validates bounded Excel player workbooks with row-level errors", () => {
  const template = createPlayerWorkbook();
  assert.ok(Buffer.isBuffer(template));

  const workbook = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet([
    ["full_name", "date_of_birth", "gender", "jersey_number"],
    ["Amina Wanjiku", "2008-07-12", "female", 8],
    ["Invalid Player", "not-a-date", "female", "",],
  ]);
  XLSX.utils.book_append_sheet(workbook, sheet, "Players");
  const parsed = readPlayerWorkbook(XLSX.write(workbook, { type: "buffer", bookType: "xlsx" }));
  assert.equal(parsed.rows.length, 2);
  assert.ok(parsed.errors.some((error) => error.row === 3 && error.field === "dateOfBirth"));
  assert.ok(parsed.errors.some((error) => error.row === 3 && error.field === "jerseyNumber"));
});

test("creates signed, non-PII QR passes for verified players", async () => {
  process.env.AUTH_SECRET = "phase3-test-secret-that-is-long-enough";
  const registrationNumber = createRegistrationNumber(new Date("2026-12-15T00:00:00Z"));
  assert.match(registrationNumber, /^LS-2026-[A-F0-9]{16}$/);

  const player = {
    _id: "507f1f77bcf86cd799439011",
    registrationNumber,
    qrPassVersion: 1,
    status: "verified",
  };
  const pass = await createPlayerPass(player);
  assert.match(pass.pass, /^LOCALSCORE-PLAYER:/);
  assert.match(pass.qrDataUrl, /^data:image\/png;base64,/);
  assert.deepEqual(verifyPlayerPass(pass.pass), {
    playerId: player._id,
    registrationNumber,
    version: 1,
  });
  await assert.rejects(
    createPlayerPass({ ...player, duplicateReviewStatus: "flagged" }),
    (error) => error.status === 409
  );
  assert.equal(verifyPlayerPass(`${pass.pass.slice(0, -1)}x`), null);
});
