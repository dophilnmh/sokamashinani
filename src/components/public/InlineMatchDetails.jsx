"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { TeamFormation } from "@/components/public/StandaloneMatchCentre";
import MatchStatus from "@/components/MatchStatus";
import { startScoreboardRefresh } from "@/app/lib/public-scoreboard.mjs";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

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
        {lineup.starters.filter(Boolean).map((player) => <li key={player._id}>{player.jerseyNumber != null ? `${player.jerseyNumber} · ` : ""}{player.fullName}{player.playingPosition ? ` · ${player.playingPosition}` : ""}</li>)}
      </ul>
      {lineup.substitutes.length > 0 && <>
        <p className="mt-3 text-xs font-medium text-white/55">Substitutes</p>
        <ul className="mt-1 space-y-1 text-sm">{lineup.substitutes.filter(Boolean).map((player) => <li key={player._id}>{player.jerseyNumber != null ? `${player.jerseyNumber} · ` : ""}{player.fullName}{player.playingPosition ? ` · ${player.playingPosition}` : ""}</li>)}</ul>
      </>}
    </section>
  );
}

function MatchEvents({ events }) {
  return (
    <section>
      <h3 className="font-semibold">Match events</h3>
      {events.length ? <ol className="mt-2 space-y-2">
        {events.map((event) => (
          <li key={event.id} className="flex flex-wrap items-center gap-2 text-sm">
            <strong className="min-w-10 tabular-nums">{event.minute}&apos;</strong>
            {["yellow_card", "red_card"].includes(event.type) && <span aria-hidden="true" className={`h-4 w-3 rounded-sm ${event.type === "yellow_card" ? "bg-yellow-400" : "bg-red-500"}`} />}
            <span>{event.type === "yellow_card" ? "Yellow card" : event.type === "red_card" ? "Red card" : event.type === "own_goal" ? "Own goal" : event.type === "penalty_goal" ? "Penalty goal" : event.type === "substitution" ? "Substitution" : "Goal"}{event.player ? ` · ${event.player}` : ""}{event.outgoing ? ` replaces ${event.outgoing}` : ""}{event.assist ? ` (assist: ${event.assist})` : ""}</span>
            {event.team && <span className="ml-auto text-white/55">{event.team}</span>}
          </li>
        ))}
      </ol> : <p className="mt-2 text-sm text-white/55">No match events recorded.</p>}
    </section>
  );
}

function eventOrder(minute) {
  const [base, added] = String(minute).split("+").map(Number);
  return base * 100 + (added || 0);
}

export default function InlineMatchDetails({ match, now }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [receivedAt, setReceivedAt] = useState(0);
  const [tab, setTab] = useState("info");
  const [encounters, setEncounters] = useState(null);
  const [encounterError, setEncounterError] = useState("");
  const standalone = match.kind === "standalone";

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    async function load() {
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
    }
    const stopRefresh = startScoreboardRefresh(load, {
      onError: (loadError) => {
        if (active && loadError.name !== "AbortError") setError(loadError.message);
      },
    });
    return () => { active = false; stopRefresh(); controller.abort(); };
  }, [match._id, standalone]);

  useEffect(() => {
    if (tab !== "h2h") return undefined;
    let active = true;
    const controller = new AbortController();
    const stopRefresh = startScoreboardRefresh(async () => {
      const result = await getJson(`/api/public/matches/${match._id}/h2h?kind=${standalone ? "standalone" : "tournament"}`, controller.signal);
      if (active) { setEncounters(result.matches); setEncounterError(""); }
    }, {
      onError: (loadError) => {
        if (active && loadError.name !== "AbortError") setEncounterError(loadError.message);
      },
    });
    return () => { active = false; stopRefresh(); controller.abort(); };
  }, [match._id, standalone, tab]);

  if (!data) return <div role={error ? "alert" : "status"} className="border-t border-white/10 px-4 py-4 text-sm text-white/65">{error || "Loading match details…"}</div>;
  const details = data.match;
  const events = standalone
    ? [
      ...(details.goals || []).map((goal) => ({ id: `goal-${goal._id}`, type: goal.type || "goal", minute: goal.minute, player: goal.scorerName, assist: goal.assistName, team: goal.team === "home" ? details.home?.name : details.away?.name })),
      ...(details.cards || []).map((card) => ({ id: `card-${card._id}`, type: card.type, minute: card.minute, player: card.playerName, team: card.team === "home" ? details.home?.name : details.away?.name })),
      ...(details.substitutions || []).map((item) => ({ id: `substitution-${item._id}`, type: "substitution", minute: item.minute, player: item.playerName, outgoing: item.relatedPlayerName, team: item.team === "home" ? details.home?.name : details.away?.name })),
    ]
    : data.events.filter((event) => !event.voidedAt && ["goal", "own_goal", "penalty_goal", "yellow_card", "red_card", "substitution"].includes(event.type)).map((event) => ({
      id: event._id, type: event.type, minute: event.minute,
      player: event.player?.fullName, outgoing: event.relatedPlayer?.fullName, assist: event.assist?.fullName, team: event.team?.teamName,
    }));
  events.sort((a, b) => eventOrder(a.minute) - eventOrder(b.minute));
  return (
    <div className="space-y-5 border-t border-white/10 bg-white/[0.03] px-4 py-4 sm:px-5">
      {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
      <Link href={standalone ? `/matches/standalone/${match._id}` : `/matches/${match._id}`} className="inline-flex text-sm font-semibold text-emerald-300 underline underline-offset-4">Open match centre and broadcast</Link>
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList aria-label="Match details" className="grid h-auto w-full grid-cols-4 border-b border-white/10 bg-transparent p-0">
          {[["info", "Info"], ["summary", "Summary"], ["lineup", "Lineup"], ["h2h", "H2H"]].map(([value, label]) => (
            <TabsTrigger key={value} value={value} className="rounded-none border-0 border-b-2 border-transparent py-3 text-white/60 data-[state=active]:border-emerald-400 data-[state=active]:bg-transparent data-[state=active]:text-white">{label}</TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value="info" className="space-y-2 py-3 text-sm">
          <h3 className="font-semibold">Match info</h3>
          <p>Tournament: {data.tournament?.name || match.tournamentId?.name || "Local matches"}</p>
          <p>Venue: {details.venue || match.venue || "To be announced"}</p>
          <p>Date &amp; kick-off: {details.kickoffAt ? new Date(details.kickoffAt).toLocaleString("en-KE", { timeZone: "Africa/Nairobi", dateStyle: "medium", timeStyle: "short" }) + " EAT" : "To be announced"}</p>
          <p>Status: <MatchStatus match={details} now={now} receivedAt={receivedAt} standalone={standalone} className="font-bold tabular-nums" /></p>
        </TabsContent>
        <TabsContent value="summary" className="py-3"><MatchEvents events={events} /></TabsContent>
        <TabsContent value="lineup" className="py-3">
          {standalone ? (
            <div className="grid gap-3 md:grid-cols-2"><TeamFormation team={details.home} /><TeamFormation team={details.away} /></div>
          ) : data.lineups ? (
            <div className="grid gap-3 sm:grid-cols-2"><TournamentLineup side={data.lineups.home} /><TournamentLineup side={data.lineups.away} /></div>
          ) : <p className="text-sm text-white/55">Confirmed lineups are not available yet.</p>}
        </TabsContent>
        <TabsContent value="h2h" className="py-3">
          {encounterError && <p role="alert" className="text-sm text-red-300">{encounterError}</p>}
          {!encounters && !encounterError ? <p role="status" className="text-sm text-white/55">Loading previous encounters…</p>
            : encounters?.length ? <ul className="divide-y divide-white/10">{encounters.map((encounter) => (
              <li key={encounter._id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                <span>{new Date(encounter.kickoffAt).toLocaleDateString("en-KE", { timeZone: "Africa/Nairobi", dateStyle: "medium" })}</span>
                <span>{encounter.homeTeamId?.teamName || "Home team"} <strong>{encounter.homeScore} – {encounter.awayScore}</strong> {encounter.awayTeamId?.teamName || "Away team"}</span>
                <span>{encounter.homeScore === encounter.awayScore ? "Draw" : `${encounter.homeScore > encounter.awayScore ? encounter.homeTeamId?.teamName : encounter.awayTeamId?.teamName} won`}</span>
              </li>
            ))}</ul> : encounters && <p className="text-sm text-white/55">No previous encounters found.</p>}
        </TabsContent>
      </Tabs>
    </div>
  );
}
