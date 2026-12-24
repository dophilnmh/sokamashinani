import { NextResponse } from "next/server";
import cloudinary from "@/app/config/cloudinary";
import Player from "@/app/models/Player";
import Team from "@/app/models/Team";
import StandaloneTeam from "@/app/models/StandaloneTeam";
import Tournament from "@/app/models/Tournament";
import YouTubeBroadcast from "@/app/models/YouTubeBroadcast";
import LiveBroadcast from "@/app/models/LiveBroadcast";
import connect from "@/app/utils/db";
import { ApiError, apiErrorResponse } from "@/app/lib/api";
import {
  isValidObjectId,
  requireCurrentUser,
  requireOrganizationAccess,
  requirePermission,
} from "@/app/lib/authz";
import { assertTeamOwnership } from "@/app/lib/competition-auth";
import { writeAuditLog } from "@/app/lib/audit";
import { USER_ROLES } from "@/app/lib/roles";

export const runtime = "nodejs";

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

function uploadToCloudinary(buffer, folder) {
  return new Promise((resolve, reject) => {
    cloudinary.v2.uploader
      .upload_stream(
        {
          folder,
          resource_type: "image",
          allowed_formats: ["jpg", "jpeg", "png", "webp"],
        },
        (error, result) => {
          if (error) return reject(new Error("Image storage upload failed."));
          if (!result?.secure_url) return reject(new Error("Image storage returned no secure URL."));
          resolve(result.secure_url);
        }
      )
      .end(buffer);
  });
}

export async function POST(request) {
  try {
    const user = await requireCurrentUser();
    await connect();
    const formData = await request.formData();
    const file = formData.get("file");
    const targetType = formData.get("targetType");
    const targetId = formData.get("targetId");
    if (
      !file ||
      typeof file.arrayBuffer !== "function" ||
      !ALLOWED_MIME_TYPES.has(file.type) ||
      file.size < 1 ||
      file.size > MAX_IMAGE_BYTES
    ) {
      throw new ApiError(400, "Upload a JPEG, PNG, or WebP image no larger than 5 MB.");
    }
    if (!isValidObjectId(targetId)) throw new ApiError(400, "Image target is invalid.");

    let folder;
    let updateTarget;
    let resourceType;
    if (["broadcast-thumbnail", "mux-broadcast-thumbnail"].includes(targetType)) {
      if (user.role !== USER_ROLES.SYSTEM_OWNER) throw new ApiError(403, "Only the system owner can update broadcast thumbnails.");
      await requirePermission("media:manage");
      const Model = targetType === "broadcast-thumbnail" ? YouTubeBroadcast : LiveBroadcast;
      const broadcast = await Model.findById(targetId);
      if (!broadcast || broadcast.removedAt) throw new ApiError(404, "Broadcast not found.");
      folder = `localscore/broadcasts/${broadcast._id}`;
      updateTarget = async (url) => {
        await Model.updateOne({ _id: broadcast._id }, { $set: { thumbnailUrl: url } });
      };
      resourceType = targetType === "broadcast-thumbnail" ? "youtube_broadcast" : "live_broadcast";
    } else if (["tournament-logo", "tournament-banner"].includes(targetType)) {
      await requirePermission("tournaments:manage");
      const tournament = await Tournament.findById(targetId);
      if (!tournament) throw new ApiError(404, "Tournament not found.");
      await requireOrganizationAccess(user, tournament.organizationId, true);
      if (
        tournament.paymentStatus === "pending" ||
        (tournament.paymentStatus === "successful" &&
          tournament.approvalStatus !== "changes_requested" &&
          !(tournament.hostingFeeExempt && tournament.approvalStatus === "pending_approval"))
      ) {
        throw new ApiError(409, "Tournament branding is locked after payment except when changes are requested.");
      }
      folder = `localscore/tournaments/${tournament._id}/branding`;
      updateTarget = async (url) => {
        const field = targetType === "tournament-logo" ? "logoUrl" : "bannerUrl";
        await Tournament.updateOne({ _id: tournament._id }, { $set: { [field]: url } });
      };
      resourceType = "tournament";
    } else if (targetType === "team-logo") {
      const team = await Team.findById(targetId);
      if (!team) throw new ApiError(404, "Team not found.");
      await assertTeamOwnership(user, team, "manage");
      if (
        user.role === "team_manager" &&
        !["submitted", "changes_requested"].includes(team.status)
      ) {
        throw new ApiError(409, "Team branding is locked after submission unless corrections are requested.");
      }
      folder = `localscore/teams/${team._id}`;
      updateTarget = async (url) => {
        await Team.updateOne({ _id: team._id }, { $set: { logoUrl: url } });
      };
      resourceType = "team";
    } else if (targetType === "standalone-team-logo") {
      if (user.role !== USER_ROLES.SYSTEM_OWNER) throw new ApiError(403, "Only the system owner can update this badge.");
      const team = await StandaloneTeam.findOne({ _id: targetId, deletedAt: null });
      if (!team) throw new ApiError(404, "Team not found.");
      folder = `localscore/standalone-teams/${team._id}`;
      updateTarget = async (url) => {
        await StandaloneTeam.updateOne({ _id: team._id, deletedAt: null }, { $set: { logoUrl: url } });
      };
      resourceType = "standalone_team";
    } else if (targetType === "player-photo") {
      const player = await Player.findById(targetId);
      if (!player) throw new ApiError(404, "Player not found.");
      const team = await Team.findById(player.teamId);
      if (!team) throw new ApiError(404, "Player not found.");
      await assertTeamOwnership(user, team, "manage");
      if (["verified", "suspended"].includes(player.status)) {
        throw new ApiError(409, "A verified or suspended player's photograph cannot be changed.");
      }
      folder = `localscore/players/${player._id}`;
      updateTarget = async (url) => {
        await Player.updateOne({ _id: player._id }, { $set: { photoUrl: url } });
      };
      resourceType = "player";
    } else if (targetType === "player-photo-upload") {
      const team = await Team.findById(targetId);
      if (!team) throw new ApiError(404, "Team not found.");
      await assertTeamOwnership(user, team, "manage");
      folder = `localscore/teams/${team._id}/player-photos`;
      resourceType = "team";
    } else {
      throw new ApiError(400, "Image target type is not supported.");
    }

    if (
      !process.env.CLOUDINARY_CLOUD_NAME ||
      !process.env.CLOUDINARY_API_KEY ||
      !process.env.CLOUDINARY_API_SECRET
    ) {
      throw new ApiError(503, "Image storage is not configured.");
    }
    const imageUrl = await uploadToCloudinary(
      Buffer.from(await file.arrayBuffer()),
      folder
    );
    if (updateTarget) await updateTarget(imageUrl);
    await writeAuditLog({
      actorId: user._id,
      actorRole: user.role,
      action: "image.uploaded",
      resourceType,
      resourceId: targetId,
      metadata: { targetType, imageUrl },
    });
    return NextResponse.json({ imageUrl });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
