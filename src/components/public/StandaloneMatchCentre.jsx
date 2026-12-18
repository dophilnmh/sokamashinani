"use client";

import Link from "next/link";
import Image from "next/image";
import { useEffect, useState } from "react";
import { standaloneClockWithSeconds } from "@/app/lib/standalone-matches.mjs";

export function TeamFormation({ team }) {
  if (!team) return <p>Team unavailable.</p>;
  return (
    <section className="space-y-3 rounded-lg border p-4">
      <h2 className="flex items-center gap-2 text-lg font-semibold">{team.logoUrl && <Image src={team.logoUrl} alt="" width={40} height={40} className="h-10 w-10 object-contain" />}{team.name} · {team.formation}</h2>
      <p className="text-sm text-muted-foreground">Coach: {team.coach} · Assistant: {team.assistant}</p>
      <div className="space-y-4 rounded-lg bg-emerald-900 p-4 text-white">
        {team.lineup.map((row, rowIndex) => (
          <div key={rowIndex} className="flex justify-around gap-1">
            {row.map((name, index) => (
              <div key={index} className="min-w-0 flex-1 text-center">
                <Image src="/assets/player-avatar.svg" width={32} height={32} alt="" className="mx-auto rounded-full border border-white" />
                <span className="mt-1 block break-words text-xs font-medium">{name}</span>
              </div>
            ))}
          </div>
        ))}
      </div>
      <details>
        <summary className="cursor-pointer text-sm font-medium">Registered players ({team.players.length})</summary>
        {team.players.length ? <ul className="mt-2 grid gap-1 text-sm sm:grid-cols-2">{team.players.map((name, index) => <li key={index}>{name}</li>)}</ul> : <p className="mt-2 text-sm text-muted-foreground">No players registered yet.</p>}
      </details>
    </section>
  );
}

export default function StandaloneMatchCentre({ matchId }) {
  const [match, setMatch] = useState(null);
  const [error, setError] = useState("");
  const [now, setNow] = useState(0);
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch(`/api/public/standalone-matches/${matchId}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Match could not be loaded.");
        if (active) {
          setNow(Date.now());
          setMatch(result.match);
          setError("");
        }
      } catch (loadError) {
        if (active && loadError.name !== "AbortError") setError(loadError.message);
      }
    }
    load();
    const timer = setInterval(load, 20000);
    const clockTimer = setInterval(() => setNow(Date.now()), 1000);
    return () => { active = false; controller.abort(); clearInterval(timer); clearInterval(clockTimer); };
  }, [matchId]);

  if (!match) return <p role={error ? "alert" : "status"}>{error || "Loading match…"}</p>;
  const clock = standaloneClockWithSeconds(match, now);
  const seconds = Math.max(0, Math.floor((new Date(match.kickoffAt).getTime() - now) / 1000));
  const countdown = `${Math.floor(seconds / 3600)}h ${String(Math.floor(seconds % 3600 / 60)).padStart(2, "0")}m ${String(seconds % 60).padStart(2, "0")}s`;
  return (
    <section className="mx-auto max-w-5xl space-y-6">
      <Link href="/" className="text-sm text-primary underline">Back to live scores</Link>
      <header className="space-y-1">
        <p className="text-sm text-muted-foreground">Match centre</p>
        <h1 className="text-2xl font-bold">{match.home?.name} vs {match.away?.name}</h1>
        <p className="text-sm text-muted-foreground">{match.venue} · {match.subCounty}, {match.county} · {new Date(match.kickoffAt).toLocaleString()}</p>
      </header>
      <div className="rounded-xl border p-6 text-center">
        {clock.status !== "scheduled" && <p className="text-4xl font-black tabular-nums">{match.homeScore} – {match.awayScore}</p>}
        <p className="mt-2 font-semibold">{clock.status === "scheduled" ? `Starts in ${countdown}` : clock.status === "live" ? `LIVE · ${clock.timeLabel}` : clock.timeLabel}</p>
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <section className="rounded-lg border p-4">
        <h2 className="font-semibold">Goals</h2>
        {match.goals.length ? <ol className="mt-2 space-y-2">{match.goals.map((goal) => (
          <li key={goal._id} className="flex items-center gap-3 text-sm">
            <strong>{goal.minute}&apos;</strong>
            <span>{goal.scorerName}{goal.assistName ? ` (assist: ${goal.assistName})` : ""}</span>
            <span className="ml-auto text-muted-foreground">{goal.team === "home" ? match.home?.name : match.away?.name}</span>
          </li>
        ))}</ol> : <p className="mt-2 text-sm text-muted-foreground">No goal details recorded.</p>}
      </section>
      <section className="rounded-lg border p-4">
        <h2 className="font-semibold">Cards</h2>
        {match.cards?.length ? <ol className="mt-2 space-y-2">{match.cards.map((card) => (
          <li key={card._id} className="flex items-center gap-3 text-sm">
            <strong>{card.minute}&apos;</strong>
            <span className={`h-4 w-3 rounded-sm ${card.type === "yellow_card" ? "bg-yellow-400" : "bg-red-500"}`} aria-hidden="true" />
            <span>{card.playerName} · {card.type === "yellow_card" ? "Yellow card" : "Red card"}</span>
            <span className="ml-auto text-muted-foreground">{card.team === "home" ? match.home?.name : match.away?.name}</span>
          </li>
        ))}</ol> : <p className="mt-2 text-sm text-muted-foreground">No cards recorded.</p>}
      </section>
      <div><h2 className="text-lg font-semibold">Team formations</h2><p className="text-sm text-muted-foreground">Players appear in registration order. This is not a confirmed starting lineup; empty positions use placeholders.</p></div>
      <div className="grid gap-4 md:grid-cols-2"><TeamFormation team={match.home} /><TeamFormation team={match.away} /></div>
    </section>
  );
}
