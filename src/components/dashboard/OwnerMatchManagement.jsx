"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { CalendarDays, ClipboardList, Trophy } from "lucide-react";

const views = [
  { id: "today", label: "Today's matches" },
  { id: "upcoming", label: "Upcoming matches" },
  { id: "previous", label: "Previous matches" },
];

export default function OwnerMatchManagement() {
  const [view, setView] = useState("today");
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const generation = useRef(0);

  const load = useCallback(async (cursor = null) => {
    const requestGeneration = generation.current;
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ view });
      if (cursor) params.set("cursor", JSON.stringify(cursor));
      const response = await fetch(`/api/owner/matches?${params}`, { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Matches could not be loaded.");
      if (requestGeneration !== generation.current) return;
      setData((current) => cursor && current
        ? { ...result, matches: [...current.matches, ...result.matches] }
        : result);
    } catch (loadError) {
      if (requestGeneration === generation.current) setError(loadError.message);
    } finally {
      if (requestGeneration === generation.current) setLoading(false);
    }
  }, [view]);

  useEffect(() => {
    generation.current += 1;
    let active = true;
    const controller = new AbortController();
    async function initialLoad() {
      setLoading(true);
      setError("");
      setData(null);
      try {
        const response = await fetch(`/api/owner/matches?view=${view}`, { cache: "no-store", signal: controller.signal });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Matches could not be loaded.");
        if (active) setData(result);
      } catch (loadError) {
        if (active && loadError.name !== "AbortError") setError(loadError.message);
      } finally {
        if (active) setLoading(false);
      }
    }
    initialLoad();
    return () => { active = false; generation.current += 1; controller.abort(); };
  }, [view]);

  return (
    <section className="space-y-5">
      <header className="rounded-xl border border-primary/20 bg-gradient-to-r from-primary/15 via-card to-card p-5">
        <p className="text-xs font-bold uppercase tracking-widest text-primary">System owner workspace</p>
        <h1 className="mt-2 text-2xl font-bold">Match management</h1>
        <p className="mt-1 text-sm text-muted-foreground">Manage matches across all tournaments and organisers, including standalone matches.</p>
      </header>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex items-center gap-3 rounded-xl border bg-card p-4"><Trophy className="text-primary" aria-hidden="true" /><div><p className="text-xl font-bold">{data?.tournamentTotal ?? "—"}</p><p className="text-sm text-muted-foreground">Platform tournaments</p></div></div>
        <div className="flex items-center gap-3 rounded-xl border bg-card p-4"><CalendarDays className="text-primary" aria-hidden="true" /><div><p className="text-xl font-bold">{data?.total ?? "—"}</p><p className="text-sm text-muted-foreground">{views.find((item) => item.id === view).label}</p></div></div>
      </div>
      <nav aria-label="Match management views" className="flex flex-wrap gap-2">
        {views.map((item) => <button key={item.id} type="button" onClick={() => setView(item.id)} aria-pressed={view === item.id} className={`rounded-lg px-4 py-2 text-sm font-semibold ${view === item.id ? "bg-primary text-primary-foreground" : "border bg-card hover:bg-secondary"}`}>{item.label}</button>)}
      </nav>
      {error && <p role="alert" className="rounded-lg border border-destructive/40 p-3 text-sm text-destructive">{error}</p>}
      <section className="overflow-hidden rounded-xl border bg-card">
        <div className="flex items-center justify-between gap-3 border-b p-4">
          <h2 className="flex items-center gap-2 font-semibold"><ClipboardList className="size-5 text-primary" aria-hidden="true" />{views.find((item) => item.id === view).label}</h2>
          <button type="button" disabled={loading} onClick={() => load()} className="rounded border px-3 py-1.5 text-sm disabled:opacity-50">Refresh</button>
        </div>
        {loading && !data ? <p role="status" className="p-4 text-sm text-muted-foreground">Loading matches…</p> : data?.matches.length ? (
          <ul className="divide-y">
            {data.matches.map((match) => (
              <li key={`${match.kind}-${match._id}`} className="flex flex-wrap items-center justify-between gap-3 p-4">
                <div className="min-w-0">
                  <p className="break-words font-semibold">{match.homeTeamId?.teamName || "Home team"} <span className="tabular-nums">{match.homeScore} – {match.awayScore}</span> {match.awayTeamId?.teamName || "TBD"}</p>
                  <p className="mt-1 text-sm text-muted-foreground">{match.kind === "tournament" ? match.tournamentId?.name || "Tournament unavailable" : "Standalone match"} · {match.organizationId?.name || match.createdBy?.name || "Organisation unavailable"}{match.kind === "tournament" && match.tournamentId?.createdBy?.name ? ` · ${match.tournamentId.createdBy.name}` : ""}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{match.kickoffAt ? new Date(match.kickoffAt).toLocaleString() : "Kickoff not scheduled"} · {match.status.replaceAll("_", " ")}{match.venue ? ` · ${match.venue}` : ""}</p>
                </div>
                <Link href={match.kind === "tournament" ? `/matches/${match._id}/control` : `/owner/standalone-matches?match=${match._id}#matches`} className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground">Manage match</Link>
              </li>
            ))}
          </ul>
        ) : !loading && !error ? <p className="p-4 text-sm text-muted-foreground">No matches in this view.</p> : null}
        {data?.nextCursor && <div className="border-t p-4"><button type="button" disabled={loading} onClick={() => load(data.nextCursor)} className="rounded border px-4 py-2 text-sm disabled:opacity-50">{loading ? "Loading…" : "Load more"}</button></div>}
      </section>
    </section>
  );
}
