"use client";

import { useEffect, useState } from "react";
import { formatElapsedClock } from "@/app/lib/match-clock.mjs";
import { standaloneClockWithSeconds } from "@/app/lib/standalone-matches.mjs";
import { TeamFormation } from "@/components/public/StandaloneMatchCentre";

async function getJson(path, signal) {
  const response = await fetch(path, { cache: "no-store", signal });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Match details could not be loaded.");
  return data;
}

function TournamentLineup({ side }) {
  const lineup = side?.lineup;
  if (!lineup) return null;
  return (
    <section className="rounded-lg border border-white/10 p-3">
      <h4 className="font-semibold">{side.team?.teamName}{lineup.formation ? ` · ${lineup.formation}` : ""}</h4>
      <p className="mt-2 text-xs font-medium text-white/55">Starting players</p>
      <ul className="mt-1 space-y-1 text-sm">
        {lineup.starters.filter(Boolean).map((player) => <li key={player._id}>{player.jerseyNumber != null ? `${player.jerseyNumber} · ` : ""}{player.fullName}</li>)}
      </ul>
      {lineup.substitutes.length > 0 && <>
        <p className="mt-3 text-xs font-medium text-white/55">Substitutes</p>
        <ul className="mt-1 space-y-1 text-sm">{lineup.substitutes.filter(Boolean).map((player) => <li key={player._id}>{player.jerseyNumber != null ? `${player.jerseyNumber} · ` : ""}{player.fullName}</li>)}</ul>
      </>}
    </section>
  );
}

function MatchEvents({ events }) {
  return (
    <section>
      <h3 className="font-semibold">Goals &amp; cards</h3>
      {events.length ? <ol className="mt-2 space-y-2">
        {events.map((event) => (
          <li key={event.id} className="flex flex-wrap items-center gap-2 text-sm">
            <strong className="min-w-10 tabular-nums">{event.minute}&apos;</strong>
            {["yellow_card", "red_card"].includes(event.type) && <span aria-hidden="true" className={`h-4 w-3 rounded-sm ${event.type === "yellow_card" ? "bg-yellow-400" : "bg-red-500"}`} />}
            <span>{event.type === "yellow_card" ? "Yellow card" : event.type === "red_card" ? "Red card" : event.type === "own_goal" ? "Own goal" : "Goal"}{event.player ? ` · ${event.player}` : ""}{event.assist ? ` (assist: ${event.assist})` : ""}</span>
            {event.team && <span className="ml-auto text-white/55">{event.team}</span>}
          </li>
        ))}
      </ol> : <p className="mt-2 text-sm text-white/55">No goals or cards recorded.</p>}
    </section>
  );
}

function eventOrder(minute) {
  const [base, added] = String(minute).split("+").map(Number);
  return base * 100 + (added || 0);
}

export default function InlineMatchDetails({ match, now, showRegisteredPlayers = true }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [receivedAt, setReceivedAt] = useState(0);
  const standalone = match.kind === "standalone";

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    async function load() {
      try {
        const path = standalone ? `/api/public/standalone-matches/${match._id}` : `/api/matches/${match._id}`;
        const result = await getJson(path, controller.signal);
        const lineups = !standalone && result.match.matchSheetConfirmed
          ? await getJson(`/api/matches/${match._id}/lineups`, controller.signal)
          : null;
        if (active) {
          setData({ ...result, lineups });
          setReceivedAt(Date.now());
          setError("");
        }
      } catch (loadError) {
        if (active && loadError.name !== "AbortError") setError(loadError.message);
      }
    }
    load();
    const timer = setInterval(load, 20000);
    return () => { active = false; controller.abort(); clearInterval(timer); };
  }, [match._id, standalone]);

  if (!data) return <div role={error ? "alert" : "status"} className="border-t border-white/10 px-4 py-4 text-sm text-white/65">{error || "Loading match details…"}</div>;
  const details = data.match;
  const clock = standalone ? standaloneClockWithSeconds(details, now) : details.clock;
  const clockText = standalone
    ? clock.status === "live" ? `LIVE · ${clock.timeLabel}` : clock.status === "scheduled" ? "Scheduled" : clock.timeLabel
    : details.status === "half_time" ? "HT"
      : details.status === "completed" || details.status === "full_time" ? "FT"
        : details.status === "scheduled" ? "Scheduled"
          : `${details.status.replaceAll("_", " ").toUpperCase()} · ${formatElapsedClock(clock.elapsedSeconds + (clock.running ? Math.max(0, now - receivedAt) / 1000 : 0))}`;
  const events = standalone
    ? [
      ...(details.goals || []).map((goal) => ({ id: `goal-${goal._id}`, type: "goal", minute: goal.minute, player: goal.scorerName, assist: goal.assistName, team: goal.team === "home" ? details.home?.name : details.away?.name })),
      ...(details.cards || []).map((card) => ({ id: `card-${card._id}`, type: card.type, minute: card.minute, player: card.playerName, team: card.team === "home" ? details.home?.name : details.away?.name })),
    ]
    : data.events.filter((event) => !event.voidedAt && ["goal", "own_goal", "yellow_card", "red_card"].includes(event.type)).map((event) => ({
      id: event._id, type: event.type, minute: event.minute,
      player: event.player?.fullName, assist: event.assist?.fullName, team: event.team?.teamName,
    }));
  events.sort((a, b) => eventOrder(a.minute) - eventOrder(b.minute));
  return (
    <div className="space-y-5 border-t border-white/10 bg-white/[0.03] px-4 py-4 sm:px-5">
      {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
      <p className="text-sm font-bold tabular-nums text-emerald-300">{clockText}</p>
      <MatchEvents events={events} />
      {(!standalone || showRegisteredPlayers) && <section>
        <h3 className="font-semibold">Lineups</h3>
        {standalone ? <>
          <p className="mt-1 text-xs text-white/55">Registration order preview; not a confirmed starting lineup.</p>
          <div className="mt-3 grid gap-3 md:grid-cols-2"><TeamFormation team={details.home} /><TeamFormation team={details.away} /></div>
        </> : data.lineups ? (
          <div className="mt-3 grid gap-3 sm:grid-cols-2"><TournamentLineup side={data.lineups.home} /><TournamentLineup side={data.lineups.away} /></div>
        ) : <p className="mt-2 text-sm text-white/55">Confirmed lineups are not available yet.</p>}
      </section>}
    </div>
  );
}
