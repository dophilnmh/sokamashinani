import { NextResponse } from "next/server";
import Match from "@/app/models/Match";
import OrganizationMembership from "@/app/models/OrganizationMembership";
import Team from "@/app/models/Team";
import Tournament from "@/app/models/Tournament";
import User from "@/app/models/User";
import connect from "@/app/utils/db";
import { ApiError, apiErrorResponse, readJson } from "@/app/lib/api";
import { isValidObjectId, requireCurrentUser } from "@/app/lib/authz";
import { requireTournamentAccess } from "@/app/lib/competition-auth";
import { detectSchedulingConflicts } from "@/app/lib/match-logic.mjs";
import {
  generateGroupFixtures,
  generateKnockoutRound,
  generateRoundRobinFixtures,
} from "@/app/lib/fixture-generator.mjs";
import { USER_ROLES } from "@/app/lib/roles";
import { writeAuditLog } from "@/app/lib/audit";

function assertTournamentReady(tournament) {
  if (
    tournament.paymentStatus !== "successful" ||
    tournament.approvalStatus !== "approved" ||
    !["approved", "active", "published"].includes(tournament.status)
  ) {
    throw new ApiError(409, "Fixtures require an owner-approved tournament with paid or fee-exempt hosting.");
  }
}

function validateKickoff(kickoffAt, tournament) {
  const date = new Date(kickoffAt);
  if (!Number.isFinite(date.getTime())) {
    throw new ApiError(400, "Provide a valid match date and kick-off time.");
  }
  if (
    tournament.startDate &&
    date < tournament.startDate ||
    tournament.endDate &&
    date > tournament.endDate
  ) {
    throw new ApiError(400, "Match kick-off must fall within the tournament dates.");
  }
  return date;
}

function validateVenue(venue, tournament) {
  const normalized = String(venue || "").trim().toLowerCase();
  if (
    !normalized ||
    normalized.length > 160 ||
    (tournament.venues?.length &&
      !tournament.venues.some((item) => item.trim().toLowerCase() === normalized))
  ) {
    throw new ApiError(400, "Choose a venue configured for this tournament.");
  }
  return String(venue || "").trim();
}

async function validateOfficials(tournament, refereeUserId, assignedOfficials = []) {
  if (
    !Array.isArray(assignedOfficials) ||
    assignedOfficials.length > 8 ||
    assignedOfficials.some((assignment) =>
      !assignment || typeof assignment !== "object" || Array.isArray(assignment)
    )
  ) {
    throw new ApiError(400, "Assign no more than eight match officials.");
  }
  const assignments = [...assignedOfficials];
  if (
    refereeUserId &&
    !assignments.some(({ userId }) => String(userId) === String(refereeUserId))
  ) {
    assignments.push({ userId: refereeUserId, assignmentType: "referee" });
  }
  const allowedAssignmentTypes = new Set([
    "referee",
    "assistant_referee",
    "fourth_official",
    "match_official",
  ]);
  if (assignments.some(({ assignmentType }) =>
    assignmentType !== undefined && !allowedAssignmentTypes.has(assignmentType)
  )) {
    throw new ApiError(400, "Choose a supported match-official assignment.");
  }
  const ids = [...new Set(assignments.map(({ userId }) => String(userId)))];
  if (
    ids.length !== assignments.length ||
    ids.some((id) => !isValidObjectId(id))
  ) {
    throw new ApiError(400, "Match official assignments are invalid or duplicated.");
  }
  if (!ids.length) return { refereeUserId: undefined, assignedOfficials: [] };
  const [users, memberships] = await Promise.all([
    User.find({
      _id: { $in: ids },
      role: USER_ROLES.MATCH_OFFICIAL,
      accountStatus: "active",
      emailVerifiedAt: { $ne: null },
    }).select("_id"),
    OrganizationMembership.find({
      organizationId: tournament.organizationId,
      userId: { $in: ids },
      role: USER_ROLES.MATCH_OFFICIAL,
    }).select("userId"),
  ]);
  if (users.length !== ids.length || memberships.length !== ids.length) {
    throw new ApiError(400, "Each assigned official must be active, verified, and assigned to this organization.");
  }
  return {
    refereeUserId: refereeUserId || undefined,
    assignedOfficials: assignments.map(({ userId, assignmentType = "match_official" }) => ({
      userId,
      assignmentType,
    })),
  };
}

function assignSchedule(fixtures, body, tournament) {
  const start = validateKickoff(body.startAt, tournament);
  const intervalMinutes = Number.isInteger(body.intervalMinutes)
    ? body.intervalMinutes
    : tournament.matchRules.matchDurationMinutes +
      tournament.matchRules.halfTimeMinutes +
      tournament.matchRules.schedulingBufferMinutes;
  if (intervalMinutes < 30 || intervalMinutes > 600) {
    throw new ApiError(400, "Fixture spacing must be between 30 and 600 minutes.");
  }
  const venues = tournament.venues?.length
    ? tournament.venues
    : [String(body.venue || "").trim()];
  if (!venues[0]) throw new ApiError(400, "Configure at least one tournament venue.");
  return fixtures.map((fixture, index) => {
    const kickoffAt = fixture.status === "bye"
      ? undefined
      : validateKickoff(
          new Date(start.getTime() + index * intervalMinutes * 60_000),
          tournament
        );
    return {
      ...fixture,
      kickoffAt,
      venue: fixture.status === "bye" ? "" : venues[index % venues.length],
    };
  });
}

export async function GET(_request, { params }) {
  try {
    const user = await requireCurrentUser();
    const { tournamentId } = await params;
    if (!isValidObjectId(tournamentId)) throw new ApiError(404, "Tournament not found.");
    await connect();
    const tournament = await Tournament.findById(tournamentId);
    if (!tournament) throw new ApiError(404, "Tournament not found.");
    const access = await requireTournamentAccess(user, tournament, "read");
    const filter = { tournamentId: tournament._id };
    if (access === "team_manager") {
      const teams = await Team.find({ tournamentId: tournament._id, managerUserId: user._id }).select("_id");
      filter.$or = [
        { homeTeamId: { $in: teams.map(({ _id }) => _id) } },
        { awayTeamId: { $in: teams.map(({ _id }) => _id) } },
      ];
    } else if (access === "match_official") {
      filter.$or = [
        { refereeUserId: user._id },
        { "assignedOfficials.userId": user._id },
      ];
    }
    const matches = await Match.find(filter)
      .populate("homeTeamId", "teamName logoUrl")
      .populate("awayTeamId", "teamName logoUrl")
      .populate("assignedOfficials.userId", "name email")
      .sort({ stage: 1, groupCode: 1, roundNumber: 1, kickoffAt: 1, createdAt: 1 })
      .lean();
    const conflicts = detectSchedulingConflicts(
      matches.filter(({ kickoffAt }) => kickoffAt),
      [],
      {
        durationMinutes:
          tournament.matchRules.matchDurationMinutes +
          tournament.matchRules.halfTimeMinutes,
        bufferMinutes: tournament.matchRules.schedulingBufferMinutes,
      }
    );
    return NextResponse.json({ matches, conflicts });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function POST(request, { params }) {
  try {
    const user = await requireCurrentUser();
    const { tournamentId } = await params;
    if (!isValidObjectId(tournamentId)) throw new ApiError(404, "Tournament not found.");
    const body = await readJson(request);
    await connect();
    const tournament = await Tournament.findById(tournamentId);
    if (!tournament) throw new ApiError(404, "Tournament not found.");
    const access = await requireTournamentAccess(user, tournament, "manage");
    if (!["owner", "organizer"].includes(access)) {
      throw new ApiError(403, "Only organizers can create or publish fixtures.");
    }
    assertTournamentReady(tournament);

    let fixtures;
    let stage = "league";
    let groupCode = "";
    let groupAssignments = [];
    if (body.action === "generate") {
      if (await Match.exists({ tournamentId: tournament._id })) {
        throw new ApiError(409, "Fixtures already exist; edit or reschedule the current fixture list.");
      }
      const teams = await Team.find({
        tournamentId: tournament._id,
        status: "approved",
      })
        .sort({ createdAt: 1, _id: 1 })
        .select("_id")
        .lean();
      const ids = teams.map(({ _id }) => _id.toString());
      if (ids.length < 2) throw new ApiError(409, "Approve at least two teams before generating fixtures.");

      if (["round_robin", "league"].includes(tournament.competitionFormat)) {
        fixtures = generateRoundRobinFixtures(ids);
        stage = "league";
      } else if (tournament.competitionFormat === "knockout") {
        fixtures = generateKnockoutRound(ids);
        stage = "knockout";
      } else if (["group_stage", "group_knockout"].includes(tournament.competitionFormat)) {
        if (tournament.matchRules.groupCount * 2 > ids.length) {
          throw new ApiError(
            409,
            "Approve at least two teams per group, or reduce the tournament group count before generating fixtures."
          );
        }
        const groupResult = generateGroupFixtures(
          ids,
          tournament.matchRules.groupCount
        );
        fixtures = groupResult.fixtures;
        groupAssignments = groupResult.groups;
        stage = "group_stage";
      } else {
        throw new ApiError(409, "This tournament format requires manual fixture creation.");
      }
      fixtures = assignSchedule(fixtures, body, tournament);
    } else if (body.action === "create") {
      const { homeTeamId, awayTeamId } = body;
      if (
        !isValidObjectId(homeTeamId) ||
        !isValidObjectId(awayTeamId) ||
        homeTeamId === awayTeamId ||
        !Number.isInteger(body.roundNumber) ||
        body.roundNumber < 1
      ) {
        throw new ApiError(400, "Provide two different approved teams and a valid round number.");
      }
      if (
        body.stage !== undefined &&
        !["league", "group_stage", "knockout"].includes(body.stage)
      ) {
        throw new ApiError(400, "Choose a supported fixture stage.");
      }
      const [home, away] = await Promise.all([
        Team.findOne({ _id: homeTeamId, tournamentId: tournament._id, status: "approved" }),
        Team.findOne({ _id: awayTeamId, tournamentId: tournament._id, status: "approved" }),
      ]);
      if (!home || !away) throw new ApiError(400, "Both teams must be approved in this tournament.");
      const fixtureStage = body.stage || "league";
      const fixtureGroupCode =
        typeof body.groupCode === "string" ? body.groupCode.trim().toUpperCase() : "";
      if (fixtureStage === "group_stage") {
        if (
          !fixtureGroupCode ||
          home.groupCode !== fixtureGroupCode ||
          away.groupCode !== fixtureGroupCode
        ) {
          throw new ApiError(400, "Both teams must be assigned to the selected group.");
        }
      } else if (fixtureGroupCode) {
        throw new ApiError(400, "Only group-stage fixtures can have a group code.");
      }
      const kickoffAt = validateKickoff(body.kickoffAt, tournament);
      const venue = validateVenue(body.venue, tournament);
      const officials = await validateOfficials(
        tournament,
        body.refereeUserId,
        body.assignedOfficials
      );
      fixtures = [{
        stage: fixtureStage,
        groupCode: fixtureGroupCode.slice(0, 4),
        roundNumber: body.roundNumber,
        homeTeamId,
        awayTeamId,
        venue,
        kickoffAt,
        status: "draft",
        ...officials,
      }];
      stage = fixtures[0].stage;
      groupCode = fixtures[0].groupCode;
    } else {
      throw new ApiError(400, "Choose generate or create as the fixture action.");
    }

    const assigned = await validateOfficials(
      tournament,
      body.refereeUserId,
      body.assignedOfficials
    );
    const candidates = fixtures.map((fixture) => ({
      ...fixture,
      tournamentId: tournament._id,
      organizationId: tournament.organizationId,
      stage: fixture.stage || stage,
      groupCode: fixture.groupCode || groupCode,
      assignedOfficials: fixture.assignedOfficials || assigned.assignedOfficials,
      refereeUserId: fixture.refereeUserId || assigned.refereeUserId,
    }));
    const conflicts = detectSchedulingConflicts(
      candidates,
      await Match.find({ tournamentId: tournament._id }).lean(),
      {
        durationMinutes:
          tournament.matchRules.matchDurationMinutes +
          tournament.matchRules.halfTimeMinutes,
        bufferMinutes: tournament.matchRules.schedulingBufferMinutes,
      }
    );
    const matches = await Match.insertMany(candidates, { ordered: true });
    if (groupAssignments.length) {
      await Promise.all(groupAssignments.map(({ code, teamIds }) =>
        Team.updateMany(
          { _id: { $in: teamIds }, tournamentId: tournament._id },
          { $set: { groupCode: code } }
        )
      ));
    }
    await writeAuditLog({
      actorId: user._id,
      actorRole: user.role,
      action: body.action === "generate" ? "fixtures.generated" : "fixture.created",
      resourceType: "tournament",
      resourceId: tournament._id,
      metadata: {
        format: tournament.competitionFormat,
        stage,
        matchCount: matches.length,
        conflictCount: conflicts.length,
      },
    });
    return NextResponse.json({ matches, conflicts }, { status: 201 });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function PATCH(request, { params }) {
  try {
    const user = await requireCurrentUser();
    const { tournamentId } = await params;
    if (!isValidObjectId(tournamentId)) throw new ApiError(404, "Tournament not found.");
    const body = await readJson(request);
    await connect();
    const tournament = await Tournament.findById(tournamentId);
    if (!tournament) throw new ApiError(404, "Tournament not found.");
    const access = await requireTournamentAccess(user, tournament, "manage");
    if (!["owner", "organizer"].includes(access)) {
      throw new ApiError(403, "Only organizers can reschedule or publish fixtures.");
    }
    assertTournamentReady(tournament);

    if (body.action === "reschedule") {
      if (!isValidObjectId(body.matchId)) throw new ApiError(400, "Choose a valid fixture.");
      const match = await Match.findOne({ _id: body.matchId, tournamentId: tournament._id });
      if (!match) throw new ApiError(404, "Fixture not found.");
      if (!["draft", "scheduled", "postponed"].includes(match.status)) {
        throw new ApiError(409, "Only an upcoming fixture can be rescheduled.");
      }
      match.kickoffAt = validateKickoff(body.kickoffAt, tournament);
      match.venue = validateVenue(body.venue, tournament);
      match.status = "draft";
      match.published = false;
      match.conflictResolutionNote =
        typeof body.reason === "string" ? body.reason.trim().slice(0, 1000) : "";
      match.conflictResolvedBy = user._id;
      match.conflictResolvedAt = new Date();
      await match.save();
      const conflicts = detectSchedulingConflicts(
        [match.toObject()],
        await Match.find({
          tournamentId: tournament._id,
          _id: { $ne: match._id },
        }).lean(),
        {
          durationMinutes:
            tournament.matchRules.matchDurationMinutes +
            tournament.matchRules.halfTimeMinutes,
          bufferMinutes: tournament.matchRules.schedulingBufferMinutes,
        }
      );
      await writeAuditLog({
        actorId: user._id,
        actorRole: user.role,
        action: "fixture.rescheduled",
        resourceType: "match",
        resourceId: match._id,
        metadata: { kickoffAt: match.kickoffAt, venue: match.venue, reason: match.conflictResolutionNote },
      });
      return NextResponse.json({ match, conflicts });
    }

    if (body.action === "publish") {
      const filter = { tournamentId: tournament._id, status: "draft" };
      if (Array.isArray(body.matchIds) && body.matchIds.length) {
        if (body.matchIds.some((id) => !isValidObjectId(id))) {
          throw new ApiError(400, "Fixture IDs are invalid.");
        }
        filter._id = { $in: body.matchIds };
      }
      const matches = await Match.find(filter).lean();
      if (!matches.length) throw new ApiError(409, "There are no draft fixtures to publish.");
      if (matches.some(({
        status,
        homeTeamId,
        awayTeamId,
        kickoffAt,
        venue,
        refereeUserId,
        assignedOfficials,
      }) =>
        status !== "bye" &&
        (
          !homeTeamId ||
          !awayTeamId ||
          !kickoffAt ||
          !venue?.trim() ||
          (!refereeUserId && !assignedOfficials?.length)
        )
      )) {
        throw new ApiError(
          409,
          "Assign teams, a kick-off time, a venue, and at least one match official before publishing fixtures."
        );
      }
      const conflictSet = await Match.find({
        tournamentId: tournament._id,
        status: { $in: ["draft", "scheduled"] },
      }).lean();
      const conflicts = detectSchedulingConflicts(
        matches,
        conflictSet.filter(({ _id }) => !matches.some((match) => match._id.equals(_id))),
        {
          durationMinutes:
            tournament.matchRules.matchDurationMinutes +
            tournament.matchRules.halfTimeMinutes,
          bufferMinutes: tournament.matchRules.schedulingBufferMinutes,
        }
      );
      if (conflicts.length) {
        return NextResponse.json({
          error: "Resolve team and venue conflicts before publishing fixtures.",
          conflicts,
        }, { status: 409 });
      }
      const playingMatches = matches.filter(({ status }) => status !== "bye");
      const byeMatches = matches.filter(({ status }) => status === "bye");
      const ids = playingMatches.map(({ _id }) => _id);
      if (ids.length) {
        await Match.updateMany(
          { _id: { $in: ids }, status: "draft" },
          { $set: { status: "scheduled", published: true } }
        );
      }
      if (byeMatches.length) {
        await Match.updateMany(
          { _id: { $in: byeMatches.map(({ _id }) => _id) }, status: "bye" },
          { $set: { published: true } }
        );
      }
      await writeAuditLog({
        actorId: user._id,
        actorRole: user.role,
        action: "fixtures.published",
        resourceType: "tournament",
        resourceId: tournament._id,
        metadata: { matchCount: matches.length },
      });
      return NextResponse.json({ publishedCount: matches.length });
    }

    throw new ApiError(400, "Choose reschedule or publish as the fixture action.");
  } catch (error) {
    return apiErrorResponse(error);
  }
}
