import { NextResponse } from "next/server";
import { auth } from "@/app/auth";
import Highlight from "@/app/models/Highlight";
import HighlightPreviewSession from "@/app/models/HighlightPreviewSession";
import Payment from "@/app/models/Payment";
import { ApiError, apiErrorResponse } from "@/app/lib/api";
import { recordContentView } from "@/app/lib/content-view";
import { isValidObjectId, requireCurrentUser } from "@/app/lib/authz";
import {
  highlightPaymentAccessActive,
  previewAccessDecision,
} from "@/app/lib/highlight-access.mjs";
import {
  getGuestAccessToken,
  hashGuestAccessToken,
  hashViewerIdentity,
} from "@/app/lib/highlight-viewer";
import connect from "@/app/utils/db";

const SESSION_RETENTION_MS = 365 * 24 * 60 * 60 * 1000;

async function getViewerContext(highlightId) {
  const session = await auth();
  const user = session?.user?.id ? await requireCurrentUser() : null;
  const highlight = await Highlight.findOne({
    _id: highlightId,
    status: "published",
    availabilityStatus: "available",
  }).select("youtubeVideoId youtubeTitle priceKES previewSeconds isFree");
  if (!highlight) throw new ApiError(404, "Published highlight not found.");

  const guestAccessHash = hashGuestAccessToken(await getGuestAccessToken());
  const viewerIdentity = user
    ? `user:${user._id.toString()}`
    : `guest:${guestAccessHash}`;
  const viewerHash = hashViewerIdentity(`${highlight._id}:${viewerIdentity}`);
  const paidFilter = {
    purchaseType: "HIGHLIGHT_UNLOCK",
    relatedItemId: highlight._id,
    status: "successful",
    ...(user
      ? { $or: [{ customerId: user._id }, { guestAccessHash }] }
      : { guestAccessHash }),
  };
  const paidPayment = await Payment.findOne(paidFilter)
    .select("purchaseSnapshot")
    .lean();
  return { highlight, paidPayment, viewerHash };
}

function accessResponse(body) {
  return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
}

async function fullAccess(highlight, viewerHash) {
  await recordContentView("highlight", highlight._id, viewerHash);
  return {
    access: "full",
    videoId: highlight.youtubeVideoId,
    title: highlight.youtubeTitle,
    expiresAt: null,
  };
}

export async function GET(_request, { params }) {
  try {
    const { highlightId } = await params;
    if (!isValidObjectId(highlightId)) throw new ApiError(404, "Highlight not found.");
    await connect();
    const { highlight, paidPayment, viewerHash } = await getViewerContext(highlightId);
    if (
      (paidPayment && highlightPaymentAccessActive(paidPayment.purchaseSnapshot)) ||
      highlight.isFree ||
      highlight.priceKES === 0
    ) {
      return accessResponse(await fullAccess(highlight, viewerHash));
    }

    const previewSession = await HighlightPreviewSession.findOne({
      highlightId: highlight._id,
      viewerHash,
    });
    if (!previewSession && highlight.previewSeconds > 0) {
      return accessResponse({
        access: "preview_available",
        title: highlight.youtubeTitle,
        previewSeconds: highlight.previewSeconds,
      });
    }
    const decision = previewAccessDecision({
      priceKES: highlight.priceKES,
      previewSeconds: highlight.previewSeconds,
      previewExpiresAt: previewSession?.previewExpiresAt,
    });
    if (decision.access === "preview") {
      await recordContentView("highlight", highlight._id, viewerHash);
      return accessResponse({
        access: "preview",
        videoId: highlight.youtubeVideoId,
        title: highlight.youtubeTitle,
        expiresAt: decision.expiresAt,
      });
    }
    return accessResponse({
      access: "locked",
      title: highlight.youtubeTitle,
      expiresAt: decision.expiresAt || null,
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function POST(_request, { params }) {
  try {
    const { highlightId } = await params;
    if (!isValidObjectId(highlightId)) throw new ApiError(404, "Highlight not found.");
    await connect();
    const { highlight, paidPayment, viewerHash } = await getViewerContext(highlightId);
    if (
      (paidPayment && highlightPaymentAccessActive(paidPayment.purchaseSnapshot)) ||
      highlight.isFree ||
      highlight.priceKES === 0
    ) {
      return accessResponse(await fullAccess(highlight, viewerHash));
    }
    if (!Number.isInteger(highlight.previewSeconds) || highlight.previewSeconds <= 0) {
      return accessResponse({ access: "locked", title: highlight.youtubeTitle, expiresAt: null });
    }

    const now = new Date();
    let previewSession = await HighlightPreviewSession.findOneAndUpdate(
      { highlightId: highlight._id, viewerHash },
      {
        $setOnInsert: {
          highlightId: highlight._id,
          viewerHash,
          previewStartedAt: now,
          previewExpiresAt: new Date(now.getTime() + highlight.previewSeconds * 1000),
          expiresAt: new Date(now.getTime() + SESSION_RETENTION_MS),
        },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    ).catch(async (error) => {
      if (error?.code !== 11000) throw error;
      return HighlightPreviewSession.findOne({ highlightId: highlight._id, viewerHash });
    });
    const decision = previewAccessDecision({
      priceKES: highlight.priceKES,
      previewSeconds: highlight.previewSeconds,
      previewExpiresAt: previewSession?.previewExpiresAt,
      now,
    });
    if (decision.access !== "preview") {
      return accessResponse({
        access: "locked",
        title: highlight.youtubeTitle,
        expiresAt: decision.expiresAt || null,
      });
    }
    await recordContentView("highlight", highlight._id, viewerHash);
    return accessResponse({
      access: "preview",
      videoId: highlight.youtubeVideoId,
      title: highlight.youtubeTitle,
      expiresAt: decision.expiresAt,
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
