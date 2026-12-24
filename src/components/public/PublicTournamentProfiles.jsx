"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { startScoreboardRefresh } from "@/app/lib/public-scoreboard.mjs";

async function loadJson(path, signal) {
  const response = await fetch(path, { cache: "no-store", signal });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "This page could not be loaded.");
  return result;
}

function formatDate(value) {
  if (!value) return "Date to be announced";
  return new Intl.DateTimeFormat("en-KE", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Africa/Nairobi",
  }).format(new Date(value));
}

function DateStatus({ status }) {
  const labels = {
    upcoming: "Upcoming",
    ongoing: "Ongoing",
    finished: "Finished",
  };
  const colors = {
    upcoming: "bg-sky-500/15 text-sky-700",
    ongoing: "bg-emerald-500/15 text-emerald-700",
    finished: "bg-secondary text-muted-foreground",
  };
  return (
    <span className={`rounded-full px-3 py-1 text-xs font-semibold ${colors[status] || colors.upcoming}`}>
      {labels[status] || "Tournament"}
    </span>
  );
}

function MediaFrame({ src, alt, className = "" }) {
  return (
    <div className={`relative overflow-hidden bg-gradient-to-br from-emerald-900 via-emerald-700 to-lime-500 ${className}`}>
      {src ? <Image src={src} alt={alt} fill sizes="(max-width: 768px) 100vw, 50vw" className="object-cover" /> : null}
    </div>
  );
}

export function PublicTournamentsPage() {
  const [tournaments, setTournaments] = useState([]);
  const [counties, setCounties] = useState([]);
  const [county, setCounty] = useState("");
  const [status, setStatus] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    const query = new URLSearchParams();
    if (county) query.set("county", county);
    if (status) query.set("status", status);
    loadJson(`/api/public/tournaments?${query}`)
      .then((result) => {
        if (!active) return;
        setTournaments(result.tournaments);
        setCounties(result.counties);
      })
      .catch((requestError) => {
        if (active) setError(requestError.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [county, status]);

  return (
    <main className="mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-6 lg:px-8">
      <header className="space-y-3">
        <p className="text-sm font-bold uppercase tracking-[0.18em] text-primary">Kenyan grassroots football</p>
        <h1 className="text-3xl font-black tracking-tight sm:text-4xl">Explore tournaments</h1>
        <p className="max-w-2xl text-muted-foreground">
          Find upcoming, ongoing and completed competitions, then browse their teams and player profiles.
        </p>
      </header>

      <section aria-label="Tournament filters" className="grid gap-3 rounded-2xl border bg-card p-4 sm:grid-cols-2">
        <label className="space-y-1 text-sm font-medium">
          <span>County or region</span>
          <select value={county} onChange={(event) => { setCounty(event.target.value); setLoading(true); setError(""); }} className="w-full rounded-lg border bg-background px-3 py-2.5">
            <option value="">All counties</option>
            {counties.map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
        </label>
        <label className="space-y-1 text-sm font-medium">
          <span>Tournament status</span>
          <select value={status} onChange={(event) => { setStatus(event.target.value); setLoading(true); setError(""); }} className="w-full rounded-lg border bg-background px-3 py-2.5">
            <option value="">All statuses</option>
            <option value="upcoming">Upcoming</option>
            <option value="ongoing">Ongoing</option>
            <option value="finished">Finished</option>
          </select>
        </label>
      </section>

      {error && <p role="alert" className="rounded-xl border border-destructive/30 p-4 text-sm text-destructive">{error}</p>}
      {loading && <p className="text-sm text-muted-foreground">Loading tournaments…</p>}
      {!loading && !error && !tournaments.length && (
        <p className="rounded-2xl border border-dashed p-10 text-center text-muted-foreground">
          No public tournaments match these filters.
        </p>
      )}
      <section className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {tournaments.map((tournament) => (
          <Link
            href={`/tournaments/${tournament.id}`}
            key={tournament.id}
            className="group overflow-hidden rounded-2xl border bg-card transition hover:-translate-y-0.5 hover:border-primary/60 hover:shadow-lg"
          >
            <MediaFrame src={tournament.bannerUrl} alt={`${tournament.name} banner`} className="aspect-[16/9]" />
            <div className="space-y-3 p-5">
              <div className="flex items-start justify-between gap-3">
                <h2 className="text-lg font-bold leading-snug group-hover:text-primary">{tournament.name}</h2>
                <DateStatus status={tournament.dateStatus} />
              </div>
              <p className="text-sm text-muted-foreground">
                {[tournament.location, tournament.county].filter(Boolean).join(" · ") || "Location to be announced"}
              </p>
              <p className="text-sm font-medium">
                {formatDate(tournament.startDate)} – {formatDate(tournament.endDate)}
              </p>
              {tournament.description && (
                <p className="line-clamp-2 text-sm text-muted-foreground">{tournament.description}</p>
              )}
              <span className="inline-flex text-sm font-semibold text-primary">View tournament →</span>
            </div>
          </Link>
        ))}
      </section>
    </main>
  );
}

export function PublicTournamentPage({ tournamentId }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    loadJson(`/api/public/tournaments/${encodeURIComponent(tournamentId)}`)
      .then((result) => {
        if (active) setData(result);
      })
      .catch((requestError) => {
        if (active) setError(requestError.message);
      });
    return () => {
      active = false;
    };
  }, [tournamentId]);

  if (error) return <p role="alert" className="mx-auto my-10 max-w-4xl rounded-xl border border-destructive/30 p-5 text-destructive">{error}</p>;
  if (!data) return <p className="mx-auto max-w-7xl px-4 py-10 text-muted-foreground">Loading tournament…</p>;

  const { tournament, teams } = data;
  return (
    <main className="mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-6 lg:px-8">
      <MediaFrame src={tournament.bannerUrl} alt={`${tournament.name} banner`} className="aspect-[21/8] rounded-2xl" />
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-3">
          <DateStatus status={tournament.dateStatus} />
          <h1 className="text-3xl font-black tracking-tight sm:text-4xl">{tournament.name}</h1>
          <p className="text-muted-foreground">
            {[tournament.location, tournament.county].filter(Boolean).join(" · ")}
          </p>
          <p className="text-sm font-medium">{formatDate(tournament.startDate)} – {formatDate(tournament.endDate)}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href={`/tournaments/${tournament.id}/matches`} className="rounded-lg border px-4 py-2 text-sm font-semibold hover:border-primary">Matches & scores</Link>
          <Link href={`/tournaments/${tournament.id}/standings`} className="rounded-lg border px-4 py-2 text-sm font-semibold hover:border-primary">Standings</Link>
        </div>
      </header>
      {tournament.description && <p className="max-w-4xl whitespace-pre-line text-muted-foreground">{tournament.description}</p>}
      <section className="space-y-4">
        <div>
          <h2 className="text-2xl font-bold">Participating teams</h2>
          <p className="mt-1 text-sm text-muted-foreground">Only approved teams and verified player profiles are shown publicly.</p>
        </div>
        {!teams.length && <p className="rounded-xl border border-dashed p-8 text-center text-muted-foreground">No approved teams have been published yet.</p>}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {teams.map((team) => (
            <Link href={`/teams/${team.id}`} key={team.id} className="flex items-center gap-4 rounded-xl border bg-card p-4 transition hover:border-primary/60">
              <div className="relative grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-xl bg-secondary">
                {team.logoUrl ? <Image src={team.logoUrl} alt="" fill sizes="64px" className="object-cover" /> : <span className="text-xl font-black text-primary">{team.name.slice(0, 1)}</span>}
              </div>
              <div className="min-w-0">
                <h3 className="truncate font-bold">{team.name}</h3>
                <p className="text-sm text-muted-foreground">{[team.location, team.county].filter(Boolean).join(" · ")}</p>
                <p className="mt-1 text-xs text-muted-foreground">{team.playerCount} verified players</p>
              </div>
            </Link>
          ))}
        </div>
      </section>
    </main>
  );
}

export function PublicTeamPage({ teamId }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const stop = startScoreboardRefresh(async () => {
      const result = await loadJson(`/api/public/teams/${encodeURIComponent(teamId)}`, controller.signal);
      if (active) { setData(result); setError(""); }
    }, { onError: (requestError) => { if (active && requestError.name !== "AbortError") setError(requestError.message); } });
    return () => { active = false; stop(); controller.abort(); };
  }, [teamId]);

  if (error && !data) return <p role="alert" className="mx-auto my-10 max-w-4xl rounded-xl border border-destructive/30 p-5 text-destructive">{error}</p>;
  if (!data) return <p className="mx-auto max-w-7xl px-4 py-10 text-muted-foreground">Loading team…</p>;

  const { team, tournament, players } = data;
  return (
    <main className="mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-6 lg:px-8">
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Link href={`/tournaments/${tournament.id}`} className="text-sm font-semibold text-primary hover:underline">← {tournament.name}</Link>
      <header className="flex flex-col gap-5 rounded-2xl border bg-card p-6 sm:flex-row sm:items-center">
        <div className="relative grid h-28 w-28 shrink-0 place-items-center overflow-hidden rounded-2xl bg-secondary">
          {team.logoUrl ? <Image src={team.logoUrl} alt={`${team.name} logo`} fill sizes="112px" className="object-cover" /> : <span className="text-4xl font-black text-primary">{team.name.slice(0, 1)}</span>}
        </div>
        <div className="space-y-2">
          <p className="text-sm font-semibold text-primary">{tournament.name}</p>
          <h1 className="text-3xl font-black">{team.name}</h1>
          <p className="text-muted-foreground">{[team.location, team.county].filter(Boolean).join(" · ")}</p>
          {team.description && <p className="max-w-3xl whitespace-pre-line text-sm text-muted-foreground">{team.description}</p>}
        </div>
      </header>
      <section className="space-y-4">
        <div>
          <h2 className="text-2xl font-bold">Player profiles</h2>
          <p className="mt-1 text-sm text-muted-foreground">{players.length} verified players</p>
        </div>
        {!players.length && <p className="rounded-xl border border-dashed p-8 text-center text-muted-foreground">No verified player profiles are public yet.</p>}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {players.map((player) => (
            <Link href={`/players/${player.id}`} key={player.id} className="group overflow-hidden rounded-xl border bg-card transition hover:border-primary/60">
              <div className="relative aspect-[4/3] bg-secondary">
                {player.photoUrl ? <Image src={player.photoUrl} alt={`${player.fullName} portrait`} fill sizes="(max-width: 768px) 100vw, 33vw" className="object-cover transition group-hover:scale-[1.02]" /> : <div className="grid h-full place-items-center text-4xl font-black text-primary">{player.fullName.slice(0, 1)}</div>}
                <span className="absolute bottom-3 left-3 rounded-lg bg-black/75 px-3 py-1.5 text-sm font-bold text-white">#{player.jerseyNumber}</span>
              </div>
              <div className="space-y-1 p-4">
                <h3 className="font-bold group-hover:text-primary">{player.fullName}</h3>
                <p className="text-sm font-semibold">{player.goals} goals</p>
                <p className="text-sm text-muted-foreground">{[player.playingPosition, player.nationality, player.age !== null ? `${player.age} years` : ""].filter(Boolean).join(" · ")}</p>
              </div>
            </Link>
          ))}
        </div>
      </section>
    </main>
  );
}

export function PublicPlayerPage({ playerId }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const stop = startScoreboardRefresh(async () => {
      const result = await loadJson(`/api/public/players/${encodeURIComponent(playerId)}`, controller.signal);
      if (active) { setData(result); setError(""); }
    }, { onError: (requestError) => { if (active && requestError.name !== "AbortError") setError(requestError.message); } });
    return () => { active = false; stop(); controller.abort(); };
  }, [playerId]);

  if (error && !data) return <p role="alert" className="mx-auto my-10 max-w-4xl rounded-xl border border-destructive/30 p-5 text-destructive">{error}</p>;
  if (!data) return <p className="mx-auto max-w-7xl px-4 py-10 text-muted-foreground">Loading player…</p>;

  const { player, team, tournament } = data;
  return (
    <main className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Link href={`/teams/${team.id}`} className="text-sm font-semibold text-primary hover:underline">← {team.name}</Link>
      <article className="overflow-hidden rounded-2xl border bg-card">
        <div className="grid md:grid-cols-[minmax(16rem,0.8fr)_1.2fr]">
          <div className="relative min-h-72 bg-gradient-to-br from-emerald-900 via-emerald-700 to-lime-500">
            {player.photoUrl ? <Image src={player.photoUrl} alt={`${player.fullName} portrait`} fill sizes="(max-width: 768px) 100vw, 40vw" className="object-cover" /> : null}
          </div>
          <div className="space-y-5 p-6 sm:p-8">
            <div className="space-y-1">
              <p className="text-sm font-semibold text-primary">{tournament.name}</p>
              <h1 className="text-3xl font-black">{player.fullName}</h1>
              <p className="text-muted-foreground">{team.name} · #{player.jerseyNumber}</p>
            </div>
            <dl className="grid gap-4 border-y py-5 sm:grid-cols-2">
              <div><dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Goals</dt><dd className="mt-1 font-medium">{player.goals}</dd></div>
              {player.playingPosition && <div><dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Position</dt><dd className="mt-1 font-medium">{player.playingPosition}</dd></div>}
              {player.age !== null && <div><dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Age at tournament</dt><dd className="mt-1 font-medium">{player.age}</dd></div>}
              {player.nationality && <div><dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Nationality</dt><dd className="mt-1 font-medium">{player.nationality}</dd></div>}
              {team.county && <div><dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">County</dt><dd className="mt-1 font-medium">{team.county}</dd></div>}
            </dl>
            {player.biography && <p className="whitespace-pre-line leading-relaxed text-muted-foreground">{player.biography}</p>}
            <Link href={`/tournaments/${tournament.id}`} className="inline-flex text-sm font-semibold text-primary hover:underline">Tournament details →</Link>
          </div>
        </div>
      </article>
    </main>
  );
}
