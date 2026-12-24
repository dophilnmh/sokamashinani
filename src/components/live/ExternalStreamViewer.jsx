"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import PublicStreamPlayer from "@/components/live/PublicStreamPlayer";

export default function ExternalStreamViewer({ broadcastId }) {
  const [broadcast, setBroadcast] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    let timer;
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch(`/api/public/live-streams/${broadcastId}`, { cache: "no-store", signal: controller.signal });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Broadcast unavailable.");
        if (active) { setBroadcast(data.broadcast); setError(""); }
      } catch (loadError) {
        if (active && loadError.name !== "AbortError") { setBroadcast(null); setError(loadError.message); }
      } finally {
        if (active) timer = setTimeout(load, 60_000);
      }
    }
    load();
    return () => { active = false; controller.abort(); clearTimeout(timer); };
  }, [broadcastId]);
  return <main className="mx-auto max-w-5xl space-y-4 p-6">
    <Link href="/live" className="text-sm text-primary underline">Back to live streams</Link>
    {error ? <p role="alert" className="text-destructive">{error}</p> : !broadcast ? <p role="status">Loading broadcast…</p> : <>
      <h1 className="text-2xl font-bold">{broadcast.title}</h1>
      <p className="text-sm text-muted-foreground">{broadcast.match?.homeTeam?.teamName} vs {broadcast.match?.awayTeam?.teamName} · {broadcast.match?.tournament?.name || "Standalone match"}</p>
      <PublicStreamPlayer key={broadcast.id} stream={broadcast} />
    </>}
  </main>;
}
