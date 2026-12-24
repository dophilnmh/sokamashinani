"use client";

import Image from "next/image";
import Link from "next/link";
import { Play, Tv } from "lucide-react";
import { useEffect, useState } from "react";
import PublicStreamPlayer from "@/components/live/PublicStreamPlayer";
import MatchStatus, { useMatchNow } from "@/components/MatchStatus";

function StreamDetails({ stream, now, receivedAt }) {
  const { match } = stream;
  return <>
    <div className="flex items-center justify-between gap-3 text-xs font-semibold uppercase tracking-wide">
      <span className={stream.status === "live" ? "text-red-400" : "text-emerald-400"}>{stream.status === "live" ? "● Live" : stream.status === "processing" ? "Processing" : "Replay"}</span>
      <span className="rounded bg-white/10 px-2 py-1 text-white">{stream.accessType === "free" ? "Free" : "Premium"}</span>
    </div>
    <h3 className="font-semibold text-white">{stream.title}</h3>
    <div className="flex items-center gap-2 text-sm text-white/90">
      {match.homeTeam?.logoUrl && <Image src={match.homeTeam.logoUrl} alt="" width={24} height={24} unoptimized className="h-6 w-6 object-contain" />}
      <span>{match.homeTeam?.teamName || "Home"}</span>
      <strong className="whitespace-nowrap">{match.homeScore ?? "–"} - {match.awayScore ?? "–"}</strong>
      <span>{match.awayTeam?.teamName || "Away"}</span>
      {match.awayTeam?.logoUrl && <Image src={match.awayTeam.logoUrl} alt="" width={24} height={24} unoptimized className="h-6 w-6 object-contain" />}
    </div>
    <p className="text-sm text-white/65">{match.tournament?.name || "Standalone match"}{match.venue ? ` · ${match.venue}` : ""}{match.kickoffAt ? ` · ${new Date(match.kickoffAt).toLocaleDateString()}` : ""}</p>
    {stream.status === "live" && <MatchStatus match={match} now={now} receivedAt={receivedAt} standalone={match.kind === "standalone"} className="text-sm" />}
    {stream.statusUnverified && <p className="text-xs text-white/60">Facebook status reported by broadcaster; not independently verified.</p>}
  </>;
}

function StreamCard({ stream, now, receivedAt }) {
  const href = stream.provider === "mux" ? `/live/${stream.id}` : `/live/external/${stream.id}`;
  return <article className="overflow-hidden rounded-xl border border-white/10 bg-slate-900 shadow-lg transition hover:border-emerald-600">
    <div className="relative aspect-video bg-slate-800">
      <Image src={stream.thumbnailUrl || "/assets/matchday-stadium.svg"} alt="" fill unoptimized className="object-cover" />
      <span className="absolute inset-0 flex items-center justify-center bg-black/20"><Play className="h-12 w-12 rounded-full bg-black/60 p-3 text-white" /></span>
    </div>
    <div className="space-y-3 p-4">
      <StreamDetails stream={stream} now={now} receivedAt={receivedAt} />
      {stream.status === "processing" ? <span className="inline-block text-sm text-white/60">Processing</span> : <Link href={href} className="inline-flex rounded bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-500">{stream.status === "live" ? "Watch Live" : "Watch Replay"}</Link>}
    </div>
  </article>;
}

export default function LiveBroadcastsPage() {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [receivedAt, setReceivedAt] = useState(0);
  const now = useMatchNow();
  useEffect(() => {
    let active = true;
    let timer;
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch("/api/public/live-streams", { cache: "no-store", signal: controller.signal });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Could not load live streams.");
        if (active) { setData(result); setReceivedAt(Date.now()); setError(""); }
      } catch (requestError) {
        if (active && requestError.name !== "AbortError") { setData(null); setError(requestError.message); }
      } finally {
        if (active) timer = setTimeout(load, 30_000);
      }
    }
    load();
    return () => { active = false; clearTimeout(timer); controller.abort(); };
  }, []);
  const featured = data?.live[0];
  return <main className="mx-auto max-w-5xl space-y-6 p-6">
    <h1 className="text-3xl font-bold">Live sports</h1>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {!data && !error && <p role="status" className="text-muted-foreground">Loading streams…</p>}
    {data && <>
      {data.verificationUnavailable && <p role="alert" className="rounded border border-amber-500 p-3 text-sm">Some YouTube broadcasts could not be verified. Please try again later.</p>}
      {featured ? <section className="space-y-4 rounded-xl bg-slate-950 p-4 text-white sm:p-6">
        <h2 className="text-xl font-bold">Live now</h2>
        {featured.provider === "mux" && featured.accessType !== "free"
          ? <div className="flex aspect-video items-center justify-center rounded-lg bg-black p-6 text-center text-white/80">Premium stream. Select Watch Live to view your access options.</div>
          : <PublicStreamPlayer key={`${featured.provider}:${featured.id}`} stream={featured} />}
        <StreamDetails stream={featured} now={now} receivedAt={receivedAt} />
        <Link href={featured.provider === "mux" ? `/live/${featured.id}` : `/live/external/${featured.id}`} className="inline-block rounded bg-emerald-600 px-4 py-2 text-sm font-semibold hover:bg-emerald-500">Watch Live</Link>
      </section> : !data.verificationUnavailable && <section className="relative overflow-hidden rounded-xl bg-slate-950 text-white">
        <Image src="/assets/matchday-stadium.svg" alt="" fill className="object-cover opacity-30" />
        <div className="relative flex min-h-56 flex-col items-start justify-center gap-3 bg-gradient-to-r from-slate-950 via-slate-950/85 to-emerald-950/50 p-7 sm:p-10">
          <Tv className="h-9 w-9 text-emerald-400" />
          <h2 className="text-2xl font-bold">NO LIVE STREAM RIGHT NOW</h2>
          <p className="max-w-xl text-sm text-white/75">There are currently no matches being broadcast. Check out our previous streams and catch up on the action.</p>
        </div>
      </section>}
      {data.live.length > 1 && <section className="space-y-3"><h2 className="text-xl font-bold">More live streams</h2><div className="grid gap-4 md:grid-cols-2">{data.live.slice(1).map((stream) => <StreamCard key={`${stream.provider}:${stream.id}`} stream={stream} now={now} receivedAt={receivedAt} />)}</div></section>}
      <section className="space-y-3">
        <h2 className="text-xl font-bold">Previous Streams</h2>
        {data.previous.length ? <div className="grid gap-4 md:grid-cols-2">{data.previous.map((stream) => <StreamCard key={stream.id} stream={stream} now={now} receivedAt={receivedAt} />)}</div> : <p className="text-sm text-muted-foreground">{data.verificationUnavailable ? "Previous streams could not be fully verified." : "No previous streams available yet."}</p>}
      </section>
    </>}
  </main>;
}
