"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import counties from "@/lib/kenyan_counties.json";

const fieldClass = "w-full rounded border bg-background px-3 py-2";
const buttonClass = "rounded border px-3 py-2 text-sm disabled:opacity-50";

async function request(path, options) {
  const response = await fetch(path, { ...options, headers: { "Content-Type": "application/json" }, cache: "no-store" });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Request failed.");
  return result;
}

function localDateTime(value) {
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function TeamForm({ team, busy, onSave }) {
  const [county, setCounty] = useState(team?.county || "");
  const [subCounty, setSubCounty] = useState(team?.subCounty || "");
  const [players, setPlayers] = useState(team?.players?.length ? team.players : [{ firstName: "", lastName: "" }]);
  const selected = counties.find((item) => item.name === county);
  return (
    <form className="grid gap-3 sm:grid-cols-2" onSubmit={(event) => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      onSave({
        teamName: form.get("teamName"), formation: form.get("formation"),
        coach: form.get("coach"), assistant: form.get("assistant"), county, subCounty,
        players: players.filter((player) => player.firstName.trim() || player.lastName.trim()),
      });
    }}>
      <label className="space-y-1 text-sm"><span>Team name</span><input name="teamName" required maxLength={120} defaultValue={team?.teamName} className={fieldClass} /></label>
      <label className="space-y-1 text-sm"><span>Formation</span><input name="formation" defaultValue={team?.formation || "4-3-3"} required pattern="[1-9](-[1-9]){1,4}" className={fieldClass} /><span className="block text-xs text-muted-foreground">Ten outfield positions, e.g. 4-3-2-1.</span></label>
      <label className="space-y-1 text-sm"><span>County</span><select required value={county} onChange={(event) => { setCounty(event.target.value); setSubCounty(""); }} className={fieldClass}><option value="">Select county</option>{counties.map((item) => <option key={item.code} value={item.name}>{item.name}</option>)}</select></label>
      <label className="space-y-1 text-sm"><span>Sub-county</span><select required disabled={!selected} value={subCounty} onChange={(event) => setSubCounty(event.target.value)} className={fieldClass}><option value="">Select sub-county</option>{selected?.sub_counties.map((name) => <option key={name} value={name}>{name}</option>)}</select></label>
      <label className="space-y-1 text-sm"><span>Coach</span><input name="coach" required maxLength={120} defaultValue={team?.coach} className={fieldClass} /></label>
      <label className="space-y-1 text-sm"><span>Assistant coach</span><input name="assistant" required maxLength={120} defaultValue={team?.assistant} className={fieldClass} /></label>
      <fieldset className="space-y-2 sm:col-span-2"><legend className="font-medium">Team members (up to 40)</legend>
        <p className="text-xs text-muted-foreground">Enter first and last names. Empty positions use placeholders.</p>
        {players.map((player, index) => <div key={player._id || `new-${index}`} className="flex flex-wrap gap-2">
          <input aria-label={`Player ${index + 1} first name`} placeholder="First name" maxLength={80} value={player.firstName} onChange={(event) => setPlayers(players.map((item, i) => i === index ? { ...item, firstName: event.target.value } : item))} className={`${fieldClass} min-w-32 flex-1`} />
          <input aria-label={`Player ${index + 1} last name`} placeholder="Last name" maxLength={80} value={player.lastName} onChange={(event) => setPlayers(players.map((item, i) => i === index ? { ...item, lastName: event.target.value } : item))} className={`${fieldClass} min-w-32 flex-1`} />
          <button type="button" onClick={() => setPlayers(players.filter((_, i) => i !== index))} className={buttonClass}>Remove</button>
        </div>)}
        <button type="button" disabled={players.length >= 40} onClick={() => setPlayers([...players, { firstName: "", lastName: "" }])} className={buttonClass}>Add player</button>
      </fieldset>
      <button disabled={busy} className="w-fit rounded bg-primary px-4 py-2 font-semibold text-primary-foreground disabled:opacity-50">{busy ? "Saving…" : "Save team"}</button>
    </form>
  );
}

function MatchForm({ match, teams, busy, onSave }) {
  const locked = Boolean(match && match.status !== "scheduled");
  return (
    <form className="grid gap-3 sm:grid-cols-2" onSubmit={(event) => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      onSave({
        homeTeamId: locked ? match.homeTeamId._id : form.get("homeTeamId"),
        awayTeamId: locked ? match.awayTeamId._id : form.get("awayTeamId"),
        venue: form.get("venue"), kickoffAt: new Date(form.get("kickoffAt")).toISOString(),
        halfMinutes: Number(form.get("halfMinutes")), breakMinutes: Number(form.get("breakMinutes")),
        firstHalfAdded: Number(form.get("firstHalfAdded")), secondHalfAdded: Number(form.get("secondHalfAdded")),
      });
    }}>
      {["homeTeamId", "awayTeamId"].map((name) => <label key={name} className="space-y-1 text-sm"><span>{name === "homeTeamId" ? "Home team" : "Away team"}</span><select name={name} required disabled={locked} defaultValue={match?.[name]?._id || ""} className={fieldClass}><option value="">Select team</option>{teams.map((team) => <option key={team._id} value={team._id}>{team.teamName}</option>)}</select></label>)}
      <p className="text-xs text-muted-foreground sm:col-span-2">Match location uses the home team&apos;s registered county and sub-county.</p>
      <label className="space-y-1 text-sm"><span>Venue</span><input name="venue" required maxLength={160} defaultValue={match?.venue} className={fieldClass} /></label>
      <label className="space-y-1 text-sm"><span>Kickoff date and time</span><input type="datetime-local" name="kickoffAt" required defaultValue={match ? localDateTime(match.kickoffAt) : ""} className={fieldClass} /></label>
      {[["halfMinutes", "Minutes per half", 45, 1, 120], ["breakMinutes", "Half-time break (minutes)", 15, 0, 120], ["firstHalfAdded", "First-half stoppage (minutes)", 0, 0, 30], ["secondHalfAdded", "Second-half stoppage (minutes)", 0, 0, 30]].map(([name, label, fallback, min, max]) => (
        <label key={name} className="space-y-1 text-sm"><span>{label}</span><input name={name} type="number" min={min} max={max} required defaultValue={match?.[name] ?? fallback} className={fieldClass} /></label>
      ))}
      <button disabled={busy || teams.length < 2} className="w-fit rounded bg-primary px-4 py-2 font-semibold text-primary-foreground disabled:opacity-50">{busy ? "Saving…" : "Save match"}</button>
    </form>
  );
}

function GoalForm({ match, goal, teams, busy, onSave }) {
  const [teamId, setTeamId] = useState(goal?.teamId || match.homeTeamId?._id || "");
  const [scorerId, setScorerId] = useState(goal?.scorerId || "");
  const [assistId, setAssistId] = useState(goal?.assistId || "");
  const team = teams.find((item) => item._id === teamId);
  return (
    <form className="space-y-3" onSubmit={(event) => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      onSave({ teamId, scorerId, assistId, minute: String(form.get("minute")).trim() });
    }}>
      <label className="block space-y-1 text-sm"><span>Scoring team</span><select value={teamId} onChange={(event) => { setTeamId(event.target.value); setScorerId(""); setAssistId(""); }} className={fieldClass}>{[match.homeTeamId, match.awayTeamId].filter(Boolean).map((item) => <option key={item._id} value={item._id}>{item.teamName}</option>)}</select></label>
      <label className="block space-y-1 text-sm"><span>Scorer</span><select required value={scorerId} onChange={(event) => { setScorerId(event.target.value); if (assistId === event.target.value) setAssistId(""); }} className={fieldClass}><option value="">Select scorer</option>{team?.players.map((player) => <option key={player._id} value={player._id}>{player.firstName} {player.lastName}</option>)}</select></label>
      <label className="block space-y-1 text-sm"><span>Assist (optional)</span><select value={assistId} onChange={(event) => setAssistId(event.target.value)} className={fieldClass}><option value="">No assist</option>{team?.players.filter((player) => player._id !== scorerId).map((player) => <option key={player._id} value={player._id}>{player.firstName} {player.lastName}</option>)}</select></label>
      <label className="block space-y-1 text-sm"><span>Goal minute</span><input name="minute" defaultValue={goal?.minute} required pattern={"(0|[1-9][0-9]{0,2})(\\+[1-9][0-9]?)?"} placeholder="34 or 45+2" className={fieldClass} /></label>
      {!team?.players.length && <p className="text-sm text-muted-foreground">Add players to this team before recording a goal.</p>}
      <button disabled={busy || !team?.players.length} className="rounded bg-primary px-4 py-2 font-semibold text-primary-foreground disabled:opacity-50">Save goal</button>
    </form>
  );
}

function CardForm({ match, card, teams, busy, onSave }) {
  const [teamId, setTeamId] = useState(card?.teamId || match.homeTeamId?._id || "");
  const [playerId, setPlayerId] = useState(card?.playerId || "");
  const team = teams.find((item) => item._id === teamId);
  return (
    <form className="space-y-3" onSubmit={(event) => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      onSave({ teamId, playerId, type: form.get("type"), minute: String(form.get("minute")).trim() });
    }}>
      <label className="block space-y-1 text-sm"><span>Team</span><select value={teamId} onChange={(event) => { setTeamId(event.target.value); setPlayerId(""); }} className={fieldClass}>{[match.homeTeamId, match.awayTeamId].filter(Boolean).map((item) => <option key={item._id} value={item._id}>{item.teamName}</option>)}</select></label>
      <label className="block space-y-1 text-sm"><span>Player</span><select required value={playerId} onChange={(event) => setPlayerId(event.target.value)} className={fieldClass}><option value="">Select player</option>{team?.players.map((player) => <option key={player._id} value={player._id}>{player.firstName} {player.lastName}</option>)}</select></label>
      <label className="block space-y-1 text-sm"><span>Card</span><select name="type" defaultValue={card?.type || "yellow_card"} className={fieldClass}><option value="yellow_card">Yellow card</option><option value="red_card">Red card</option></select></label>
      <label className="block space-y-1 text-sm"><span>Minute</span><input name="minute" defaultValue={card?.minute} required pattern={"(0|[1-9][0-9]{0,2})(\\+[1-9][0-9]?)?"} placeholder="34 or 45+2" className={fieldClass} /></label>
      {!team?.players.length && <p className="text-sm text-muted-foreground">Add players to this team before recording a card.</p>}
      <button disabled={busy || !team?.players.length} className="rounded bg-primary px-4 py-2 font-semibold text-primary-foreground disabled:opacity-50">Save card</button>
    </form>
  );
}

export default function StandaloneMatchManagement() {
  const [teams, setTeams] = useState([]);
  const [matches, setMatches] = useState([]);
  const [dialog, setDialog] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const refresh = useCallback(async () => {
    const [teamResult, matchResult] = await Promise.all([request("/api/owner/standalone-teams"), request("/api/owner/standalone-matches")]);
    setTeams(teamResult.teams);
    setMatches(matchResult.matches);
  }, []);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const [teamResult, matchResult] = await Promise.all([request("/api/owner/standalone-teams"), request("/api/owner/standalone-matches")]);
        if (active) { setTeams(teamResult.teams); setMatches(matchResult.matches); }
      } catch (loadError) { if (active) setError(loadError.message); }
    }
    load();
    const timer = setInterval(load, 20000);
    return () => { active = false; clearInterval(timer); };
  }, []);

  async function perform(path, method, data, success) {
    setBusy(true); setError(""); setMessage("");
    let saved = false;
    try {
      await request(path, { method, ...(data ? { body: JSON.stringify(data) } : {}) });
      saved = true;
      setDialog(null);
      setMessage(success);
      await refresh();
    } catch (requestError) {
      setError(saved ? `Saved, but the list could not be refreshed: ${requestError.message}` : requestError.message);
    } finally { setBusy(false); }
  }

  function open(next) { setError(""); setMessage(""); setDialog(next); }
  const currentMatch = dialog?.match ? matches.find((item) => item._id === dialog.match._id) || dialog.match : null;
  const title = dialog?.type === "team" ? (dialog.team ? "Edit team" : "Register team") : dialog?.type === "match" ? (dialog.match ? "Edit match" : "Schedule match") : dialog?.type === "card" ? (dialog.card ? "Edit card" : "Record card") : dialog?.goal ? "Edit goal" : "Record goal";

  return (
    <section className="space-y-6">
      <header><h1 className="text-2xl font-bold">Teams &amp; matches</h1><p className="mt-1 text-sm text-muted-foreground">Register teams, schedule matches and manage scores.</p></header>
      {error && !dialog && <p role="alert" className="rounded border border-destructive/40 p-3 text-sm text-destructive">{error}</p>}
      {message && <p role="status" className="text-sm text-success">{message}</p>}
      <section className="space-y-3 rounded-lg border p-4">
        <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">Registered teams ({teams.length})</h2><button onClick={() => open({ type: "team" })} className={buttonClass}>Register team</button></div>
        {teams.map((team) => <article key={team._id} className="flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-sm"><div><p className="font-medium">{team.teamName}</p><p className="text-muted-foreground">{team.county}, {team.subCounty} · {team.players.length} players · {team.formation}</p></div><div className="flex gap-2"><button onClick={() => open({ type: "team", team })} className={buttonClass}>Edit</button><button disabled={busy} onClick={() => { if (window.confirm(`Delete ${team.teamName}? Teams used in matches cannot be deleted.`)) perform(`/api/owner/standalone-teams/${team._id}`, "DELETE", null, "Team deleted."); }} className={buttonClass}>Delete</button></div></article>)}
        {!teams.length && <p className="text-sm text-muted-foreground">No teams registered yet.</p>}
      </section>
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">Matches</h2><button onClick={() => open({ type: "match" })} className={buttonClass}>Schedule match</button></div>
        {matches.map((match) => <article key={match._id} className="space-y-3 rounded-lg border p-4">
          <div className="flex flex-wrap items-start justify-between gap-2"><div><h3 className="font-semibold">{match.homeTeamId?.teamName} {match.homeScore} – {match.awayScore} {match.awayTeamId?.teamName}</h3><p className="text-sm text-muted-foreground">{new Date(match.kickoffAt).toLocaleString()} · {match.timeLabel || match.status.replace("_", " ")} · {match.venue}</p></div><Link href={`/matches/standalone/${match._id}`} className="text-sm text-primary underline">Public match</Link></div>
          <div className="flex flex-wrap gap-2">
            {match.status !== "completed" && <button onClick={() => open({ type: "match", match })} className={buttonClass}>Edit match / timing</button>}
            {match.status === "scheduled" && <button disabled={busy} onClick={() => { if (window.confirm("Delete this scheduled match?")) perform(`/api/owner/standalone-matches/${match._id}`, "DELETE", null, "Match deleted."); }} className={buttonClass}>Delete match</button>}
            {match.status !== "scheduled" && <button onClick={() => open({ type: "goal", match })} className={buttonClass}>Record goal</button>}
            {match.status !== "scheduled" && <button onClick={() => open({ type: "card", match })} className={buttonClass}>Record card</button>}
            {match.status !== "scheduled" && match.status !== "completed" && <button disabled={busy} onClick={() => { if (window.confirm("Mark this match as completed?")) perform(`/api/owner/standalone-matches/${match._id}`, "PATCH", { action: "complete" }, "Match completed."); }} className={buttonClass}>End match</button>}
          </div>
          {(match.goals || []).map((goal) => <div key={goal._id} className="flex flex-wrap items-center gap-2 border-t pt-2 text-sm"><span>{goal.minute}&apos; · {goal.scorerName}{goal.assistName ? ` (assist: ${goal.assistName})` : ""}</span><button onClick={() => open({ type: "goal", match, goal })} className={buttonClass}>Edit</button><button disabled={busy} onClick={() => { if (window.confirm("Remove this goal and adjust the score?")) perform(`/api/owner/standalone-matches/${match._id}`, "PATCH", { action: "delete_goal", goalId: goal._id }, "Goal removed."); }} className={buttonClass}>Delete</button></div>)}
          {(match.cards || []).map((card) => <div key={card._id} className="flex flex-wrap items-center gap-2 border-t pt-2 text-sm"><span>{card.minute}&apos; · {card.playerName} · {card.type === "yellow_card" ? "Yellow card" : "Red card"}</span><button onClick={() => open({ type: "card", match, card })} className={buttonClass}>Edit</button><button disabled={busy} onClick={() => { if (window.confirm("Remove this card?")) perform(`/api/owner/standalone-matches/${match._id}`, "PATCH", { action: "delete_card", cardId: card._id }, "Card removed."); }} className={buttonClass}>Delete</button></div>)}
        </article>)}
        {!matches.length && <p className="text-sm text-muted-foreground">No matches scheduled.</p>}
      </section>
      <Dialog open={Boolean(dialog)} onOpenChange={(openState) => { if (!openState && !busy) setDialog(null); }}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader><DialogTitle>{title}</DialogTitle><DialogDescription>{dialog?.type === "team" ? "Enter the team, location and players." : dialog?.type === "match" ? "Configure the fixture and match timing." : dialog?.type === "card" ? "Choose the player, card and match minute." : "Choose the scorer, optional assist and exact match minute."}</DialogDescription></DialogHeader>
          {error && <p role="alert" className="rounded border border-destructive/40 p-3 text-sm text-destructive">{error}</p>}
          {dialog?.type === "team" && <TeamForm team={dialog.team} busy={busy} onSave={(data) => perform(dialog.team ? `/api/owner/standalone-teams/${dialog.team._id}` : "/api/owner/standalone-teams", dialog.team ? "PATCH" : "POST", data, "Team saved.")} />}
          {dialog?.type === "match" && <MatchForm match={dialog.match} teams={teams} busy={busy} onSave={(data) => perform(dialog.match ? `/api/owner/standalone-matches/${dialog.match._id}` : "/api/owner/standalone-matches", dialog.match ? "PATCH" : "POST", dialog.match ? { ...data, action: "edit" } : data, "Match saved.")} />}
          {dialog?.type === "goal" && currentMatch && <GoalForm match={currentMatch} goal={dialog.goal} teams={teams} busy={busy} onSave={(data) => perform(`/api/owner/standalone-matches/${currentMatch._id}`, "PATCH", { ...data, action: dialog.goal ? "edit_goal" : "add_goal", ...(dialog.goal ? { goalId: dialog.goal._id } : {}) }, "Goal saved.")} />}
          {dialog?.type === "card" && currentMatch && <CardForm match={currentMatch} card={dialog.card} teams={teams} busy={busy} onSave={(data) => perform(`/api/owner/standalone-matches/${currentMatch._id}`, "PATCH", { ...data, action: dialog.card ? "edit_card" : "add_card", ...(dialog.card ? { cardId: dialog.card._id } : {}) }, "Card saved.")} />}
        </DialogContent>
      </Dialog>
    </section>
  );
}
