import { ApiError } from "@/app/lib/api";
import { PUBLIC_TOURNAMENT, publicYouTubeBroadcast } from "@/app/lib/youtube-broadcast";
import { getPublicMatchState } from "@/app/lib/public-match";
import Match from "@/app/models/Match";
import StandaloneMatch from "@/app/models/StandaloneMatch";
import Tournament from "@/app/models/Tournament";
import YouTubeBroadcast from "@/app/models/YouTubeBroadcast";
import LiveBroadcast from "@/app/models/LiveBroadcast";
import MediaApplication from "@/app/models/MediaApplication";
import MediaTournamentAuthorization from "@/app/models/MediaTournamentAuthorization";
import "@/app/models/Team";
import "@/app/models/StandaloneTeam";
import { USER_ROLES } from "@/app/lib/roles";
import { standaloneClock } from "@/app/lib/standalone-matches.mjs";

async function publicMatchFor(broadcast) {
  if (broadcast.standaloneMatchId) {
    if (broadcast.submittedRole !== USER_ROLES.SYSTEM_OWNER) return null;
    const match = await StandaloneMatch.findById(broadcast.standaloneMatchId)
      .select("homeTeamId awayTeamId homeScore awayScore venue kickoffAt completedAt halfMinutes breakMinutes firstHalfAdded secondHalfAdded")
      .populate("homeTeamId", "teamName logoUrl").populate("awayTeamId", "teamName logoUrl").lean();
    return match ? {
      _id: match._id, kind: "standalone", homeTeam: match.homeTeamId, awayTeam: match.awayTeamId,
      homeScore: match.homeScore, awayScore: match.awayScore, venue: match.venue, kickoffAt: match.kickoffAt,
      completedAt: match.completedAt, halfMinutes: match.halfMinutes, breakMinutes: match.breakMinutes,
      firstHalfAdded: match.firstHalfAdded, secondHalfAdded: match.secondHalfAdded,
      ...standaloneClock(match),
    } : null;
  }
  const match = await Match.findOne({ _id: broadcast.matchId, tournamentId: broadcast.tournamentId, published: true }).select("_id").lean();
  if (!match || !await Tournament.exists({ _id: broadcast.tournamentId, ...PUBLIC_TOURNAMENT })) return null;
  const state = await getPublicMatchState(match._id, { includeEvents: false });
  return { ...state.match, kind: "tournament", tournament: state.tournament };
}

export async function publicExternalStream(broadcast) {
  if (!broadcast || broadcast.approvalStatus !== "approved" || !broadcast.published || broadcast.removedAt) return null;
  const match = await publicMatchFor(broadcast);
  if (!match) return null;
  const details = await publicYouTubeBroadcast({ _id: broadcast._id });
  if (!details) return null;
  return {
    id: String(broadcast._id), provider: details.provider, title: details.title,
    description: details.description, status: details.status, statusUnverified: details.statusUnverified,
    youtubeVideoId: details.youtubeVideoId, facebookUrl: details.facebookUrl,
    thumbnailUrl: broadcast.thumbnailUrl || (details.provider === "youtube" && broadcast.youtubeVideoId
      ? `https://i.ytimg.com/vi/${broadcast.youtubeVideoId}/hqdefault.jpg` : ""),
    accessType: "free", match,
  };
}

export async function publicLiveStreams() {
  const [external, mux] = await Promise.all([
    YouTubeBroadcast.find({ approvalStatus: "approved", published: true, removedAt: null }).sort({ createdAt: -1 }).lean(),
    LiveBroadcast.find({ status: "live" }).sort({ scheduledStartAt: -1 }).lean(),
  ]);
  const live = [];
  const previous = [];
  let verificationUnavailable = false;
  for (let offset = 0; offset < external.length; offset += 5) {
    const results = await Promise.all(external.slice(offset, offset + 5).map(async (broadcast) => {
      try {
        return await publicExternalStream(broadcast);
      } catch (error) {
        if (!(error instanceof ApiError) || ![502, 503].includes(error.status)) throw error;
        verificationUnavailable = true;
        console.error("Public broadcast status unavailable:", error.message);
        return null;
      }
    }));
    for (const stream of results.filter(Boolean)) {
      if (stream.status === "live") live.push(stream);
      if (["ended", "processing"].includes(stream.status)) previous.push(stream);
    }
  }
  for (const broadcast of mux) {
    const match = await publicMatchFor(broadcast);
    if (!match || !await Tournament.exists({ _id: broadcast.tournamentId, ...PUBLIC_TOURNAMENT, status: { $in: ["approved", "active", "published"] } })) continue;
    if (!broadcast.platformOwnerStream) {
      const [approved, authorization] = await Promise.all([
        MediaApplication.exists({ userId: broadcast.broadcasterId, status: "approved" }),
        MediaTournamentAuthorization.exists({ tournamentId: broadcast.tournamentId, broadcasterId: broadcast.broadcasterId, revokedAt: null }),
      ]);
      if (!approved || !authorization) continue;
    }
    live.push({
      id: String(broadcast._id), provider: "mux", title: broadcast.title, description: broadcast.description,
      status: "live", accessType: broadcast.accessType, thumbnailUrl: broadcast.thumbnailUrl || "", match,
    });
  }
  return { live, previous, verificationUnavailable };
}
