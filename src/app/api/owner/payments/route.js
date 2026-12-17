import { NextResponse } from "next/server";
import Payment from "@/app/models/Payment";
import Highlight from "@/app/models/Highlight";
import LiveBroadcast from "@/app/models/LiveBroadcast";
import Match from "@/app/models/Match";
import Tournament from "@/app/models/Tournament";
import User from "@/app/models/User";
import connect from "@/app/utils/db";
import { ApiError, apiErrorResponse } from "@/app/lib/api";
import { requirePermission } from "@/app/lib/authz";
import {
  getNetCollectionsKES,
  getRefundAmountKES,
  isCollectedPayment,
} from "@/app/lib/financial-accounting.mjs";

const PAYMENT_STATUSES = [
  "pending",
  "successful",
  "failed",
  "cancelled",
  "expired",
  "partially_refunded",
  "refunded",
  "reversed",
];
const PURCHASE_TYPE_PATTERN = /^[A-Z][A-Z0-9_]{2,79}$/;

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

async function addRelatedItems(payments) {
  const idsFor = (type) =>
    payments
      .filter(({ purchaseType }) => purchaseType === type)
      .map(({ relatedItemId }) => relatedItemId);
  const [tournaments, highlights, broadcasts] = await Promise.all([
    Tournament.find({ _id: { $in: idsFor("TOURNAMENT_HOSTING") } })
      .select("name")
      .lean(),
    Highlight.find({ _id: { $in: idsFor("HIGHLIGHT_UNLOCK") } })
      .select("youtubeTitle tournamentId matchId")
      .populate("tournamentId", "name")
      .populate("matchId", "homeTeamId awayTeamId")
      .lean(),
    LiveBroadcast.find({ _id: { $in: idsFor("LIVE_STREAM_UNLOCK") } })
      .select("title tournamentId matchId")
      .populate("tournamentId", "name")
      .populate("matchId", "homeTeamId awayTeamId")
      .lean(),
  ]);
  const tournamentById = new Map(tournaments.map((item) => [item._id.toString(), item]));
  const highlightById = new Map(highlights.map((item) => [item._id.toString(), item]));
  const broadcastById = new Map(broadcasts.map((item) => [item._id.toString(), item]));
  const matchIds = [
    ...highlights.map(({ matchId }) => matchId?._id).filter(Boolean),
    ...broadcasts.map(({ matchId }) => matchId?._id).filter(Boolean),
  ];
  const matches = await Match.find({ _id: { $in: matchIds } })
    .select("homeTeamId awayTeamId")
    .populate("homeTeamId", "teamName")
    .populate("awayTeamId", "teamName")
    .lean();
  const matchById = new Map(matches.map((item) => [item._id.toString(), item]));

  return payments.map((payment) => {
    const relatedId = payment.relatedItemId.toString();
    let item;
    if (payment.purchaseType === "TOURNAMENT_HOSTING") {
      const tournament = tournamentById.get(relatedId);
      item = {
        title: tournament?.name || "Unavailable tournament",
        tournamentName: tournament?.name || "Unavailable tournament",
      };
    } else if (payment.purchaseType === "HIGHLIGHT_UNLOCK") {
      const highlight = highlightById.get(relatedId);
      const match = highlight?.matchId
        ? matchById.get(highlight.matchId._id.toString())
        : null;
      item = {
        title: highlight?.youtubeTitle || payment.purchaseSnapshot?.title || "Unavailable highlight",
        tournamentName: highlight?.tournamentId?.name || "Unavailable tournament",
        matchLabel: match
          ? `${match.homeTeamId?.teamName || "Home"} vs ${match.awayTeamId?.teamName || "Away"}`
          : "",
      };
    } else if (payment.purchaseType === "LIVE_STREAM_UNLOCK") {
      const broadcast = broadcastById.get(relatedId);
      const match = broadcast?.matchId
        ? matchById.get(broadcast.matchId._id.toString())
        : null;
      item = {
        title: broadcast?.title || payment.purchaseSnapshot?.title || "Unavailable broadcast",
        tournamentName: broadcast?.tournamentId?.name || "Unavailable tournament",
        matchLabel: match
          ? `${match.homeTeamId?.teamName || "Home"} vs ${match.awayTeamId?.teamName || "Away"}`
          : "",
      };
    } else {
      item = {
        title:
          payment.purchaseSnapshot?.title ||
          payment.purchaseSnapshot?.serviceName ||
          payment.purchaseType.replaceAll("_", " "),
        tournamentName: payment.purchaseSnapshot?.tournamentName || "",
        matchLabel: payment.purchaseSnapshot?.matchLabel || "",
      };
    }

    return {
      ...payment,
      relatedItem: { id: payment.relatedItemId, ...item },
      refundsAndReversalsKES: getRefundAmountKES(payment),
      netAmountKES: isCollectedPayment(payment)
        ? getNetCollectionsKES({
            grossKES: payment.amountKES,
            refundsAndReversalsKES: getRefundAmountKES(payment),
            providerFeesKES: payment.providerFeeKES || 0,
            paidCount: 1,
            providerFeeCount:
              payment.providerFeeKES === null || payment.providerFeeKES === undefined
                ? 0
                : 1,
          })
        : null,
    };
  });
}

export async function GET(request) {
  try {
    await requirePermission("payments:manage");
    await connect();
    const { searchParams } = new URL(request.url);
    const filter = {};
    const status = searchParams.get("status");
    const purchaseType = searchParams.get("purchaseType");
    const search = (searchParams.get("search") || "").trim().slice(0, 120);
    const from = searchParams.get("from");
    const to = searchParams.get("to");
    if (status && status !== "all") {
      if (!PAYMENT_STATUSES.includes(status)) throw new ApiError(400, "Invalid payment status.");
      filter.status = status;
    }
    if (purchaseType && purchaseType !== "all") {
      if (!PURCHASE_TYPE_PATTERN.test(purchaseType)) {
        throw new ApiError(400, "Invalid purchase type.");
      }
      filter.purchaseType = purchaseType;
    }
    if (from || to) {
      filter.createdAt = {};
      if (from) {
        const fromDate = new Date(from);
        if (!Number.isFinite(fromDate.getTime())) throw new ApiError(400, "Invalid start date.");
        filter.createdAt.$gte = fromDate;
      }
      if (to) {
        const toDate = new Date(to);
        if (!Number.isFinite(toDate.getTime())) throw new ApiError(400, "Invalid end date.");
        toDate.setDate(toDate.getDate() + 1);
        filter.createdAt.$lt = toDate;
      }
    }
    if (search) {
      const expression = new RegExp(escapeRegex(search), "i");
      const alternatives = [
        { paymentReference: expression },
        { mpesaReceiptNumber: expression },
        { callbackReceiptNumber: expression },
        { phoneNumber: expression },
        { "purchaseSnapshot.title": expression },
      ];
      if (/^[a-f\d]{24}$/i.test(search)) alternatives.push({ _id: search });
      const matchingUsers = await User.find({
        $or: [{ name: expression }, { email: expression }],
      }).select("_id").limit(100).lean();
      if (matchingUsers.length) {
        alternatives.push({ customerId: { $in: matchingUsers.map(({ _id }) => _id) } });
      }
      filter.$or = alternatives;
    }

    const exporting = searchParams.get("export") === "1";
    const requestedPage = Number(searchParams.get("page") || 1);
    const requestedPageSize = Number(searchParams.get("pageSize") || 50);
    if (!Number.isInteger(requestedPage) || requestedPage < 1) {
      throw new ApiError(400, "Page must be a positive whole number.");
    }
    if (!Number.isInteger(requestedPageSize) || requestedPageSize < 1) {
      throw new ApiError(400, "Page size must be a positive whole number.");
    }
    const pageSize = exporting ? 5000 : Math.min(requestedPageSize, 100);
    const page = exporting ? 1 : requestedPage;
    const [paymentRows, totalCount, purchaseTypes] = await Promise.all([
      Payment.find(filter)
        .populate("customerId", "name email")
        .sort({ createdAt: -1 })
        .skip((page - 1) * pageSize)
        .limit(pageSize)
        .lean(),
      Payment.countDocuments(filter),
      Payment.distinct("purchaseType"),
    ]);
    const payments = await addRelatedItems(paymentRows);
    return NextResponse.json({
      payments,
      page,
      pageSize,
      totalCount,
      purchaseTypes: purchaseTypes.sort(),
      hasMore: page * pageSize < totalCount,
      exportTruncated: exporting && totalCount > payments.length,
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
