"use client";

import Link from "next/link";
import Image from "next/image";
import { Fragment, useCallback, useEffect, useState } from "react";
import { CalendarDays, ClipboardList, Radio, Trophy, Users } from "lucide-react";
import { CardsIcon, FootballIcon, MatchControlNavigation } from "@/components/dashboard/MatchIcons";
import MatchStatus, { useMatchNow } from "@/components/MatchStatus";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import counties from "@/lib/kenyan_counties.json";
import wardsByCounty from "@/lib/kenyan_wards.json";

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

function TeamForm({ team, formations, busy, onSave }) {
  const [county, setCounty] = useState(team?.county || "");
  const [subCounty, setSubCounty] = useState(team?.subCounty || "");
  const [constituency, setConstituency] = useState(team?.constituency || "");
  const [ward, setWard] = useState(team?.ward || "");
  const [formation, setFormation] = useState(team?.formation || "4-3-3");
  const [players, setPlayers] = useState(team?.players?.length ? team.players : [{ firstName: "", lastName: "" }]);
  const selected = counties.find((item) => item.name === county);
  const constituencies = wardsByCounty[String(selected?.code)] || [];
  const selectedConstituency = constituencies.find((item) => item.name === constituency);
  return (
    <form className="grid gap-3 sm:grid-cols-2" onSubmit={(event) => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      onSave({
        teamName: form.get("teamName"), formation: formation === "custom" ? form.get("customFormation") : formation,
        coach: form.get("coach"), assistant: form.get("assistant"), county, subCounty, constituency, ward,
        players: players.filter((player) => player.firstName.trim() || player.lastName.trim()),
      }, form.get("badge"));
    }}>
      <label className="space-y-1 text-sm"><span>Team name</span><input name="teamName" required maxLength={120} defaultValue={team?.teamName} className={fieldClass} /></label>
      <label className="space-y-1 text-sm"><span>Formation</span><select value={formation} onChange={(event) => setFormation(event.target.value)} className={fieldClass}>{formations.map((value) => <option key={value} value={value}>{value}</option>)}<option value="custom">Add a formation</option></select></label>
      {formation === "custom" && <label className="space-y-1 text-sm"><span>New formation</span><input name="customFormation" required pattern="[1-9](-[1-9]){1,4}" maxLength={20} placeholder="4-3-2-1" className={fieldClass} /><span className="block text-xs text-muted-foreground">Rows must add up to ten outfield players.</span></label>}
      <label className="space-y-1 text-sm"><span>County</span><select required value={county} onChange={(event) => { setCounty(event.target.value); setSubCounty(""); setConstituency(""); setWard(""); }} className={fieldClass}><option value="">Select county</option>{counties.map((item) => <option key={item.code} value={item.name}>{item.name}</option>)}</select></label>
      <label className="space-y-1 text-sm"><span>Sub-county</span><select required disabled={!selected} value={subCounty} onChange={(event) => setSubCounty(event.target.value)} className={fieldClass}><option value="">Select sub-county</option>{selected?.sub_counties.map((name) => <option key={name} value={name}>{name}</option>)}</select></label>
      <label className="space-y-1 text-sm"><span>Constituency</span><select required disabled={!selected} value={constituency} onChange={(event) => { setConstituency(event.target.value); setWard(""); }} className={fieldClass}><option value="">Select constituency</option>{constituencies.map((item) => <option key={item.name} value={item.name}>{item.name}</option>)}</select></label>
      <label className="space-y-1 text-sm"><span>Ward</span><select required disabled={!selectedConstituency} value={ward} onChange={(event) => setWard(event.target.value)} className={fieldClass}><option value="">Select ward</option>{selectedConstituency?.wards.map((name) => <option key={name} value={name}>{name}</option>)}</select></label>
      <label className="space-y-1 text-sm"><span>Team badge (optional)</span><input name="badge" type="file" accept="image/jpeg,image/png,image/webp" className={fieldClass} /><span className="block text-xs text-muted-foreground">JPEG, PNG or WebP, up to 5 MB.</span></label>
      {team?.logoUrl && <Image src={team.logoUrl} alt={`${team.teamName} badge`} width={64} height={64} className="h-16 w-16 object-contain" />}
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
      {match && !locked && <p className="text-xs text-muted-foreground sm:col-span-2">Changing a team clears that team&apos;s selected match squad.</p>}
      <label className="space-y-1 text-sm"><span>Venue</span><input name="venue" required maxLength={160} defaultValue={match?.venue} className={fieldClass} /></label>
      <label className="space-y-1 text-sm"><span>Kickoff date and time</span><input type="datetime-local" name="kickoffAt" required defaultValue={match ? localDateTime(match.kickoffAt) : ""} className={fieldClass} /></label>
      {[["halfMinutes", "Minutes per half", 45, 1, 120], ["breakMinutes", "Half-time break (minutes)", 15, 0, 120], ["firstHalfAdded", "First-half stoppage (minutes)", 0, 0, 30], ["secondHalfAdded", "Second-half stoppage (minutes)", 0, 0, 30]].map(([name, label, fallback, min, max]) => (
        <label key={name} className="space-y-1 text-sm"><span>{label}</span><input name={name} type="number" min={min} max={max} required defaultValue={match?.[name] ?? fallback} className={fieldClass} /></label>
      ))}
      <button disabled={busy || teams.length < 2} className="w-fit rounded bg-primary px-4 py-2 font-semibold text-primary-foreground disabled:opacity-50">{busy ? "Saving…" : "Save match"}</button>
    </form>
  );
}

function squadSelections(squad) {
  return {
    starters: squad?.starters.map((player) => player.playerId) || [],
    bench: squad?.bench.map((player) => player.playerId) || [],
  };
}

function SquadTeamForm({ team, savedSquad, selection, onChange, busy }) {
  const players = team?.players || [];
  const availableIds = new Set(players.map((player) => player._id));
  const savedPlayers = [...(savedSquad?.starters || []), ...(savedSquad?.bench || [])]
    .filter((player) => !availableIds.has(player.playerId))
    .map((player) => ({ _id: player.playerId, name: player.name, removed: true }));
  const choices = [
    ...players.map((player) => ({ _id: player._id, name: `${player.firstName} ${player.lastName}` })),
    ...savedPlayers,
  ];

  function choose(playerId, value) {
    onChange({
      starters: [...selection.starters.filter((id) => id !== playerId), ...(value === "starter" ? [playerId] : [])],
      bench: [...selection.bench.filter((id) => id !== playerId), ...(value === "bench" ? [playerId] : [])],
    });
  }

  return (
    <fieldset className="space-y-2 rounded-lg border p-3">
      <legend className="px-1 font-semibold">{team?.teamName || "Team unavailable"}</legend>
      <p className="text-sm text-muted-foreground">Starters: {selection.starters.length}/11 · Bench: {selection.bench.length}</p>
      {!choices.length && <p className="text-sm text-muted-foreground">Add players to this team before selecting a squad.</p>}
      <div className="max-h-64 space-y-2 overflow-y-auto">
        {choices.map((player) => {
          const value = selection.starters.includes(player._id) ? "starter" : selection.bench.includes(player._id) ? "bench" : "";
          return (
            <label key={player._id} className="flex items-center justify-between gap-3 text-sm">
              <span>{player.name}{player.removed ? " (removed from roster)" : ""}</span>
              <select
                aria-label={`${player.name} squad selection for ${team?.teamName}`}
                value={value}
                disabled={busy}
                onChange={(event) => choose(player._id, event.target.value)}
                className="rounded border bg-background px-2 py-1"
              >
                <option value="">Not selected</option>
                <option value="starter" disabled={value !== "starter" && selection.starters.length >= 11}>Starting lineup</option>
                <option value="bench">Bench</option>
              </select>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

function SquadForm({ match, teams, busy, onSave }) {
  const [home, setHome] = useState(() => squadSelections(match.homeSquad));
  const [away, setAway] = useState(() => squadSelections(match.awaySquad));
  const homeTeam = teams.find((team) => team._id === match.homeTeamId?._id);
  const awayTeam = teams.find((team) => team._id === match.awayTeamId?._id);
  return (
    <form className="space-y-4" onSubmit={(event) => {
      event.preventDefault();
      onSave({ homeSquad: home, awaySquad: away });
    }}>
      <p className="text-sm text-muted-foreground">Select exactly 11 starters for each team and any bench players. Squads can be changed until kickoff.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <SquadTeamForm team={homeTeam} savedSquad={match.homeSquad} selection={home} onChange={setHome} busy={busy} />
        <SquadTeamForm team={awayTeam} savedSquad={match.awaySquad} selection={away} onChange={setAway} busy={busy} />
      </div>
      {match.status !== "scheduled" && <p role="alert" className="text-sm text-destructive">Kickoff has passed; squads can no longer be changed.</p>}
      <button disabled={busy || match.status !== "scheduled" || !homeTeam || !awayTeam || home.starters.length !== 11 || away.starters.length !== 11} className="rounded bg-primary px-4 py-2 font-semibold text-primary-foreground disabled:opacity-50">
        {busy ? "Saving…" : "Save match squads"}
      </button>
    </form>
  );
}

function GoalForm({ match, goal, teams, busy, onSave }) {
  const [teamId, setTeamId] = useState(goal?.teamId || match.homeTeamId?._id || "");
  const [scorerId, setScorerId] = useState(goal?.scorerId || "");
  const [assistId, setAssistId] = useState(goal?.assistId || "");
  const [type, setType] = useState(goal?.type || "goal");
  const team = teams.find((item) => item._id === teamId);
  return (
    <form className="space-y-3" onSubmit={(event) => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      onSave({ teamId, scorerId, assistId: type === "goal" ? assistId : "", type, minute: String(form.get("minute")).trim() });
    }}>
      <label className="block space-y-1 text-sm"><span>Goal type</span><select value={type} onChange={(event) => setType(event.target.value)} className={fieldClass}><option value="goal">Goal</option><option value="penalty_goal">Penalty goal</option><option value="own_goal">Own goal</option></select></label>
      <label className="block space-y-1 text-sm"><span>Player&apos;s team</span><select value={teamId} onChange={(event) => { setTeamId(event.target.value); setScorerId(""); setAssistId(""); }} className={fieldClass}>{[match.homeTeamId, match.awayTeamId].filter(Boolean).map((item) => <option key={item._id} value={item._id}>{item.teamName}</option>)}</select></label>
      <label className="block space-y-1 text-sm"><span>Scorer</span><select required value={scorerId} onChange={(event) => { setScorerId(event.target.value); if (assistId === event.target.value) setAssistId(""); }} className={fieldClass}><option value="">Select scorer</option>{team?.players.map((player) => <option key={player._id} value={player._id}>{player.firstName} {player.lastName}</option>)}</select></label>
      {type === "goal" && <label className="block space-y-1 text-sm"><span>Assist (optional)</span><select value={assistId} onChange={(event) => setAssistId(event.target.value)} className={fieldClass}><option value="">No assist</option>{team?.players.filter((player) => player._id !== scorerId).map((player) => <option key={player._id} value={player._id}>{player.firstName} {player.lastName}</option>)}</select></label>}
      <label className="block space-y-1 text-sm"><span>Goal minute</span><input name="minute" defaultValue={goal?.minute} required pattern={"(0|[1-9][0-9]{0,2})(\\+[1-9][0-9]?)?"} placeholder="34 or 45+2" className={fieldClass} /></label>
      {!team?.players.length && <p className="text-sm text-muted-foreground">Add players to this team before recording a goal.</p>}
      <button disabled={busy || !team?.players.length} className="rounded bg-primary px-4 py-2 font-semibold text-primary-foreground disabled:opacity-50">Save goal</button>
    </form>
  );
}

function SubstitutionForm({ match, substitution, busy, onSave }) {
  const [teamId, setTeamId] = useState(substitution?.teamId || match.homeTeamId?._id || "");
  const [incoming, setIncoming] = useState(substitution?.playerId || "");
  const [outgoing, setOutgoing] = useState(substitution?.relatedPlayerId || "");
  const squad = teamId === match.homeTeamId?._id ? match.homeSquad : match.awaySquad;
  return (
    <form className="space-y-3" onSubmit={(event) => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      onSave({ teamId, playerId: incoming, relatedPlayerId: outgoing, minute: String(form.get("minute")).trim() });
    }}>
      <label className="block space-y-1 text-sm"><span>Team</span><select value={teamId} onChange={(event) => { setTeamId(event.target.value); setIncoming(""); setOutgoing(""); }} className={fieldClass}>{[match.homeTeamId, match.awayTeamId].filter(Boolean).map((team) => <option key={team._id} value={team._id}>{team.teamName}</option>)}</select></label>
      <label className="block space-y-1 text-sm"><span>Player coming off</span><select required value={outgoing} onChange={(event) => setOutgoing(event.target.value)} className={fieldClass}><option value="">Select player</option>{[...(squad?.starters || []), ...(squad?.bench || [])].map((player) => <option key={player.playerId} value={player.playerId}>{player.name}</option>)}</select></label>
      <label className="block space-y-1 text-sm"><span>Player coming on</span><select required value={incoming} onChange={(event) => setIncoming(event.target.value)} className={fieldClass}><option value="">Select substitute</option>{(squad?.bench || []).map((player) => <option key={player.playerId} value={player.playerId}>{player.name}</option>)}</select></label>
      <label className="block space-y-1 text-sm"><span>Match minute</span><input name="minute" defaultValue={substitution?.minute} required pattern={"(0|[1-9][0-9]{0,2})(\\+[1-9][0-9]?)?"} placeholder="34 or 45+2" className={fieldClass} /></label>
      {!squad && <p className="text-sm text-muted-foreground">Select a match squad before recording substitutions.</p>}
      <button disabled={busy || !squad} className="rounded bg-primary px-4 py-2 font-semibold text-primary-foreground disabled:opacity-50">Save substitution</button>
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

export default function StandaloneMatchManagement({ matchId = "", compact = false, onUpdated }) {
  const now = useMatchNow();
  const [teams, setTeams] = useState([]);
  const [formations, setFormations] = useState(["4-3-3"]);
  const [matches, setMatches] = useState([]);
  const [dialog, setDialog] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [teamPage, setTeamPage] = useState(0);
  const [controlTab, setControlTab] = useState("match");
  const matchesUrl = matchId ? `/api/owner/standalone-matches?match=${encodeURIComponent(matchId)}` : "/api/owner/standalone-matches";

  const refresh = useCallback(async () => {
    const [teamResult, matchResult] = await Promise.all([request("/api/owner/standalone-teams"), request(matchesUrl)]);
    setTeams(teamResult.teams);
    setFormations(teamResult.formations);
    setMatches(matchResult.matches);
    return matchResult.matches;
  }, [matchesUrl]);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const [teamResult, matchResult] = await Promise.all([request("/api/owner/standalone-teams"), request(matchesUrl)]);
        if (active) { setTeams(teamResult.teams); setFormations(teamResult.formations); setMatches(matchResult.matches); }
      } catch (loadError) { if (active) setError(loadError.message); }
    }
    load();
    const timer = setInterval(load, 20000);
    return () => { active = false; clearInterval(timer); };
  }, [matchesUrl]);

  async function perform(path, method, data, success, badge) {
    setBusy(true); setError(""); setMessage("");
    let saved = false;
    try {
      if (badge?.size && (!["image/jpeg", "image/png", "image/webp"].includes(badge.type) || badge.size > 5 * 1024 * 1024)) {
        throw new Error("Upload a JPEG, PNG, or WebP image no larger than 5 MB.");
      }
      const result = await request(path, { method, ...(data ? { body: JSON.stringify(data) } : {}) });
      saved = true;
      setDialog(null);
      if (badge?.size) {
        const form = new FormData();
        form.append("file", badge);
        form.append("targetType", "standalone-team-logo");
        form.append("targetId", result.team._id);
        const response = await fetch("/api/uploads/images", { method: "POST", body: form });
        const upload = await response.json();
        if (!response.ok) throw new Error(`Badge upload failed: ${upload.error || "Request failed."}`);
      }
      const updated = await refresh();
      setMessage(success);
      if (matchId) onUpdated?.(matchId, updated.find((match) => match._id === matchId));
    } catch (requestError) {
      setError(saved ? `Saved, but ${requestError.message}` : requestError.message);
      if (saved) {
        try { await refresh(); } catch (refreshError) { setError(`Saved, but ${requestError.message} Refresh failed: ${refreshError.message}`); }
      }
    } finally { setBusy(false); }
  }

  function open(next) { setError(""); setMessage(""); setDialog(next); }
  const currentMatch = dialog?.match ? matches.find((item) => item._id === dialog.match._id) || dialog.match : null;
  const title = dialog?.type === "team" ? (dialog.team ? "Edit team" : "Register team") : dialog?.type === "match" ? (dialog.match ? "Edit match" : "Schedule match") : dialog?.type === "squad" ? "Select match squads" : dialog?.type === "card" ? (dialog.card ? "Edit card" : "Record card") : dialog?.type === "substitution" ? (dialog.substitution ? "Edit substitution" : "Record substitution") : dialog?.goal ? "Edit goal" : "Record goal";
  const lastTeamPage = Math.max(0, Math.ceil(teams.length / 6) - 1);
  const visibleTeamPage = Math.min(teamPage, lastTeamPage);
  const visibleTeams = teams.slice(visibleTeamPage * 6, visibleTeamPage * 6 + 6);
  const scheduledCount = matches.filter((match) => match.status === "scheduled").length;
  const activeCount = matches.filter((match) => !["scheduled", "completed"].includes(match.status)).length;

  function matchActions(match, category = "all") {
    return <div className="flex flex-wrap gap-2">
      {(category === "all" || category === "match") && <>
        <Link href={`/matches/standalone/${match._id}`} className={buttonClass}>Public match</Link>
        {match.status === "scheduled" && <button onClick={() => open({ type: "squad", match })} className={buttonClass}>Match squad</button>}
        {match.status !== "completed" && <button onClick={() => open({ type: "match", match })} className={buttonClass}>Edit match / timing</button>}
        {match.status === "scheduled" && <button disabled={busy} onClick={() => { if (window.confirm("Delete this scheduled match?")) perform(`/api/owner/standalone-matches/${match._id}`, "DELETE", null, "Match deleted."); }} className={buttonClass}>Delete match</button>}
        {match.status !== "scheduled" && match.status !== "completed" && <button disabled={busy} onClick={() => { if (window.confirm("Mark this match as completed?")) perform(`/api/owner/standalone-matches/${match._id}`, "PATCH", { action: "complete" }, "Match completed."); }} className={buttonClass}>End match</button>}
      </>}
      {(category === "all" || category === "goals") && match.status !== "scheduled" && <button onClick={() => open({ type: "goal", match })} className={`${buttonClass} inline-flex items-center gap-2`}><FootballIcon className="size-4" />Record goal</button>}
      {(category === "all" || category === "cards") && match.status !== "scheduled" && <button onClick={() => open({ type: "card", match })} className={`${buttonClass} inline-flex items-center gap-2`}><CardsIcon className="size-4" />Record card</button>}
      {(category === "all" || category === "substitutions") && match.status !== "scheduled" && <button onClick={() => open({ type: "substitution", match })} className={buttonClass}>Record substitution</button>}
    </div>;
  }

  function matchEvents(match, category = "all") {
    return <>
      {(category === "all" || category === "goals") && (match.goals || []).map((goal) => <div key={goal._id} className="flex flex-wrap items-center gap-2 border-t py-2 text-sm"><FootballIcon className="size-4 shrink-0" /><span>{goal.minute}&apos; · {goal.scorerName}{goal.type === "own_goal" ? " (own goal)" : goal.type === "penalty_goal" ? " (penalty)" : ""}{goal.assistName ? ` (assist: ${goal.assistName})` : ""}{goal.type !== "own_goal" ? ` · ${match.goals.filter((item) => item.scorerId === goal.scorerId && item.type !== "own_goal").length} match goals` : ""}</span><button onClick={() => open({ type: "goal", match, goal })} className={buttonClass}>Edit goal</button><button disabled={busy} onClick={() => { if (window.confirm("Remove this goal and adjust the score?")) perform(`/api/owner/standalone-matches/${match._id}`, "PATCH", { action: "delete_goal", goalId: goal._id }, "Goal removed."); }} className={buttonClass}>Delete goal</button></div>)}
      {(category === "all" || category === "cards") && (match.cards || []).map((card) => <div key={card._id} className="flex flex-wrap items-center gap-2 border-t py-2 text-sm"><CardsIcon className="size-4 shrink-0" /><span>{card.minute}&apos; · {card.playerName} · {card.type === "yellow_card" ? "Yellow card" : "Red card"}</span><button onClick={() => open({ type: "card", match, card })} className={buttonClass}>Edit card</button><button disabled={busy} onClick={() => { if (window.confirm("Remove this card?")) perform(`/api/owner/standalone-matches/${match._id}`, "PATCH", { action: "delete_card", cardId: card._id }, "Card removed."); }} className={buttonClass}>Delete card</button></div>)}
      {(category === "all" || category === "substitutions") && (match.substitutions || []).map((item) => <div key={item._id} className="flex flex-wrap items-center gap-2 border-t py-2 text-sm"><span>{item.minute}&apos; · {item.playerName} replaces {item.relatedPlayerName}</span><button onClick={() => open({ type: "substitution", match, substitution: item })} className={buttonClass}>Edit substitution</button><button disabled={busy} onClick={() => { if (window.confirm("Remove this substitution?")) perform(`/api/owner/standalone-matches/${match._id}`, "PATCH", { action: "delete_substitution", substitutionId: item._id }, "Substitution removed."); }} className={buttonClass}>Delete substitution</button></div>)}
    </>;
  }

  return (
    <section className="space-y-6">
      {!compact && <header className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-primary/20 bg-gradient-to-r from-primary/15 via-card to-card p-5 sm:p-6">
        <div><p className="text-xs font-bold uppercase tracking-widest text-primary">System owner workspace</p><h1 className="mt-2 text-2xl font-bold">Teams &amp; matches</h1><p className="mt-1 text-sm text-muted-foreground">Register teams, select squads, schedule matches and manage scores.</p></div>
        <button onClick={() => open({ type: "match" })} className="rounded bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground">Schedule match</button>
      </header>}
      {error && !dialog && <p role="alert" className="rounded border border-destructive/40 p-3 text-sm text-destructive">{error}</p>}
      {message && <p role="status" className="text-sm text-success">{message}</p>}
      {!compact && <div className="grid gap-3 sm:grid-cols-3">
        {[[Users, teams.length, "Registered teams"], [CalendarDays, scheduledCount, "Scheduled matches"], [ClipboardList, activeCount, "Started, not ended"]].map(([Icon, count, label]) => (
          <div key={label} className="flex items-center gap-4 rounded-xl border bg-card p-4"><span className="rounded-lg bg-primary/10 p-3 text-primary"><Icon className="h-5 w-5" aria-hidden="true" /></span><div><p className="text-2xl font-bold">{count}</p><p className="text-sm text-muted-foreground">{label}</p></div></div>
        ))}
      </div>}
      {!compact && <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_230px]">
        <section className="overflow-hidden rounded-xl border bg-card">
          <div className="flex flex-wrap items-center justify-between gap-2 p-4"><h2 className="flex items-center gap-2 font-semibold"><Users className="h-5 w-5 text-primary" aria-hidden="true" /> Registered teams ({teams.length})</h2><button onClick={() => open({ type: "team" })} className={buttonClass}>Register team</button></div>
          <div className="overflow-x-auto"><table className="w-full min-w-[620px] text-left text-sm">
            <thead className="bg-secondary text-muted-foreground"><tr><th className="p-3">Team</th><th className="p-3">Location</th><th className="p-3">Players</th><th className="p-3">Formation</th><th className="p-3">Actions</th></tr></thead>
            <tbody>{visibleTeams.map((team) => <tr key={team._id} className="border-t"><td className="p-3"><div className="flex items-center gap-2">{team.logoUrl && <Image src={team.logoUrl} alt="" width={28} height={28} className="h-7 w-7 object-contain" />}<span className="font-medium">{team.teamName}</span></div></td><td className="p-3 text-muted-foreground">{[team.county, team.subCounty, team.constituency, team.ward].filter(Boolean).join(", ")}</td><td className="p-3">{team.players.length}</td><td className="p-3">{team.formation}</td><td className="p-3"><div className="flex gap-2"><button aria-label={`Edit ${team.teamName}`} onClick={() => open({ type: "team", team })} className={buttonClass}>Edit</button><button aria-label={`Delete ${team.teamName}`} disabled={busy} onClick={() => { if (window.confirm(`Delete ${team.teamName}? Teams used in matches cannot be deleted.`)) perform(`/api/owner/standalone-teams/${team._id}`, "DELETE", null, "Team deleted."); }} className={buttonClass}>Delete</button></div></td></tr>)}</tbody>
          </table></div>
          {!teams.length ? <p className="p-4 text-sm text-muted-foreground">No teams registered yet.</p> : <div className="flex items-center justify-between border-t p-3 text-sm text-muted-foreground"><span>Showing {visibleTeamPage * 6 + 1}–{Math.min((visibleTeamPage + 1) * 6, teams.length)} of {teams.length} teams</span><div className="flex gap-2"><button disabled={visibleTeamPage === 0} onClick={() => setTeamPage(visibleTeamPage - 1)} className={buttonClass}>Previous</button><button disabled={visibleTeamPage >= lastTeamPage} onClick={() => setTeamPage(visibleTeamPage + 1)} className={buttonClass}>Next</button></div></div>}
        </section>
        <aside className="space-y-3 rounded-xl border border-primary/20 bg-primary/5 p-4">
          <h2 className="font-semibold">Quick actions</h2>
          <button onClick={() => open({ type: "match" })} className="flex w-full items-center gap-2 rounded bg-primary px-3 py-2 text-left text-sm font-semibold text-primary-foreground"><CalendarDays className="h-4 w-4" aria-hidden="true" />Schedule match</button>
          <button onClick={() => open({ type: "team" })} className="flex w-full items-center gap-2 rounded border bg-card px-3 py-2 text-left text-sm font-semibold"><Users className="h-4 w-4 text-primary" aria-hidden="true" />Register team</button>
          <Link href="/owner/competition" className="flex items-center gap-2 rounded border bg-card px-3 py-2 text-sm font-semibold"><Trophy className="h-4 w-4 text-primary" aria-hidden="true" />Competition operations</Link>
          <Link href="/owner/live" className="flex items-center gap-2 rounded border bg-card px-3 py-2 text-sm font-semibold"><Radio className="h-4 w-4 text-primary" aria-hidden="true" />Live broadcasts</Link>
          <Link href="/owner/highlights" className="flex items-center gap-2 rounded border bg-card px-3 py-2 text-sm font-semibold"><ClipboardList className="h-4 w-4 text-primary" aria-hidden="true" />Sports highlights</Link>
        </aside>
      </div>}
      <section id="matches" className="overflow-hidden rounded-xl border bg-card">
        <div className="flex flex-wrap items-center justify-between gap-2 p-4"><h2 className="flex items-center gap-2 font-semibold"><CalendarDays className="h-5 w-5 text-primary" aria-hidden="true" /> {compact ? "Match controls" : "Matches"}</h2>{!compact && <div className="flex gap-2">{matchId && <Link href="/owner/standalone-matches#matches" className={buttonClass}>Show recent matches</Link>}<button onClick={() => open({ type: "match" })} className={buttonClass}>Schedule match</button></div>}</div>
        {compact ? matches.map((match) => <div key={match._id} className="space-y-4 p-4">
          <MatchControlNavigation value={controlTab} onChange={setControlTab} substitutions />
          {controlTab !== "events" && matchActions(match, controlTab)}
          {controlTab !== "match" && <div>
            <h3 className="mb-2 font-semibold">{controlTab === "goals" ? "Goals" : controlTab === "cards" ? "Cards" : controlTab === "substitutions" ? "Substitutions" : "Match events"}</h3>
            {(controlTab === "goals" ? match.goals?.length : controlTab === "cards" ? match.cards?.length : controlTab === "substitutions" ? match.substitutions?.length : match.goals?.length || match.cards?.length || match.substitutions?.length)
              ? matchEvents(match, controlTab === "events" ? "all" : controlTab)
              : <p className="text-sm text-muted-foreground">No {controlTab === "goals" ? "goals" : controlTab === "cards" ? "cards" : controlTab === "substitutions" ? "substitutions" : "match events"} recorded.</p>}
            {match.status === "scheduled" && controlTab !== "events" && <p className="mt-2 text-sm text-muted-foreground">Events can be recorded after kickoff.</p>}
          </div>}
        </div>) : <div className="overflow-x-auto"><table className="w-full min-w-[850px] text-left text-sm">
          <thead className="bg-secondary text-muted-foreground"><tr><th className="p-3">Match</th><th className="p-3">Date &amp; time</th><th className="p-3">Venue</th><th className="p-3">Status</th><th className="p-3">Actions</th></tr></thead>
          <tbody>{matches.map((match) => <Fragment key={match._id}>
            <tr className="border-t align-top"><td className="p-3 font-medium">{match.homeTeamId?.teamName} {match.homeScore} – {match.awayScore} {match.awayTeamId?.teamName}</td><td className="p-3">{new Date(match.kickoffAt).toLocaleString()}</td><td className="p-3">{match.venue}</td><td className="p-3"><MatchStatus match={match} now={now} standalone className="text-xs font-bold tabular-nums" /></td><td className="p-3">{matchActions(match)}</td></tr>
            {(match.goals?.length > 0 || match.cards?.length > 0 || match.substitutions?.length > 0) && <tr><td colSpan={5} className="px-3 pb-3">{matchEvents(match)}</td></tr>}
          </Fragment>)}</tbody>
        </table></div>}
        {!matches.length && <p className="p-4 text-sm text-muted-foreground">No matches scheduled.</p>}
        {matches.length === 200 && <p className="border-t p-3 text-xs text-muted-foreground">Showing the latest 200 matches. Match counts above reflect this list.</p>}
      </section>
      <Dialog open={Boolean(dialog)} onOpenChange={(openState) => { if (!openState && !busy) setDialog(null); }}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader><DialogTitle>{title}</DialogTitle><DialogDescription>{dialog?.type === "team" ? "Enter the team, location and players." : dialog?.type === "match" ? "Configure the fixture and match timing." : dialog?.type === "squad" ? "Choose the players for each side of this match." : dialog?.type === "card" ? "Choose the player, card and match minute." : dialog?.type === "substitution" ? "Choose the squad players and match minute." : "Choose the scorer, optional assist and exact match minute."}</DialogDescription></DialogHeader>
          {error && <p role="alert" className="rounded border border-destructive/40 p-3 text-sm text-destructive">{error}</p>}
          {dialog?.type === "team" && <TeamForm team={dialog.team} formations={formations} busy={busy} onSave={(data, badge) => perform(dialog.team ? `/api/owner/standalone-teams/${dialog.team._id}` : "/api/owner/standalone-teams", dialog.team ? "PATCH" : "POST", data, "Team saved.", badge)} />}
          {dialog?.type === "match" && <MatchForm match={dialog.match} teams={teams} busy={busy} onSave={(data) => perform(dialog.match ? `/api/owner/standalone-matches/${dialog.match._id}` : "/api/owner/standalone-matches", dialog.match ? "PATCH" : "POST", dialog.match ? { ...data, action: "edit" } : data, "Match saved.")} />}
          {dialog?.type === "squad" && currentMatch && <SquadForm match={currentMatch} teams={teams} busy={busy} onSave={(data) => perform(`/api/owner/standalone-matches/${currentMatch._id}`, "PATCH", { ...data, action: "set_squads" }, "Match squads saved.")} />}
          {dialog?.type === "goal" && currentMatch && <GoalForm match={currentMatch} goal={dialog.goal} teams={teams} busy={busy} onSave={(data) => perform(`/api/owner/standalone-matches/${currentMatch._id}`, "PATCH", { ...data, action: dialog.goal ? "edit_goal" : "add_goal", ...(dialog.goal ? { goalId: dialog.goal._id } : {}) }, "Goal saved.")} />}
          {dialog?.type === "card" && currentMatch && <CardForm match={currentMatch} card={dialog.card} teams={teams} busy={busy} onSave={(data) => perform(`/api/owner/standalone-matches/${currentMatch._id}`, "PATCH", { ...data, action: dialog.card ? "edit_card" : "add_card", ...(dialog.card ? { cardId: dialog.card._id } : {}) }, "Card saved.")} />}
          {dialog?.type === "substitution" && currentMatch && <SubstitutionForm match={currentMatch} substitution={dialog.substitution} busy={busy} onSave={(data) => perform(`/api/owner/standalone-matches/${currentMatch._id}`, "PATCH", { ...data, action: dialog.substitution ? "edit_substitution" : "add_substitution", ...(dialog.substitution ? { substitutionId: dialog.substitution._id } : {}) }, "Substitution saved.")} />}
        </DialogContent>
      </Dialog>
    </section>
  );
}
