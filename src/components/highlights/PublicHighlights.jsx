"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

function formatDuration(seconds) {
  const minutes = Math.floor(seconds / 60);
  const remaining = seconds % 60;
  return `${minutes}:${String(remaining).padStart(2, "0")}`;
}

export default function PublicHighlights() {
  const [highlights, setHighlights] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [tournamentId, setTournamentId] = useState("");
  const [teamId, setTeamId] = useState("");
  const [matchId, setMatchId] = useState("");

  useEffect(() => {
    fetch("/api/highlights", { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Highlights could not be loaded.");
        setHighlights(result.highlights);
      })
      .catch((requestError) => setError(requestError.message))
      .finally(() => setLoading(false));
  }, []);

  const tournaments = useMemo(
    () => [...new Map(highlights.map((item) => [item.tournament?.id, item.tournament])).values()],
    [highlights]
  );
  const teams = useMemo(
    () => [...new Map(highlights.flatMap((item) => item.teams).map((team) => [team.id, team])).values()],
    [highlights]
  );
  const matches = useMemo(
    () => [...new Map(
      highlights
        .filter((item) => item.match)
        .map((item) => [item.match.id, item.match])
    ).values()],
    [highlights]
  );
  const filtered = highlights.filter((item) =>
    (!tournamentId || String(item.tournament?.id) === tournamentId) &&
    (!teamId || item.teams.some((team) => String(team.id) === teamId)) &&
    (!matchId || String(item.match?.id) === matchId)
  );

  return (
    <section className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <div>
        <p className="text-sm font-semibold uppercase tracking-wide text-primary">Sokamashinani video library</p>
        <h1 className="mt-2 text-3xl font-bold">Match highlights</h1>
        <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
          Watch approved tournament highlights here. Paid videos include a limited preview; unlock access with M-Pesa.
        </p>
      </div>

      <div className="grid gap-3 rounded-xl border bg-card p-4 sm:grid-cols-3">
        <label className="space-y-1 text-sm">
          <span>Tournament</span>
          <select value={tournamentId} onChange={(event) => setTournamentId(event.target.value)} className="w-full rounded-md border bg-background px-3 py-2">
            <option value="">All tournaments</option>
            {tournaments.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>
        <label className="space-y-1 text-sm">
          <span>Team</span>
          <select value={teamId} onChange={(event) => setTeamId(event.target.value)} className="w-full rounded-md border bg-background px-3 py-2">
            <option value="">All teams</option>
            {teams.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}
          </select>
        </label>
        <label className="space-y-1 text-sm">
          <span>Match</span>
          <select value={matchId} onChange={(event) => setMatchId(event.target.value)} className="w-full rounded-md border bg-background px-3 py-2">
            <option value="">All matches</option>
            {matches.map((item) => (
              <option key={item.match.id} value={item.match.id}>
                {item.match.homeTeam?.teamName || "Match"} vs {item.match.awayTeam?.teamName || "TBD"}
              </option>
            ))}
          </select>
        </label>
      </div>

      {error && <p role="alert" className="rounded-lg border border-destructive/30 p-4 text-sm text-destructive">{error}</p>}
      {loading && <p className="text-sm text-muted-foreground">Loading highlights…</p>}
      {!loading && !error && !filtered.length && (
        <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
          No published highlights match those filters yet.
        </p>
      )}
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {filtered.map((highlight) => (
          <Link
            href={`/highlights/${highlight.id}`}
            key={highlight.id}
            className="overflow-hidden rounded-xl border bg-card transition hover:border-primary"
          >
            <div className="relative aspect-video bg-muted">
              <Image src={highlight.thumbnailUrl} alt="" fill sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw" className="object-cover" />
              <span className="absolute bottom-2 right-2 rounded bg-black/80 px-2 py-1 text-xs text-white">{formatDuration(highlight.durationSeconds)}</span>
            </div>
            <div className="space-y-2 p-4">
              <h2 className="line-clamp-2 font-semibold">{highlight.title}</h2>
              <p className="text-xs text-muted-foreground">
                {highlight.tournament?.name || "Tournament"}
                {highlight.teams.length ? ` · ${highlight.teams.map((team) => team.name).join(" vs ")}` : ""}
              </p>
              <p className="text-sm font-semibold text-primary">
                {highlight.priceKES === 0 ? "Free" : `KES ${highlight.priceKES}`}
              </p>
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}
