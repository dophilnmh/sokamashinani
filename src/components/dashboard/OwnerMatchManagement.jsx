"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { CalendarDays, ChevronRight, Clock3, History, Radio, RefreshCw, Shield, Trophy } from "lucide-react";
import { loadInitialOwnerMatches, loadOwnerMatchView, mergeUpdatedOwnerMatch, refreshOwnerMatchPages } from "@/app/lib/owner-match-list.mjs";
import { MatchControlDashboard } from "@/components/dashboard/MatchDashboards";
import StandaloneMatchManagement from "@/components/dashboard/StandaloneMatchManagement";
import { FootballIcon } from "@/components/dashboard/MatchIcons";
import MatchStatus, { useMatchNow } from "@/components/MatchStatus";

const views = [
  { id: "upcoming", label: "Upcoming Matches", icon: CalendarDays },
  { id: "today", label: "Today's Matches", icon: Radio },
  { id: "previous", label: "Previous Matches", icon: History },
];

function matchKey(match) {
  return `${match.kind}-${match._id}`;
}

function formatKickoff(value) {
  if (!value) return "Kickoff not scheduled";
  return new Intl.DateTimeFormat("en-KE", {
    timeZone: "Africa/Nairobi",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value)) + " EAT";
}

function TeamBadge({ team }) {
  const [failedLogo, setFailedLogo] = useState("");
  const initials = (team?.teamName || "Team").split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
  if (team?.logoUrl && failedLogo !== team.logoUrl) {
    return <Image src={team.logoUrl} alt="" width={40} height={40} className="size-10 shrink-0 object-contain" onError={() => setFailedLogo(team.logoUrl)} />;
  }
  return <span aria-hidden="true" className="relative flex size-10 shrink-0 items-center justify-center">
    <Shield className="absolute size-10 fill-emerald-800 text-emerald-400" />
    <span className="relative text-[10px] font-bold text-white">{initials}</span>
  </span>;
}

export default function OwnerMatchManagement() {
  const now = useMatchNow();
  const [view, setView] = useState("today");
  const [data, setData] = useState(null);
  const [selectedKey, setSelectedKey] = useState("");
  const [loading, setLoading] = useState(true);
  const [initialized, setInitialized] = useState(false);
  const [error, setError] = useState("");
  const generation = useRef(0);
  const revision = useRef(0);
  const pendingRequest = useRef(null);

  const load = useCallback(async (requestedView, cursor = null) => {
    pendingRequest.current?.abort();
    const controller = new AbortController();
    pendingRequest.current = controller;
    const requestGeneration = ++generation.current;
    setLoading(true);
    setError("");
    try {
      const result = await loadOwnerMatchView(requestedView, { cursor, signal: controller.signal });
      if (requestGeneration !== generation.current) return;
      setData((current) => cursor && current
        ? { ...result, matches: [...current.matches, ...result.matches] }
        : result);
    } catch (loadError) {
      if (requestGeneration === generation.current && loadError.name !== "AbortError") setError(loadError.message);
    } finally {
      if (requestGeneration === generation.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const requestGeneration = ++generation.current;
    let active = true;
    const controller = new AbortController();
    async function initialLoad() {
      try {
        const result = await loadInitialOwnerMatches({ signal: controller.signal });
        if (active && requestGeneration === generation.current) {
          setView(result.view);
          setData(result.data);
        }
      } catch (loadError) {
        if (active && requestGeneration === generation.current && loadError.name !== "AbortError") setError(loadError.message);
      } finally {
        if (active && requestGeneration === generation.current) {
          setLoading(false);
          setInitialized(true);
        }
      }
    }
    initialLoad();
    return () => { active = false; generation.current += 1; controller.abort(); pendingRequest.current?.abort(); };
  }, []);

  useEffect(() => {
    if (!initialized || loading) return undefined;
    let active = true;
    let polling = false;
    const controller = new AbortController();
    const loadedCount = data?.matches.length || 0;
    async function refreshVisibleMatches() {
      if (polling || document.hidden) return;
      polling = true;
      const requestGeneration = generation.current;
      const requestRevision = revision.current;
      try {
        const result = await refreshOwnerMatchPages(view, loadedCount, { signal: controller.signal });
        if (active && requestGeneration === generation.current && requestRevision === revision.current) {
          setData(result);
          setError("");
        }
      } catch (loadError) {
        if (active && requestGeneration === generation.current && loadError.name !== "AbortError") setError(loadError.message);
      } finally {
        polling = false;
      }
    }
    const timer = setInterval(refreshVisibleMatches, 20_000);
    return () => { active = false; controller.abort(); clearInterval(timer); };
  }, [initialized, loading, view, data?.matches.length]);

  const selected = data?.matches.find((match) => matchKey(match) === selectedKey) || data?.matches[0];
  const viewLabel = views.find((item) => item.id === view).label;

  function updateMatch(kind, id, updated) {
    revision.current += 1;
    setData((current) => {
      if (!current) return current;
      const exists = current.matches.some((match) => match.kind === kind && match._id === id);
      if (!exists) return current;
      return {
        ...current,
        total: updated ? current.total : Math.max(0, current.total - 1),
        matches: updated
          ? current.matches.map((match) => match.kind === kind && match._id === id ? mergeUpdatedOwnerMatch(match, updated) : match)
          : current.matches.filter((match) => match.kind !== kind || match._id !== id),
      };
    });
  }

  return (
    <section className="space-y-4">
      <header className="flex items-center gap-4 rounded-xl border border-emerald-500/30 bg-gradient-to-r from-emerald-900 via-green-950 to-[#071b18] p-5 text-white sm:p-6">
        <span className="flex size-12 shrink-0 items-center justify-center rounded-full border border-emerald-400/50 bg-emerald-400/10 text-emerald-300"><FootballIcon className="size-8" /></span>
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-emerald-300">System owner workspace</p>
          <h1 className="mt-2 font-sans text-2xl font-black">Livescore Update</h1>
          <p className="mt-1 text-sm text-white/75">Manage matches and events across all tournaments and organisers.</p>
        </div>
      </header>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Livescore match views" className="flex flex-wrap gap-2">
          {views.map(({ id, label, icon: Icon }) => <button key={id} type="button" disabled={!initialized} onClick={() => { setSelectedKey(""); if (id !== view) { setView(id); setData(null); load(id); } }} aria-pressed={view === id} className={`flex items-center gap-2 rounded-lg px-3 py-2.5 text-sm font-bold transition disabled:opacity-50 ${view === id ? "bg-green-600 text-white" : "border border-slate-700 bg-[#101b30] text-slate-200 hover:bg-slate-700"}`}>
            <Icon aria-hidden="true" className="size-4" />{label}{view === id && data && <span className="rounded-full bg-white/15 px-2 text-xs">{data.total}</span>}
          </button>)}
        </nav>
        <button type="button" disabled={loading} onClick={() => load(view)} className="flex items-center gap-2 rounded-lg border px-3 py-2.5 text-sm font-semibold disabled:opacity-50"><RefreshCw aria-hidden="true" className="size-4" />Refresh</button>
      </div>

      {error && <p role="alert" className="rounded-lg border border-destructive/40 p-3 text-sm text-destructive">{error}</p>}
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(280px,0.8fr)_minmax(0,1.4fr)]">
        <section aria-label={viewLabel} className="min-w-0 space-y-2">
          {loading && !data ? <p role="status" className="rounded-xl border bg-card p-4 text-sm text-muted-foreground">Loading matches…</p> : data?.matches.length ? (
            <ul className="space-y-2">
              {data.matches.map((match) => {
                const isSelected = selected && matchKey(selected) === matchKey(match);
                return <li key={matchKey(match)}>
                  <button type="button" aria-pressed={isSelected} onClick={() => setSelectedKey(matchKey(match))} className={`w-full rounded-xl border p-3 text-left text-white transition ${isSelected ? "border-green-500 bg-emerald-950 ring-1 ring-green-500" : "border-slate-700 bg-[#0b1629] hover:border-emerald-500/60"}`}>
                    <div className="flex flex-wrap items-center justify-between gap-2"><MatchStatus match={match} now={now} className="text-[10px] font-bold tabular-nums" /><span className="text-xs text-slate-300">{match.kind === "tournament" ? match.tournamentId?.name || "Tournament unavailable" : "Standalone match"}</span></div>
                    <div className="mt-3 flex items-center gap-2"><TeamBadge team={match.homeTeamId} /><span className="min-w-0 flex-1 break-words text-sm font-semibold">{match.homeTeamId?.teamName || "Home team"}</span><span className="shrink-0 text-lg font-bold tabular-nums">{match.homeScore} – {match.awayScore}</span><span className="min-w-0 flex-1 break-words text-right text-sm font-semibold">{match.awayTeamId?.teamName || "TBD"}</span><TeamBadge team={match.awayTeamId} /><ChevronRight aria-hidden="true" className="size-4 shrink-0 text-slate-400" /></div>
                    <p className="mt-3 flex items-center gap-1 text-xs text-slate-300"><Clock3 aria-hidden="true" className="size-3" />{formatKickoff(match.kickoffAt)}</p>
                  </button>
                </li>;
              })}
            </ul>
          ) : !loading && !error ? <p className="rounded-xl border bg-card p-4 text-sm text-muted-foreground">No matches in this view.</p> : null}
          {data?.nextCursor && <button type="button" disabled={loading} onClick={() => load(view, data.nextCursor)} className="w-full rounded-lg border px-4 py-2 text-sm disabled:opacity-50">{loading ? "Loading…" : "Load more"}</button>}
        </section>

        {selected ? <section aria-label="Selected match" className="min-w-0 space-y-4 rounded-xl border border-slate-700 bg-[#0b1629] p-4 text-white">
          <div className="flex flex-wrap items-center justify-between gap-2"><div className="flex items-center gap-2"><MatchStatus match={selected} now={now} className="text-xs font-bold tabular-nums" /><span className="text-sm font-semibold">{selected.kind === "tournament" ? selected.tournamentId?.name || "Tournament unavailable" : "Standalone match"}</span></div><span className="text-xs text-slate-400">Match ID: {selected._id}</span></div>
          <div className="flex items-center justify-center gap-3 text-center sm:gap-5"><TeamBadge team={selected.homeTeamId} /><span className="min-w-0 flex-1 break-words text-sm font-semibold">{selected.homeTeamId?.teamName || "Home team"}</span><strong className="rounded-lg border border-green-500 bg-green-950 px-4 py-2 text-2xl tabular-nums">{selected.homeScore} – {selected.awayScore}</strong><span className="min-w-0 flex-1 break-words text-sm font-semibold">{selected.awayTeamId?.teamName || "TBD"}</span><TeamBadge team={selected.awayTeamId} /></div>
          <p className="text-center text-xs text-slate-300">{formatKickoff(selected.kickoffAt)}{selected.venue ? ` · ${selected.venue}` : ""}</p>
          <p className="flex items-center gap-2 text-xs text-slate-300"><Trophy aria-hidden="true" className="size-4" />{selected.organizationId?.name || selected.createdBy?.name || "Organisation unavailable"}{selected.kind === "tournament" && selected.tournamentId?.createdBy?.name ? ` · ${selected.tournamentId.createdBy.name}` : ""}</p>
          <p className="rounded-lg border border-amber-400/30 bg-amber-400/10 p-3 text-xs leading-5 text-amber-100">Scores follow recorded goals. Tournament event deletion and some post-FT corrections are not available; corrections may require result reapproval and are blocked after a bracket advances. Standalone substitutions are not supported.</p>
          <Link href="/owner/audit" className="inline-flex text-xs font-semibold text-emerald-300 underline underline-offset-4">View platform audit activity</Link>
          {selected.kind === "tournament"
            ? <MatchControlDashboard key={matchKey(selected)} matchId={selected._id} embedded onUpdated={(id, updated) => updateMatch("tournament", id, updated)} />
            : <StandaloneMatchManagement key={matchKey(selected)} matchId={selected._id} compact onUpdated={(id, updated) => updateMatch("standalone", id, updated)} />}
        </section> : <p className="rounded-xl border bg-card p-6 text-sm text-muted-foreground">Select a match to view its controls.</p>}
      </div>
    </section>
  );
}
