import { NextResponse } from "next/server";
import connect from "@/app/utils/db";
import { ApiError, apiErrorResponse } from "@/app/lib/api";
import {
  PUBLIC_TOURNAMENT_FILTER,
  serializePublicTournament,
} from "@/app/lib/public-tournament";
import Tournament from "@/app/models/Tournament";

export async function GET(request) {
  try {
    const search = new URL(request.url).searchParams;
    const county = (search.get("county") || "").trim();
    const status = (search.get("status") || "").trim().toLowerCase();
    if (county.length > 80) throw new ApiError(400, "County filter is too long.");
    if (status && !["upcoming", "ongoing", "finished"].includes(status)) {
      throw new ApiError(400, "Choose upcoming, ongoing, or finished tournaments.");
    }

    await connect();
    const records = await Tournament.find(PUBLIC_TOURNAMENT_FILTER)
      .select("name description bannerUrl logoUrl location county startDate endDate format")
      .sort({ startDate: 1, name: 1 })
      .lean();
    const now = new Date();
    const tournaments = records
      .map((tournament) => serializePublicTournament(tournament, now))
      .filter(
        (tournament) =>
          tournament.dateStatus &&
          (!county || tournament.county.toLocaleLowerCase() === county.toLocaleLowerCase()) &&
          (!status || tournament.dateStatus === status)
      );
    const counties = [...new Set(records.map((tournament) => tournament.county).filter(Boolean))]
      .sort((left, right) => left.localeCompare(right));
    return NextResponse.json(
      { tournaments, counties },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return apiErrorResponse(error);
  }
}
