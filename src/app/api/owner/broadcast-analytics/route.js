import { NextResponse } from "next/server";
import { ApiError, apiErrorResponse } from "@/app/lib/api";
import { requirePermission } from "@/app/lib/authz";
import { USER_ROLES } from "@/app/lib/roles";
import YouTubeBroadcast from "@/app/models/YouTubeBroadcast";
import LiveBroadcast from "@/app/models/LiveBroadcast";
import WebsiteViewingSession from "@/app/models/WebsiteViewingSession";
import AuditLog from "@/app/models/AuditLog";
import Tournament from "@/app/models/Tournament";
import "@/app/models/User";

export async function GET() {
  try {
    const user = await requirePermission("media:manage");
    if (user.role !== USER_ROLES.SYSTEM_OWNER) throw new ApiError(403, "Only the system owner can view platform analytics.");
    const now = Date.now();
    const [external, mux, websiteSessions, activeWebsiteSessions, dailySessions, logs] = await Promise.all([
      YouTubeBroadcast.aggregate([{ $group: {
        _id: {
          tournamentId: "$tournamentId", provider: "$provider", approvalStatus: "$approvalStatus",
          published: "$published", availability: "$availability",
          removed: { $ne: [{ $ifNull: ["$removedAt", null] }, null] },
          ended: { $ne: [{ $ifNull: ["$endedAt", null] }, null] },
        },
        count: { $sum: 1 },
      } }]),
      LiveBroadcast.aggregate([{ $group: {
        _id: { tournamentId: "$tournamentId", status: "$status" },
        count: { $sum: 1 },
        sampleCount: { $sum: { $cond: [{ $and: [{ $eq: ["$status", "live"] }, { $ne: [{ $ifNull: ["$lastViewerSampleAt", null] }, null] }] }, 1, 0] } },
        sampleViewers: { $sum: { $cond: [{ $and: [{ $eq: ["$status", "live"] }, { $ne: [{ $ifNull: ["$lastViewerSampleAt", null] }, null] }] }, "$currentViewers", 0] } },
        oldestSample: { $min: "$lastViewerSampleAt" },
      } }]),
      WebsiteViewingSession.countDocuments({ lastSeenAt: { $gte: new Date(now - 30 * 24 * 60 * 60 * 1000) } }),
      WebsiteViewingSession.countDocuments({ lastSeenAt: { $gte: new Date(now - 10 * 60 * 1000) } }),
      WebsiteViewingSession.aggregate([
        { $match: { createdAt: { $gte: new Date(now - 7 * 24 * 60 * 60 * 1000) } } },
        { $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt", timezone: "Africa/Nairobi" } }, sessions: { $sum: 1 } } },
        { $sort: { _id: 1 } },
      ]),
      AuditLog.find({ resourceType: { $in: ["youtube_broadcast", "live_broadcast"] } }).sort({ createdAt: -1 }).limit(50).populate("actorId", "name").lean(),
    ]);
    const tournamentIds = [...new Set([...external, ...mux].map((item) => item._id.tournamentId?.toString()).filter(Boolean))];
    const tournaments = await Tournament.find({ _id: { $in: tournamentIds } }).select("name").lean();
    const names = new Map(tournaments.map((item) => [String(item._id), item.name]));
    const byTournament = new Map();
    const counts = { total: 0, pending: 0, live: 0, upcoming: 0, completed: 0, youtube: 0, facebook: 0 };
    function add(group, categories) {
      const key = group._id.tournamentId?.toString() || "standalone";
      if (!byTournament.has(key)) byTournament.set(key, { name: key === "standalone" ? "Standalone matches" : names.get(key) || "Unavailable tournament", total: 0, pending: 0, live: 0, upcoming: 0, completed: 0 });
      const row = byTournament.get(key);
      counts.total += group.count;
      row.total += group.count;
      for (const category of categories) { counts[category] += group.count; row[category] += group.count; }
    }
    for (const group of external) {
      const item = group._id;
      counts[item.provider === "facebook" ? "facebook" : "youtube"] += group.count;
      const categories = [];
      if (item.ended || item.availability === "ended") categories.push("completed");
      if (!item.removed && item.approvalStatus === "submitted") categories.push("pending");
      if (!item.removed && !item.ended && item.approvalStatus === "approved" && item.published && ["live", "upcoming"].includes(item.availability)) categories.push(item.availability);
      add(group, categories);
    }
    for (const group of mux) {
      const category = group._id.status === "ended" ? "completed" : group._id.status === "live" ? "live" : ["scheduled", "preparing"].includes(group._id.status) ? "upcoming" : null;
      add(group, category ? [category] : []);
    }
    const samples = mux.filter((item) => item.sampleCount);
    const sampleCount = samples.reduce((sum, item) => sum + item.sampleCount, 0);
    return NextResponse.json({
      counts, websiteSessions, activeWebsiteSessions, dailySessions,
      muxViewers: sampleCount ? samples.reduce((sum, item) => sum + item.sampleViewers, 0) : null,
      muxSampleCount: sampleCount,
      muxLiveCount: mux.filter((item) => item._id.status === "live").reduce((sum, item) => sum + item.count, 0),
      muxSampledAt: sampleCount ? samples.map((item) => item.oldestSample).filter(Boolean).sort((a, b) => a - b)[0] : null,
      tournaments: [...byTournament.values()].sort((a, b) => a.name.localeCompare(b.name)), logs,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
