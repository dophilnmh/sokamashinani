import { NextResponse } from "next/server";
import { ApiError, apiErrorResponse, readJson } from "@/app/lib/api";
import { isValidObjectId, requireCurrentUser } from "@/app/lib/authz";
import { writeAuditLog } from "@/app/lib/audit";
import Highlight from "@/app/models/Highlight";
import connect from "@/app/utils/db";
import { getHighlightSettings } from "@/app/lib/highlight-settings";
import {
  requireHighlightAccess,
  resolveHighlightRelations,
  serializeHighlight,
} from "@/app/lib/highlight-workflow";
import { fetchYouTubeMetadata, parseYouTubeVideoId, YouTubeMetadataError } from "@/app/lib/youtube";

function mapYouTubeError(error) {
  if (error instanceof YouTubeMetadataError) {
    throw new ApiError(error.status, error.message);
  }
  throw error;
}

function validatePriceAndPreview(priceKES, previewSeconds) {
  if (!Number.isInteger(priceKES) || priceKES < 0 || priceKES > 100000) {
    throw new ApiError(400, "Price must be a whole number from 0 to 100000 KES.");
  }
  if (!Number.isInteger(previewSeconds) || previewSeconds < 0 || previewSeconds > 3600) {
    throw new ApiError(400, "Preview duration must be a whole number from 0 to 3600 seconds.");
  }
}

async function loadHighlight(highlightId) {
  if (!isValidObjectId(highlightId)) throw new ApiError(404, "Highlight not found.");
  const highlight = await Highlight.findById(highlightId);
  if (!highlight) throw new ApiError(404, "Highlight not found.");
  return highlight;
}

export async function GET(_request, { params }) {
  try {
    const { highlightId } = await params;
    if (!isValidObjectId(highlightId)) throw new ApiError(404, "Highlight not found.");
    await connect();
    const highlight = await Highlight.findOne({
      _id: highlightId,
      status: "published",
    })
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
    if (!highlight) throw new ApiError(404, "Highlight not found.");
    return NextResponse.json({ highlight: serializeHighlight(highlight) });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function PATCH(request, { params }) {
  try {
    const user = await requireCurrentUser();
    const { highlightId } = await params;
    await connect();
    const highlight = await loadHighlight(highlightId);
    const body = await readJson(request);
    const action = body.action;
    const role = await requireHighlightAccess(user, highlight, {
      edit: action === "update" || action === "submit",
    });

    if (action === "price") {
      if (role !== "owner") throw new ApiError(403, "Only the system owner can change highlight pricing.");
      if (highlight.status !== "published") {
        throw new ApiError(409, "Only published highlights can be repriced.");
      }
      validatePriceAndPreview(body.priceKES, body.previewSeconds);
      highlight.priceKES = body.priceKES;
      highlight.previewSeconds = body.previewSeconds;
      highlight.isFree = body.priceKES === 0;
      await highlight.save();
      await writeAuditLog({
        actorId: user._id,
        actorRole: user.role,
        action: "highlight.pricing_updated",
        resourceType: "highlight",
        resourceId: highlight._id,
        metadata: { priceKES: highlight.priceKES, previewSeconds: highlight.previewSeconds },
      });
      return NextResponse.json({
        highlight: serializeHighlight(highlight, { includeVideoId: true }),
      });
    }

    if (action === "update" || action === "submit") {
      if (!["draft", "rejected", "unpublished"].includes(highlight.status)) {
        throw new ApiError(409, "Only drafts, rejected, or unpublished highlights can be edited or resubmitted.");
      }
      if (body.description !== undefined) {
        if (typeof body.description !== "string" || body.description.length > 3000) {
          throw new ApiError(400, "Description must be 3000 characters or fewer.");
        }
        highlight.description = body.description.trim();
      }
      if (body.proposedPriceKES !== undefined) {
        if (
          !Number.isInteger(body.proposedPriceKES) ||
          body.proposedPriceKES < 0 ||
          body.proposedPriceKES > 100000
        ) {
          throw new ApiError(400, "Proposed price must be a whole number from 0 to 100000 KES.");
        }
        highlight.proposedPriceKES = body.proposedPriceKES;
      }
      const tournamentId = body.tournamentId || highlight.tournamentId.toString();
      const matchId =
        body.matchId !== undefined
          ? body.matchId
          : highlight.matchId?.toString() || "";
      const teamIds =
        body.teamIds !== undefined ? body.teamIds : highlight.teamIds.map(String);
      if (!Array.isArray(teamIds) || teamIds.some((id) => !isValidObjectId(id))) {
        throw new ApiError(400, "Select valid teams.");
      }
      if (matchId && !isValidObjectId(matchId)) throw new ApiError(400, "Select a valid match.");
      const relations = await resolveHighlightRelations(
        user,
        tournamentId,
        matchId,
        teamIds
      );
      highlight.organizationId = relations.organizationId;
      highlight.tournamentId = relations.tournament._id;
      highlight.matchId = relations.match?._id;
      highlight.teamIds = relations.teamIds;

      let metadata = null;
      if (body.youtubeUrl !== undefined) {
        if (typeof body.youtubeUrl !== "string") throw new ApiError(400, "Enter a valid YouTube video link.");
        const videoId = parseYouTubeVideoId(body.youtubeUrl);
        if (!videoId) throw new ApiError(400, "Enter a valid HTTPS YouTube video URL.");
        const duplicate = await Highlight.exists({
          _id: { $ne: highlight._id },
          youtubeVideoId: videoId,
          status: { $ne: "archived" },
        });
        if (duplicate) throw new ApiError(409, "This YouTube video already has a highlight submission.");
        try {
          metadata = await fetchYouTubeMetadata(videoId);
        } catch (error) {
          mapYouTubeError(error);
        }
      } else if (action === "submit") {
        try {
          metadata = await fetchYouTubeMetadata(highlight.youtubeVideoId);
        } catch (error) {
          if (error instanceof YouTubeMetadataError && error.status === 422) {
            await Highlight.updateOne(
              { _id: highlight._id },
              {
                $set: {
                  availabilityStatus: "unavailable",
                  availabilityMessage: error.message,
                  checkedAt: new Date(),
                },
              }
            );
          }
          mapYouTubeError(error);
        }
      }
      if (metadata) Object.assign(highlight, metadata);
      if (action === "submit") {
        highlight.status = "pending_review";
        highlight.availabilityStatus = "available";
        highlight.availabilityMessage = "";
        highlight.reviewNotes = "";
      }
      await highlight.save();
      await writeAuditLog({
        actorId: user._id,
        actorRole: user.role,
        action: action === "submit" ? "highlight.submitted" : "highlight.updated",
        resourceType: "highlight",
        resourceId: highlight._id,
        metadata: { tournamentId: highlight.tournamentId },
      });
      return NextResponse.json({
        highlight: serializeHighlight(highlight, { includeVideoId: true }),
      });
    }

    if (action === "approve") {
      if (!["owner", "organizer"].includes(role)) {
        throw new ApiError(403, "Only the system owner or tournament organizer can approve highlights.");
      }
      if (highlight.status !== "pending_review") {
        throw new ApiError(409, "Only submitted highlights can be approved.");
      }
      let metadata;
      try {
        metadata = await fetchYouTubeMetadata(highlight.youtubeVideoId);
      } catch (error) {
        if (error instanceof YouTubeMetadataError && error.status === 422) {
          highlight.availabilityStatus = "unavailable";
          highlight.availabilityMessage = error.message;
          highlight.checkedAt = new Date();
          await highlight.save();
        }
        mapYouTubeError(error);
      }
      const settings = await getHighlightSettings();
      const priceKES =
        role === "owner" && body.isFree === true
          ? 0
          : role === "owner" && body.priceKES !== undefined
            ? body.priceKES
            : role === "owner" && highlight.proposedPriceKES !== undefined
              ? highlight.proposedPriceKES
              : settings.defaultHighlightPriceKES;
      const previewSeconds =
        role === "owner" && body.previewSeconds !== undefined
          ? body.previewSeconds
          : settings.highlightPreviewSeconds;
      validatePriceAndPreview(priceKES, previewSeconds);
      Object.assign(highlight, metadata, {
        priceKES,
        previewSeconds,
        isFree: priceKES === 0,
        status: "published",
        availabilityStatus: "available",
        availabilityMessage: "",
        checkedAt: new Date(),
        reviewNotes: typeof body.reviewNotes === "string" ? body.reviewNotes.trim().slice(0, 1000) : "",
        reviewedBy: user._id,
        reviewedAt: new Date(),
        publishedAt: new Date(),
      });
      await highlight.save();
      await writeAuditLog({
        actorId: user._id,
        actorRole: user.role,
        action: "highlight.approved",
        resourceType: "highlight",
        resourceId: highlight._id,
        metadata: { priceKES, previewSeconds },
      });
      return NextResponse.json({
        highlight: serializeHighlight(highlight, { includeVideoId: true }),
      });
    }

    if (action === "reject") {
      if (!["owner", "organizer"].includes(role)) {
        throw new ApiError(403, "Only the system owner or tournament organizer can reject highlights.");
      }
      if (highlight.status !== "pending_review") {
        throw new ApiError(409, "Only submitted highlights can be rejected.");
      }
      if (typeof body.reviewNotes !== "string" || !body.reviewNotes.trim() || body.reviewNotes.length > 1000) {
        throw new ApiError(400, "Provide a rejection reason of up to 1000 characters.");
      }
      highlight.status = "rejected";
      highlight.reviewNotes = body.reviewNotes.trim();
      highlight.reviewedBy = user._id;
      highlight.reviewedAt = new Date();
      await highlight.save();
    } else if (action === "unpublish") {
      if (!["owner", "organizer"].includes(role)) {
        throw new ApiError(403, "Only the system owner or tournament organizer can unpublish highlights.");
      }
      if (highlight.status !== "published") {
        throw new ApiError(409, "Only published highlights can be unpublished.");
      }
      highlight.status = "unpublished";
      await highlight.save();
    } else if (action === "archive") {
      if (!["owner", "organizer"].includes(role)) {
        throw new ApiError(403, "Only the system owner or tournament organizer can archive highlights.");
      }
      highlight.status = "archived";
      await highlight.save();
    } else if (!["reject", "unpublish", "archive"].includes(action)) {
      throw new ApiError(400, "Unsupported highlight action.");
    }
    await writeAuditLog({
      actorId: user._id,
      actorRole: user.role,
      action: `highlight.${action === "reject" ? "rejected" : action === "unpublish" ? "unpublished" : "archived"}`,
      resourceType: "highlight",
      resourceId: highlight._id,
      metadata: action === "reject" ? { reason: highlight.reviewNotes } : {},
    });
    return NextResponse.json({
      highlight: serializeHighlight(highlight, { includeVideoId: true }),
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
