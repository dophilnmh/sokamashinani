import { NextResponse } from "next/server";
import { ApiError, apiErrorResponse, readJson } from "@/app/lib/api";
import { requireCurrentUser, isValidObjectId } from "@/app/lib/authz";
import { writeAuditLog } from "@/app/lib/audit";
import Highlight from "@/app/models/Highlight";
import connect from "@/app/utils/db";
import { fetchYouTubeMetadata, parseYouTubeVideoId, YouTubeMetadataError } from "@/app/lib/youtube";
import {
  requireHighlightCreator,
  resolveHighlightRelations,
  serializeHighlight,
} from "@/app/lib/highlight-workflow";

function mapYouTubeError(error) {
  if (error instanceof YouTubeMetadataError) {
    throw new ApiError(error.status, error.message);
  }
  throw error;
}

export async function GET(request) {
  try {
    await connect();
    const { searchParams } = new URL(request.url);
    const filter = { status: "published", availabilityStatus: "available" };
    for (const key of ["tournamentId", "matchId", "teamId"]) {
      const value = searchParams.get(key);
      if (value && !isValidObjectId(value)) throw new ApiError(400, `Invalid ${key}.`);
      if (!value) continue;
      if (key === "teamId") filter.teamIds = value;
      else filter[key] = value;
    }

    const highlights = await Highlight.find(filter)
      .sort({ publishedAt: -1 })
      .limit(100)
      .populate("tournamentId", "name county")
      .populate("teamIds", "teamName logoUrl")
      .populate({
        path: "matchId",
        select: "kickoffAt homeTeamId awayTeamId",
        populate: [
          { path: "homeTeamId", select: "teamName logoUrl" },
          { path: "awayTeamId", select: "teamName logoUrl" },
        ],
      })
      .lean();
    return NextResponse.json({
      highlights: highlights.map((highlight) => serializeHighlight(highlight)),
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function POST(request) {
  try {
    const user = await requireCurrentUser();
    await requireHighlightCreator(user);
    const body = await readJson(request);
    if (!isValidObjectId(body.tournamentId)) {
      throw new ApiError(400, "Select a tournament.");
    }
    if (typeof body.youtubeUrl !== "string" || !body.youtubeUrl.trim()) {
      throw new ApiError(400, "Enter a YouTube video link.");
    }
    if (typeof body.description !== "string" || body.description.length > 3000) {
      throw new ApiError(400, "Description must be 3000 characters or fewer.");
    }
    if (
      body.proposedPriceKES !== undefined &&
      (!Number.isInteger(body.proposedPriceKES) ||
        body.proposedPriceKES < 0 ||
        body.proposedPriceKES > 100000)
    ) {
      throw new ApiError(400, "Proposed price must be a whole number from 0 to 100000 KES.");
    }
    if (
      body.matchId &&
      !isValidObjectId(body.matchId)
    ) {
      throw new ApiError(400, "Select a valid match.");
    }
    if (body.teamIds !== undefined && !Array.isArray(body.teamIds)) {
      throw new ApiError(400, "Teams must be provided as a list.");
    }
    const teamIds = body.teamIds || [];
    if (teamIds.some((id) => !isValidObjectId(id))) {
      throw new ApiError(400, "Select valid teams.");
    }
    const action = body.action || "draft";
    if (!["draft", "submit"].includes(action)) {
      throw new ApiError(400, "Choose whether to save a draft or submit for review.");
    }

    await connect();
    const videoId = parseYouTubeVideoId(body.youtubeUrl);
    if (!videoId) throw new ApiError(400, "Enter a valid HTTPS YouTube video URL.");
    let metadata;
    try {
      metadata = await fetchYouTubeMetadata(videoId);
    } catch (error) {
      mapYouTubeError(error);
    }
    const relations = await resolveHighlightRelations(
      user,
      body.tournamentId,
      body.matchId || "",
      teamIds
    );
    const duplicate = await Highlight.exists({
      youtubeVideoId: videoId,
      status: { $ne: "archived" },
    });
    if (duplicate) {
      throw new ApiError(409, "This YouTube video already has a highlight submission.");
    }

    const highlight = await Highlight.create({
      submitterId: user._id,
      organizationId: relations.organizationId,
      tournamentId: relations.tournament._id,
      matchId: relations.match?._id,
      teamIds: relations.teamIds,
      ...metadata,
      description: body.description.trim(),
      proposedPriceKES: body.proposedPriceKES,
      status: action === "submit" ? "pending_review" : "draft",
      availabilityStatus: "available",
      checkedAt: new Date(),
    });
    await writeAuditLog({
      actorId: user._id,
      actorRole: user.role,
      action: action === "submit" ? "highlight.submitted" : "highlight.draft_created",
      resourceType: "highlight",
      resourceId: highlight._id,
      metadata: { tournamentId: relations.tournament._id },
    });
    return NextResponse.json(
      { highlight: serializeHighlight(highlight, { includeVideoId: true }) },
      { status: 201 }
    );
  } catch (error) {
    return apiErrorResponse(error);
  }
}
