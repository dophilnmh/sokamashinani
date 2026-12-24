"use client";

import { useCallback, useState } from "react";
import LiveBroadcastViewer from "@/components/live/LiveBroadcastViewer";
import YouTubePlayer from "@/components/highlights/YouTubePlayer";
import { facebookEmbedUrl } from "@/app/lib/facebook-live.mjs";

export default function PublicStreamPlayer({ stream }) {
  const [unavailable, setUnavailable] = useState(false);
  const reportUnavailable = useCallback(() => setUnavailable(true), []);
  if (stream.provider === "mux") return <LiveBroadcastViewer broadcastId={stream.id} />;
  if (stream.status === "processing") return <p role="status" className="rounded-lg border p-6 text-sm">This recording is processing.</p>;
  if (stream.status === "upcoming") return <p role="status" className="rounded-lg border p-6 text-sm">This broadcast is upcoming.</p>;
  return <div className="space-y-2">
    {stream.statusUnverified && <p className="text-sm text-white/70">Facebook availability is reported by the broadcaster and has not been independently verified.</p>}
    {stream.provider === "facebook"
      ? <iframe className="aspect-video w-full rounded-lg bg-black" src={facebookEmbedUrl(stream.facebookUrl) || undefined} title={stream.title} allow="encrypted-media; picture-in-picture" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
      : <YouTubePlayer videoId={stream.youtubeVideoId} access="full" onUnavailable={reportUnavailable} />}
    {unavailable && <p role="status" className="text-sm text-white/70">Playback is currently unavailable. Try again later.</p>}
  </div>;
}
