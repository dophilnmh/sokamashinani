"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import YouTubePlayer from "@/components/highlights/YouTubePlayer";

export default function YouTubeMatchBroadcast({ matchId }) {
  const [broadcast, setBroadcast] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [playerError, setPlayerError] = useState("");
  const handlePlayerError = useCallback((message) => setPlayerError(message), []);

  useEffect(() => {
    let active = true;
    let timer;
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch(`/api/public/matches/${matchId}/broadcast`, { cache: "no-store", signal: controller.signal });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Broadcast status could not be checked.");
        if (active) { setBroadcast(data.broadcast); setError(""); }
      } catch (loadError) {
        if (active && loadError.name !== "AbortError") { setBroadcast(null); setError(loadError.message); }
      } finally {
        if (active) { setLoading(false); timer = setTimeout(load, 60_000); }
      }
    }
    load();
    return () => { active = false; controller.abort(); clearTimeout(timer); };
  }, [matchId]);

  return <section className="space-y-3 rounded-xl border p-4">
    <h2 className="text-lg font-semibold">Match broadcast</h2>
    {loading ? <p role="status" className="text-sm text-muted-foreground">Checking broadcast availability…</p>
      : error ? <p role="alert" className="text-sm text-destructive">{error}</p>
        : !broadcast ? <p className="text-sm text-muted-foreground">No approved YouTube broadcast is available for this match. <Link href="/live" className="text-primary underline">Browse other live streams</Link>.</p>
          : <><p className="text-sm font-medium">{broadcast.title} · {broadcast.broadcasterName} · {broadcast.status === "ended" ? "Replay" : broadcast.status}</p>
            {broadcast.status === "upcoming" ? <p className="text-sm text-muted-foreground">This broadcast is upcoming. Check back when it goes live.</p>
              : <YouTubePlayer key={broadcast.youtubeVideoId} videoId={broadcast.youtubeVideoId} access="full" onUnavailable={handlePlayerError} />}
            {playerError && <p role="status" className="text-sm text-muted-foreground">Playback is currently unavailable. Try again later.</p>}
          </>}
  </section>;
}
