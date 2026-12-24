import { NextResponse } from "next/server";
import Match from "@/app/models/Match";
import Tournament from "@/app/models/Tournament";
import StandaloneMatch from "@/app/models/StandaloneMatch";
import "@/app/models/StandaloneTeam";
import connect from "@/app/utils/db";
import { ApiError, apiErrorResponse } from "@/app/lib/api";
import { getMatchClockSnapshot } from "@/app/lib/match-logic.mjs";
import { standaloneClock, standaloneViewFilter } from "@/app/lib/standalone-matches.mjs";
import {
  getNairobiDayRange,
  getPreviousMatchesRange,
} from "@/app/lib/tournament-schedule.mjs";

const MATCH_VIEWS = new Set(["today", "live", "fixtures", "previous"]);
const LIVE_STATUSES = [
  "live",
  "paused",
  "half_time",
  "extra_time",
  "penalty_shootout",
];

export async function GET(request) {
  try {
    const view = new URL(request.url).searchParams.get("view") || "today";
    if (!MATCH_VIEWS.has(view)) {
      throw new ApiError(400, "Choose today, live, fixtures, or previous matches.");
    }
    await connect();
    const tournaments = await Tournament.find({
      paymentStatus: "successful",
      approvalStatus: "approved",
      status: { $in: ["approved", "active", "published", "completed"] },
    })
      .select("_id")
      .lean();
    const filter = {
      tournamentId: { $in: tournaments.map(({ _id }) => _id) },
      published: true,
    };
    const now = new Date();
    const { start, end } = getNairobiDayRange(now);
    const previousRange = view === "previous" ? getPreviousMatchesRange(now) : null;
    if (view === "today") {
      filter.status = { $nin: ["draft", "bye"] };
      filter.kickoffAt = { $gte: start, $lt: end };
    } else if (view === "live") {
      filter.status = { $in: LIVE_STATUSES };
      filter.kickoffAt = { $gte: start, $lt: end };
    } else if (view === "fixtures") {
      filter.status = { $in: ["scheduled", "postponed"] };
      filter.kickoffAt = { $gte: start };
    } else {
      filter.status = { $in: ["completed", "full_time"] };
      filter.kickoffAt = { $gte: previousRange.start, $lt: previousRange.end };
    }

    const matches = await Match.find(filter)
      .populate("tournamentId", "name county")
      .populate("homeTeamId", "teamName logoUrl")
      .populate("awayTeamId", "teamName logoUrl")
      .select(
        "tournamentId stage groupCode roundNumber homeTeamId awayTeamId venue kickoffAt status homeScore awayScore clock"
      )
      .sort(view === "previous" ? { kickoffAt: -1, updatedAt: -1 } : { kickoffAt: 1 })
      .limit(view === "today" || view === "previous" ? 0 : 100)
      .lean();

    const standaloneFilter = view === "today"
      ? { kickoffAt: { $gte: start, $lt: end } }
      : view === "live"
        ? {
            ...standaloneViewFilter(view, now),
            kickoffAt: { $gte: start, $lt: end, $lte: now },
          }
        : view === "previous"
          ? {
              ...standaloneViewFilter(view, now),
              kickoffAt: { $gte: previousRange.start, $lt: previousRange.end },
            }
      : standaloneViewFilter(view, now);
    const standaloneMatches = await StandaloneMatch.find(standaloneFilter)
      .populate("homeTeamId", "teamName logoUrl")
      .populate("awayTeamId", "teamName logoUrl")
      .select("homeTeamId awayTeamId county kickoffAt homeScore awayScore completedAt halfMinutes breakMinutes firstHalfAdded secondHalfAdded")
      .sort(view === "previous" ? { kickoffAt: -1 } : { kickoffAt: 1 })
      .limit(view === "today" || view === "previous" ? 0 : 100)
      .lean();
    const result = [
      ...matches.map((match) => ({
        ...match,
        clock: getMatchClockSnapshot(match),
      })),
      ...standaloneMatches.map((match) => ({
        ...match,
        kind: "standalone",
        tournamentId: { _id: "local", name: "Local matches", county: "" },
        ...standaloneClock(match, now.getTime()),
      })),
    ].filter((match) => view !== "live" || LIVE_STATUSES.includes(match.status));
    result.sort((a, b) => {
      const difference = new Date(a.kickoffAt || 0) - new Date(b.kickoffAt || 0);
      return view === "previous" ? -difference : difference;
    });
    return NextResponse.json({
      matches: view === "today" || view === "previous" ? result : result.slice(0, 100),
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
