import { NextResponse } from "next/server";
import { apiErrorResponse } from "@/app/lib/api";
import { requirePermission } from "@/app/lib/authz";
import ContentView from "@/app/models/ContentView";
import Highlight from "@/app/models/Highlight";
import LiveBroadcast from "@/app/models/LiveBroadcast";
import Payment from "@/app/models/Payment";
import PlatformSetting from "@/app/models/PlatformSetting";
import Tournament from "@/app/models/Tournament";
import connect from "@/app/utils/db";
import {
  COLLECTED_PAYMENT_STATUSES,
  getNetCollectionsKES,
} from "@/app/lib/financial-accounting.mjs";
import { purchaseTypeLabels } from "@/app/lib/purchase-types.mjs";

const DAY_MS = 24 * 60 * 60 * 1000;
const NAIROBI_OFFSET_MS = 3 * 60 * 60 * 1000;

function getNairobiPeriodStarts(now) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Nairobi",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  const localMidnightUtc = Date.UTC(
    Number(values.year),
    Number(values.month) - 1,
    Number(values.day)
  );
  const weekday = new Date(localMidnightUtc).getUTCDay();
  return {
    today: new Date(localMidnightUtc - NAIROBI_OFFSET_MS),
    week: new Date(
      localMidnightUtc - ((weekday + 6) % 7) * DAY_MS - NAIROBI_OFFSET_MS
    ),
    month: new Date(
      Date.UTC(Number(values.year), Number(values.month) - 1, 1) -
        NAIROBI_OFFSET_MS
    ),
  };
}

function refundAmountExpression() {
  return {
    $cond: [
      {
        $and: [
          { $eq: ["$status", "reversed"] },
          { $eq: [{ $ifNull: ["$refundAmountKES", 0] }, 0] },
        ],
      },
      "$amountKES",
      { $ifNull: ["$refundAmountKES", 0] },
    ],
  };
}

function paidMatch(extra = {}) {
  return {
    status: { $in: [...COLLECTED_PAYMENT_STATUSES] },
    paidAt: { $type: "date" },
    ...extra,
  };
}

async function topPurchases(purchaseType, Model, titleField) {
  const rows = await Payment.aggregate([
    { $match: paidMatch({ purchaseType }) },
    {
      $group: {
        _id: "$relatedItemId",
        purchaseCount: { $sum: 1 },
        grossKES: { $sum: "$amountKES" },
      },
    },
    { $sort: { purchaseCount: -1, grossKES: -1 } },
    { $limit: 5 },
  ]);
  const documents = await Model.find({
    _id: { $in: rows.map(({ _id }) => _id) },
  })
    .select(`${titleField} tournamentId`)
    .populate("tournamentId", "name")
    .lean();
  const byId = new Map(documents.map((document) => [document._id.toString(), document]));
  return rows.map((row) => {
    const document = byId.get(row._id.toString());
    return {
      id: row._id,
      title:
        document?.[titleField] ||
        (purchaseType === "HIGHLIGHT_UNLOCK" ? "Unavailable highlight" : "Unavailable broadcast"),
      tournamentName: document?.tournamentId?.name || "Tournament unavailable",
      purchaseCount: row.purchaseCount,
      grossKES: row.grossKES,
    };
  });
}

async function topViewed(resourceType, Model, titleField) {
  const rows = await ContentView.aggregate([
    { $match: { resourceType } },
    { $group: { _id: "$resourceId", uniqueViewers: { $sum: 1 } } },
    { $sort: { uniqueViewers: -1 } },
    { $limit: 5 },
  ]);
  const documents = await Model.find({
    _id: { $in: rows.map(({ _id }) => _id) },
  })
    .select(`${titleField} tournamentId`)
    .populate("tournamentId", "name")
    .lean();
  const byId = new Map(documents.map((document) => [document._id.toString(), document]));
  return rows.map((row) => {
    const document = byId.get(row._id.toString());
    return {
      id: row._id,
      title: document?.[titleField] || "Unavailable content",
      tournamentName: document?.tournamentId?.name || "Tournament unavailable",
      uniqueViewers: row.uniqueViewers,
    };
  });
}

function mergeContentRankings(viewRows, purchaseRows) {
  const purchasesById = new Map(
    purchaseRows.map((row) => [row.id.toString(), row])
  );
  return viewRows.map((row) => {
    const purchases = purchasesById.get(row.id.toString());
    return {
      ...row,
      purchaseCount: purchases?.purchaseCount || 0,
      grossKES: purchases?.grossKES || 0,
    };
  });
}

export async function GET() {
  try {
    await requirePermission("payments:manage");
    await connect();
    const now = new Date();
    const periods = getNairobiPeriodStarts(now);
    const [
      totalsRows,
      statusRows,
      typeRows,
      tournamentRows,
      customers,
      highlights,
      broadcasts,
      mostViewedHighlights,
      mostViewedBroadcasts,
      platformSettings,
    ] =
      await Promise.all([
        Payment.aggregate([
          { $match: paidMatch() },
          { $addFields: { financialRefundKES: refundAmountExpression() } },
          {
            $group: {
              _id: null,
              grossKES: { $sum: "$amountKES" },
              refundsAndReversalsKES: { $sum: "$financialRefundKES" },
              providerFeesKES: { $sum: { $ifNull: ["$providerFeeKES", 0] } },
              paidCount: { $sum: 1 },
              providerFeeCount: {
                $sum: { $cond: [{ $isNumber: "$providerFeeKES" }, 1, 0] },
              },
              grossTodayKES: {
                $sum: {
                  $cond: [{ $gte: ["$paidAt", periods.today] }, "$amountKES", 0],
                },
              },
              grossThisWeekKES: {
                $sum: {
                  $cond: [{ $gte: ["$paidAt", periods.week] }, "$amountKES", 0],
                },
              },
              grossThisMonthKES: {
                $sum: {
                  $cond: [{ $gte: ["$paidAt", periods.month] }, "$amountKES", 0],
                },
              },
            },
          },
        ]),
        Payment.aggregate([
          { $group: { _id: "$status", count: { $sum: 1 }, amountKES: { $sum: "$amountKES" } } },
        ]),
        Payment.aggregate([
          { $match: paidMatch() },
          { $addFields: { financialRefundKES: refundAmountExpression() } },
          {
            $group: {
              _id: "$purchaseType",
              purchaseCount: { $sum: 1 },
              grossKES: { $sum: "$amountKES" },
              refundsAndReversalsKES: { $sum: "$financialRefundKES" },
              providerFeesKES: { $sum: { $ifNull: ["$providerFeeKES", 0] } },
              providerFeeCount: {
                $sum: { $cond: [{ $isNumber: "$providerFeeKES" }, 1, 0] },
              },
            },
          },
          { $sort: { grossKES: -1 } },
        ]),
        Payment.aggregate([
          { $match: paidMatch() },
          { $addFields: { financialRefundKES: refundAmountExpression() } },
          {
            $lookup: {
              from: Highlight.collection.name,
              localField: "relatedItemId",
              foreignField: "_id",
              as: "highlight",
            },
          },
          {
            $lookup: {
              from: LiveBroadcast.collection.name,
              localField: "relatedItemId",
              foreignField: "_id",
              as: "broadcast",
            },
          },
          {
            $addFields: {
              revenueTournamentId: {
                $switch: {
                  branches: [
                    {
                      case: { $eq: ["$purchaseType", "TOURNAMENT_HOSTING"] },
                      then: "$relatedItemId",
                    },
                    {
                      case: { $eq: ["$purchaseType", "HIGHLIGHT_UNLOCK"] },
                      then: { $arrayElemAt: ["$highlight.tournamentId", 0] },
                    },
                    {
                      case: { $eq: ["$purchaseType", "LIVE_STREAM_UNLOCK"] },
                      then: { $arrayElemAt: ["$broadcast.tournamentId", 0] },
                    },
                  ],
                  default: "$purchaseSnapshot.tournamentId",
                },
              },
            },
          },
          { $match: { revenueTournamentId: { $type: "objectId" } } },
          {
            $group: {
              _id: "$revenueTournamentId",
              purchaseCount: { $sum: 1 },
              grossKES: { $sum: "$amountKES" },
              refundsAndReversalsKES: { $sum: "$financialRefundKES" },
            },
          },
          { $sort: { grossKES: -1 } },
          { $limit: 20 },
          {
            $lookup: {
              from: Tournament.collection.name,
              localField: "_id",
              foreignField: "_id",
              as: "tournament",
            },
          },
          {
            $project: {
              _id: 0,
              tournamentId: "$_id",
              tournamentName: { $ifNull: [{ $arrayElemAt: ["$tournament.name", 0] }, "Unavailable tournament"] },
              purchaseCount: 1,
              grossKES: 1,
              refundsAndReversalsKES: 1,
            },
          },
        ]),
        Payment.aggregate([
          { $match: paidMatch() },
          {
            $group: {
              _id: {
                $ifNull: [
                  "$customerId",
                  { $ifNull: ["$guestAccessHash", "$paymentReference"] },
                ],
              },
            },
          },
          { $count: "count" },
        ]),
        topPurchases("HIGHLIGHT_UNLOCK", Highlight, "youtubeTitle"),
        topPurchases("LIVE_STREAM_UNLOCK", LiveBroadcast, "title"),
        topViewed("highlight", Highlight, "youtubeTitle"),
        topViewed("live_broadcast", LiveBroadcast, "title"),
        PlatformSetting.findOne({ key: "platform" })
          .select("values.customPurchaseTypeLabels")
          .lean(),
      ]);

    const totals = totalsRows[0] || {
      grossKES: 0,
      refundsAndReversalsKES: 0,
      providerFeesKES: 0,
      paidCount: 0,
      providerFeeCount: 0,
      grossTodayKES: 0,
      grossThisWeekKES: 0,
      grossThisMonthKES: 0,
    };
    const statusCounts = Object.fromEntries(
      ["successful", "pending", "failed", "cancelled", "expired", "partially_refunded", "refunded", "reversed"]
        .map((status) => [status, { count: 0, amountKES: 0 }])
    );
    for (const row of statusRows) {
      statusCounts[row._id] = { count: row.count, amountKES: row.amountKES };
    }

    return NextResponse.json({
      generatedAt: now,
      timezone: "Africa/Nairobi",
      summary: {
        grossKES: totals.grossKES,
        refundsAndReversalsKES: totals.refundsAndReversalsKES,
        providerFeesKES: totals.providerFeesKES,
        netCollectionsKES:
          getNetCollectionsKES(totals),
        providerFeesComplete: totals.providerFeeCount === totals.paidCount,
        grossTodayKES: totals.grossTodayKES,
        grossThisWeekKES: totals.grossThisWeekKES,
        grossThisMonthKES: totals.grossThisMonthKES,
        paidTransactions: totals.paidCount,
        payingCustomers: customers[0]?.count || 0,
      },
      statusCounts,
      revenueByPurchaseType: typeRows.map((row) => ({
        purchaseType: row._id,
        purchaseCount: row.purchaseCount,
        grossKES: row.grossKES,
        refundsAndReversalsKES: row.refundsAndReversalsKES,
        providerFeesKES: row.providerFeesKES,
        netCollectionsKES: getNetCollectionsKES({
          grossKES: row.grossKES,
          refundsAndReversalsKES: row.refundsAndReversalsKES,
          providerFeesKES: row.providerFeesKES,
          paidCount: row.purchaseCount,
          providerFeeCount: row.providerFeeCount,
        }),
      })),
      revenueByTournament: tournamentRows,
      mostViewedHighlights: mergeContentRankings(mostViewedHighlights, highlights),
      mostViewedBroadcasts: mergeContentRankings(mostViewedBroadcasts, broadcasts),
      purchaseTypeLabels: purchaseTypeLabels(
        platformSettings?.values?.customPurchaseTypeLabels
      ),
      viewCountNote: "Unique viewers are counted once per account or guest identity when the server grants playback. These are platform playback authorizations, not provider-reported total play counts.",
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
