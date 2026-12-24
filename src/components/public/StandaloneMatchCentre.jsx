"use client";

import Link from "next/link";
import Image from "next/image";
import { useEffect, useState } from "react";
import { standaloneClockWithSeconds } from "@/app/lib/standalone-matches.mjs";
import MatchStatus from "@/components/MatchStatus";
import YouTubeMatchBroadcast from "@/components/live/YouTubeMatchBroadcast";

export function TeamFormation({ team }) {
  if (!team) return <p>Team unavailable.</p>;
  return (
    <section className="space-y-3 rounded-lg border p-4">
      <h2 className="flex items-center gap-2 text-lg font-semibold">{team.logoUrl && <Image src={team.logoUrl} alt="" width={40} height={40} className="h-10 w-10 object-contain" />}{team.name} · {team.formation}</h2>
      <p className="text-sm text-muted-foreground">Coach: {team.coach} · Assistant: {team.assistant}</p>
      {team.squad ? (
        <>
          <div>
            <h3 className="text-sm font-semibold">Starting lineup</h3>
            <ul className="mt-2 grid gap-1 text-sm sm:grid-cols-2">
              {team.squad.starters.map((name, index) => <li key={index}>{name}</li>)}
            </ul>
          </div>
          <div>
            <h3 className="text-sm font-semibold">On the bench</h3>
            {team.squad.bench.length
              ? <ul className="mt-2 grid gap-1 text-sm sm:grid-cols-2">{team.squad.bench.map((name, index) => <li key={index}>{name}</li>)}</ul>
              : <p className="mt-2 text-sm text-muted-foreground">No bench players selected.</p>}
          </div>
        </>
      ) : <p className="text-sm text-muted-foreground">Match squad not selected yet.</p>}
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
        <MatchStatus match={match} now={now} standalone className="mt-2 block font-semibold tabular-nums" />
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <YouTubeMatchBroadcast matchId={matchId} standalone />
      <section className="rounded-lg border p-4">
        <h2 className="font-semibold">Goals</h2>
        {match.goals.length ? <ol className="mt-2 space-y-2">{match.goals.map((goal) => (
          <li key={goal._id} className="flex items-center gap-3 text-sm">
            <strong>{goal.minute}&apos;</strong>
            <span>{goal.scorerName}{goal.type === "own_goal" ? " (own goal)" : goal.type === "penalty_goal" ? " (penalty)" : ""}{goal.assistName ? ` (assist: ${goal.assistName})` : ""}</span>
            <span className="ml-auto text-muted-foreground">{goal.team === "home" ? match.home?.name : match.away?.name}</span>
          </li>
        ))}</ol> : <p className="mt-2 text-sm text-muted-foreground">No goal details recorded.</p>}
      </section>
      <section className="rounded-lg border p-4">
        <h2 className="font-semibold">Substitutions</h2>
        {match.substitutions?.length ? <ol className="mt-2 space-y-2">{match.substitutions.map((item) => (
          <li key={item._id} className="flex items-center gap-3 text-sm">
            <strong>{item.minute}&apos;</strong>
            <span>{item.playerName} replaces {item.relatedPlayerName}</span>
            <span className="ml-auto text-muted-foreground">{item.team === "home" ? match.home?.name : match.away?.name}</span>
          </li>
        ))}</ol> : <p className="mt-2 text-sm text-muted-foreground">No substitutions recorded.</p>}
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
      <h2 className="text-lg font-semibold">Match squads</h2>
      <div className="grid gap-4 md:grid-cols-2"><TeamFormation team={match.home} /><TeamFormation team={match.away} /></div>
    </section>
  );
}
