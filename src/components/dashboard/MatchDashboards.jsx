"use client";

import Link from "next/link";
import Image from "next/image";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CardsIcon, FootballIcon, MatchControlNavigation } from "@/components/dashboard/MatchIcons";
import MatchStatus, { useMatchNow } from "@/components/MatchStatus";
import { getMatchPlayersOnPitch } from "@/app/lib/match-logic.mjs";
import { startScoreboardRefresh } from "@/app/lib/public-scoreboard.mjs";
import YouTubeMatchBroadcast from "@/components/live/YouTubeMatchBroadcast";

async function request(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...(options.headers || {}),
    },
  });
  const result = await response.json();
  if (!response.ok) {
    const error = new Error(result.error || "Request failed.");
    error.details = result.details;
    throw error;
  }
  return result;
}

function objectId(value) {
  return value?._id || value;
}

function dateTimeValue(value) {
  if (!value) return "";
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 16);
}

function isoDateTime(value) {
  return value ? new Date(value).toISOString() : "";
}

function ErrorMessage({ children }) {
  return children ? <p role="alert" className="text-sm text-destructive">{children}</p> : null;
}

function RuleSettingsForm({ tournament, busy, onSave }) {
  const rules = tournament.matchRules || {};
  async function submit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const tieBreakers = form.getAll("tieBreaker");
    const next = {
      ...rules,
      matchDurationMinutes: Number(form.get("matchDurationMinutes")),
      halfTimeMinutes: Number(form.get("halfTimeMinutes")),
      extraTimeMinutes: Number(form.get("extraTimeMinutes")),
      penaltiesEnabled: form.get("penaltiesEnabled") === "on",
      squadSize: Number(form.get("squadSize")),
      substitutions: Number(form.get("substitutions")),
      pointsForWin: Number(form.get("pointsForWin")),
      pointsForDraw: Number(form.get("pointsForDraw")),
      pointsForLoss: Number(form.get("pointsForLoss")),
      groupCount: Number(form.get("groupCount")),
      qualifyingTeamsPerGroup: Number(form.get("qualifyingTeamsPerGroup")),
      walkoverGoals: Number(form.get("walkoverGoals")),
      schedulingBufferMinutes: Number(form.get("schedulingBufferMinutes")),
      tieBreakers,
      suspensionRules: form.get("suspensionRules"),
      walkoverRules: form.get("walkoverRules"),
      postponementRules: form.get("postponementRules"),
    };
    await onSave(next);
  }
  return (
    <details className="rounded-lg border p-4">
      <summary className="cursor-pointer font-semibold">Match rules and competition settings</summary>
      <form onSubmit={submit} className="mt-4 grid gap-3 md:grid-cols-3">
        {[
          ["matchDurationMinutes", "Match duration (minutes)", 20, 180],
          ["halfTimeMinutes", "Half-time interval (minutes)", 0, 60],
          ["extraTimeMinutes", "Extra time (minutes)", 0, 60],
          ["squadSize", "Match squad size", 11, 40],
          ["substitutions", "Substitutions allowed", 0, 15],
          ["pointsForWin", "Points for a win", 0, 10],
          ["pointsForDraw", "Points for a draw", 0, 10],
          ["pointsForLoss", "Points for a loss", 0, 10],
          ["groupCount", "Group count", 2, 16],
          ["qualifyingTeamsPerGroup", "Qualifiers per group", 1, 8],
          ["walkoverGoals", "Walkover goals awarded", 0, 20],
          ["schedulingBufferMinutes", "Scheduling buffer (minutes)", 0, 180],
        ].map(([field, label, min, max]) => (
          <label key={field} className="space-y-1 text-sm">
            <span>{label}</span>
            <input
              name={field}
              type="number"
              min={min}
              max={max}
              required
              defaultValue={rules[field]}
              className="w-full rounded border bg-background px-3 py-2"
            />
          </label>
        ))}
        <label className="flex items-center gap-2 text-sm">
          <input name="penaltiesEnabled" type="checkbox" defaultChecked={rules.penaltiesEnabled} />
          Penalties allowed for knockout ties
        </label>
        <fieldset className="space-y-1 text-sm md:col-span-2">
          <legend>Tie-breakers (ordered by priority)</legend>
          {[
            ["goal_difference", "Goal difference"],
            ["goals_for", "Goals scored"],
            ["head_to_head", "Head-to-head"],
            ["wins", "Wins"],
            ["fair_play", "Fair play"],
          ].map(([value, label]) => (
            <label key={value} className="mr-4 inline-flex items-center gap-1">
              <input
                type="checkbox"
                name="tieBreaker"
                value={value}
                defaultChecked={(rules.tieBreakers || []).includes(value)}
              />
              {label}
            </label>
          ))}
        </fieldset>
        {[
          ["suspensionRules", "Suspension rules"],
          ["walkoverRules", "Walkover rules"],
          ["postponementRules", "Postponement rules"],
        ].map(([field, label]) => (
          <label key={field} className="space-y-1 text-sm md:col-span-3">
            <span>{label}</span>
            <textarea name={field} maxLength={2000} defaultValue={rules[field] || ""} rows={2} className="w-full rounded border bg-background px-3 py-2" />
          </label>
        ))}
        <button disabled={busy} className="rounded bg-primary px-4 py-2 text-primary-foreground disabled:opacity-50 md:col-span-3">
          Save match rules
        </button>
      </form>
    </details>
  );
}

function MatchRow({
  match,
  canManage,
  canControl,
  busy,
  officials,
  onReschedule,
  onAssignOfficial,
  now,
}) {
  const [kickoffAt, setKickoffAt] = useState(dateTimeValue(match.kickoffAt));
  const [venue, setVenue] = useState(match.venue || "");
  const home = match.homeTeamId?.teamName || "TBD";
  const away = match.awayTeamId?.teamName || (match.status === "bye" ? "BYE" : "TBD");
  return (
    <li className="space-y-3 rounded border p-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-semibold">{home} {match.status === "completed" ? ` ${match.homeScore} – ${match.awayScore} ` : " vs. "} {away}</p>
          <p className="text-xs text-muted-foreground">
            {match.stage.replace("_", " ")}{match.groupCode ? ` · Group ${match.groupCode}` : ""} · Round {match.roundNumber} · <MatchStatus match={match} now={now} className="font-semibold tabular-nums" />
          </p>
          <p className="text-xs text-muted-foreground">
            {match.kickoffAt ? new Date(match.kickoffAt).toLocaleString() : "Kick-off not scheduled"} · {match.venue || "Venue not set"}
          </p>
          {match.assignedOfficials?.length > 0 && (
            <p className="text-xs text-muted-foreground">
              Officials: {match.assignedOfficials.map(({ userId }) => userId?.name || "Assigned official").join(", ")}
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-3 text-sm">
          {match.status !== "bye" && (
            <>
              <Link className="text-primary underline" href={`/matches/${match._id}`}>Live centre</Link>
              <Link className="text-primary underline" href={`/matches/${match._id}/lineups`}>Match lineups</Link>
              {canControl && match.published && (
                <Link className="text-primary underline" href={`/matches/${match._id}/control`}>Control match</Link>
              )}
            </>
          )}
        </div>
      </div>
      {canManage && ["draft", "scheduled", "postponed"].includes(match.status) && (
        <>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              onReschedule(match._id, kickoffAt, venue);
            }}
            className="flex flex-wrap gap-2 border-t pt-3"
          >
            <label className="sr-only" htmlFor={`kickoff-${match._id}`}>Kick-off</label>
            <input id={`kickoff-${match._id}`} type="datetime-local" required value={kickoffAt} onChange={(event) => setKickoffAt(event.target.value)} className="rounded border bg-background px-2 py-1 text-sm" />
            <label className="sr-only" htmlFor={`venue-${match._id}`}>Venue</label>
            <input id={`venue-${match._id}`} required value={venue} onChange={(event) => setVenue(event.target.value)} className="rounded border bg-background px-2 py-1 text-sm" placeholder="Venue" />
            <button disabled={busy} className="rounded border px-3 py-1 text-sm disabled:opacity-50">Reschedule / resolve conflict</button>
          </form>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              onAssignOfficial(
                match._id,
                new FormData(event.currentTarget).get("refereeUserId")
              );
            }}
            className="flex flex-wrap items-center gap-2"
          >
            <label className="text-sm" htmlFor={`referee-${match._id}`}>Referee</label>
            <select
              key={`${match._id}-${match.refereeUserId?._id || match.refereeUserId || ""}`}
              name="refereeUserId"
              id={`referee-${match._id}`}
              defaultValue={match.refereeUserId?._id || match.refereeUserId || ""}
              className="rounded border bg-background px-2 py-1 text-sm"
            >
              <option value="">Not assigned</option>
              {officials.map((official) => (
                <option key={official._id} value={official._id}>{official.name}</option>
              ))}
            </select>
            <button disabled={busy} className="rounded border px-3 py-1 text-sm disabled:opacity-50">Save referee</button>
          </form>
        </>
      )}
    </li>
  );
}

export function FixturesDashboard({ tournamentId, role }) {
  const now = useMatchNow();
  const canManage = ["system_owner", "tournament_organizer"].includes(role);
  const [tournament, setTournament] = useState(null);
  const [matches, setMatches] = useState([]);
  const [teams, setTeams] = useState([]);
  const [officials, setOfficials] = useState([]);
  const [conflicts, setConflicts] = useState([]);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const refreshGeneration = useRef(0);

  const refresh = useCallback(async () => {
    const requestGeneration = ++refreshGeneration.current;
    const [tournamentResult, matchesResult, teamsResult] = await Promise.all([
      request(`/api/tournaments/${tournamentId}`),
      request(`/api/tournaments/${tournamentId}/matches`),
      request(`/api/tournaments/${tournamentId}/teams`),
    ]);
    if (requestGeneration !== refreshGeneration.current) return;
    setTournament(tournamentResult.tournament);
    setMatches(matchesResult.matches);
    setConflicts(matchesResult.conflicts);
    setTeams(teamsResult.teams.filter(({ status }) => status === "approved"));
  }, [tournamentId]);

  useEffect(() => {
    let active = true;
    Promise.all([
      request(`/api/tournaments/${tournamentId}`),
      request(`/api/tournaments/${tournamentId}/matches`),
      request(`/api/tournaments/${tournamentId}/teams`),
      ...(canManage ? [request(`/api/tournaments/${tournamentId}/officials`)] : []),
    ])
      .then(([tournamentResult, matchesResult, teamsResult, officialsResult]) => {
        if (!active) return;
        setTournament(tournamentResult.tournament);
        setMatches(matchesResult.matches);
        setConflicts(matchesResult.conflicts);
        setTeams(teamsResult.teams.filter(({ status }) => status === "approved"));
        setOfficials(officialsResult?.officials || []);
      })
      .catch((requestError) => {
        if (active) setError(requestError.message);
      });
    return () => {
      active = false;
    };
  }, [tournamentId, canManage]);

  useEffect(() => {
    if (busy) return undefined;
    const timer = setInterval(() => {
      if (!document.hidden) refresh().catch((requestError) => setError(requestError.message));
    }, 20_000);
    return () => clearInterval(timer);
  }, [busy, refresh]);

  async function run(action, body, successMessage) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await request(`/api/tournaments/${tournamentId}/matches`, {
        method: action === "generate" || action === "create" ? "POST" : "PATCH",
        body: JSON.stringify({ action, ...body }),
      });
      setMessage(successMessage);
      await refresh();
    } catch (requestError) {
      setError(requestError.message);
      if (requestError.details?.conflicts) setConflicts(requestError.details.conflicts);
      await refresh().catch(() => {});
    } finally {
      setBusy(false);
    }
  }

  async function saveRules(matchRules) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const { tournament: updated } = await request(`/api/tournaments/${tournamentId}`, {
        method: "PATCH",
        body: JSON.stringify({ matchRules }),
      });
      setTournament(updated);
      setMessage("Match rules saved.");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  async function assignOfficial(matchId, refereeUserId) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await request(`/api/tournaments/${tournamentId}/officials`, {
        method: "PATCH",
        body: JSON.stringify({ matchId, refereeUserId }),
      });
      setMessage("Match referee assigned.");
      await refresh();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  if (error && !tournament) return <ErrorMessage>{error}</ErrorMessage>;
  if (!tournament) return <p className="text-sm text-muted-foreground">Loading fixtures…</p>;

  return (
    <section className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold">{tournament.name} · Fixtures</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {tournament.competitionFormat.replace("_", " ")} · {matches.length} fixtures · {tournament.status}
        </p>
      </header>
      <ErrorMessage>{error}</ErrorMessage>
      {message && <p role="status" className="text-sm text-green-700">{message}</p>}
      {canManage && <RuleSettingsForm tournament={tournament} busy={busy} onSave={saveRules} />}
      {canManage && matches.length === 0 && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            run("generate", {
              startAt: isoDateTime(form.get("startAt")),
              intervalMinutes: Number(form.get("intervalMinutes")),
              refereeUserId: form.get("refereeUserId") || undefined,
            }, "Fixtures generated in draft. Review conflicts and publish when ready.");
          }}
          className="grid gap-3 rounded-lg border p-4 md:grid-cols-3"
        >
          <h2 className="font-semibold md:col-span-3">Generate fixtures automatically</h2>
          <label className="space-y-1 text-sm">
            <span>First kick-off</span>
            <input name="startAt" type="datetime-local" required className="w-full rounded border bg-background px-3 py-2" />
          </label>
          <label className="space-y-1 text-sm">
            <span>Minutes between fixtures</span>
            <input name="intervalMinutes" type="number" min="30" max="600" defaultValue={
              tournament.matchRules.matchDurationMinutes +
              tournament.matchRules.halfTimeMinutes +
              tournament.matchRules.schedulingBufferMinutes
            } className="w-full rounded border bg-background px-3 py-2" />
          </label>
          <label className="space-y-1 text-sm">
            <span>Default referee</span>
            <select name="refereeUserId" className="w-full rounded border bg-background px-3 py-2">
              <option value="">Not assigned</option>
              {officials.map((official) => <option key={official._id} value={official._id}>{official.name} · {official.email}</option>)}
            </select>
          </label>
          <button disabled={busy || teams.length < 2} className="rounded bg-primary px-4 py-2 text-primary-foreground disabled:opacity-50 md:col-span-3">
            Generate {teams.length} team fixtures
          </button>
        </form>
      )}
      {canManage && (
        <details className="rounded-lg border p-4">
          <summary className="cursor-pointer font-semibold">Create a manual fixture</summary>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              const form = new FormData(event.currentTarget);
              run("create", {
                homeTeamId: form.get("homeTeamId"),
                awayTeamId: form.get("awayTeamId"),
                roundNumber: Number(form.get("roundNumber")),
                stage: form.get("stage"),
                groupCode: form.get("groupCode"),
                kickoffAt: isoDateTime(form.get("kickoffAt")),
                venue: form.get("venue"),
                refereeUserId: form.get("refereeUserId") || undefined,
              }, "Draft fixture created. Review and publish it when ready.");
            }}
            className="mt-4 grid gap-3 md:grid-cols-3"
          >
            <label className="space-y-1 text-sm"><span>Home team</span><select name="homeTeamId" required className="w-full rounded border bg-background px-3 py-2"><option value="">Select</option>{teams.map((team) => <option key={team._id} value={team._id}>{team.teamName}</option>)}</select></label>
            <label className="space-y-1 text-sm"><span>Away team</span><select name="awayTeamId" required className="w-full rounded border bg-background px-3 py-2"><option value="">Select</option>{teams.map((team) => <option key={team._id} value={team._id}>{team.teamName}</option>)}</select></label>
            <label className="space-y-1 text-sm"><span>Round</span><input name="roundNumber" type="number" min="1" defaultValue="1" required className="w-full rounded border bg-background px-3 py-2" /></label>
            <label className="space-y-1 text-sm"><span>Stage</span><select name="stage" className="w-full rounded border bg-background px-3 py-2"><option value="league">League</option><option value="group_stage">Group stage</option><option value="knockout">Knockout</option></select></label>
            <label className="space-y-1 text-sm"><span>Group (optional)</span><input name="groupCode" maxLength="4" className="w-full rounded border bg-background px-3 py-2" /></label>
            <label className="space-y-1 text-sm"><span>Kick-off</span><input name="kickoffAt" type="datetime-local" required className="w-full rounded border bg-background px-3 py-2" /></label>
            <label className="space-y-1 text-sm"><span>Venue</span><select name="venue" required className="w-full rounded border bg-background px-3 py-2"><option value="">Select</option>{tournament.venues.map((venue) => <option key={venue} value={venue}>{venue}</option>)}</select></label>
            <label className="space-y-1 text-sm"><span>Referee</span><select name="refereeUserId" className="w-full rounded border bg-background px-3 py-2"><option value="">Not assigned</option>{officials.map((official) => <option key={official._id} value={official._id}>{official.name}</option>)}</select></label>
            <button disabled={busy || teams.length < 2} className="rounded bg-primary px-4 py-2 text-primary-foreground disabled:opacity-50">Create fixture</button>
          </form>
        </details>
      )}
      {canManage && matches.some(({ status }) => status === "draft") && (
        <button
          disabled={busy}
          onClick={() => run("publish", {}, "Fixtures published.")}
          className="rounded bg-primary px-4 py-2 text-primary-foreground disabled:opacity-50"
        >
          Publish draft fixtures
        </button>
      )}
      {conflicts.length > 0 && (
        <div role="alert" className="rounded border border-amber-500 p-3 text-sm">
          {conflicts.length} scheduling conflict(s) need organizer resolution before publishing.
        </div>
      )}
      <ul className="space-y-3">
        {matches.map((match) => (
          <MatchRow key={match._id} match={match} now={now} canManage={canManage} canControl={canManage || role === "match_official"} busy={busy} officials={officials} onAssignOfficial={assignOfficial} onReschedule={(matchId, kickoffAt, venue) =>
            run("reschedule", { matchId, kickoffAt: isoDateTime(kickoffAt), venue, reason: "Organizer rescheduled fixture." }, "Fixture rescheduled.")
          } />
        ))}
        {!matches.length && <li className="rounded border p-4 text-sm text-muted-foreground">No fixtures have been created yet.</li>}
      </ul>
    </section>
  );
}

function PlayerOption({ player }) {
  return `${player.fullName} · #${player.jerseyNumber}${player.playingPosition ? ` · ${player.playingPosition}` : ""}`;
}

function TeamLineupForm({ matchId, team, lineup, editable, onSaved }) {
  const teamId = objectId(team);
  const [players, setPlayers] = useState([]);
  const [starters, setStarters] = useState((lineup?.starters || []).map(objectId));
  const [substitutes, setSubstitutes] = useState((lineup?.substitutes || []).map(objectId));
  const [captainId, setCaptainId] = useState(objectId(lineup?.captain) || "");
  const [formation, setFormation] = useState(lineup?.formation || "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setStarters((lineup?.starters || []).map(objectId));
    setSubstitutes((lineup?.substitutes || []).map(objectId));
    setCaptainId(objectId(lineup?.captain) || "");
    setFormation(lineup?.formation || "");
  }, [teamId, lineup]);

  useEffect(() => {
    let active = true;
    request(`/api/teams/${teamId}/players`)
      .then(({ players: roster }) => {
        if (active) setPlayers(roster.filter(
          (player) => player.status === "verified" && player.duplicateReviewStatus !== "flagged"
        ));
      })
      .catch((requestError) => {
        if (active) setError(requestError.message);
      });
    return () => {
      active = false;
    };
  }, [teamId]);

  function handleMultiSelect(event, setSelected) {
    setSelected(Array.from(event.target.selectedOptions, (option) => option.value));
  }

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await request(`/api/matches/${matchId}/lineups`, {
        method: "PUT",
        body: JSON.stringify({
          teamId,
          starterIds: starters,
          substituteIds: substitutes,
          captainId,
          formation,
        }),
      });
      await onSaved();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3 rounded border p-4">
      <h2 className="font-semibold">{team.teamName || "Team"} lineup</h2>
      {error && <ErrorMessage>{error}</ErrorMessage>}
      <div className="grid gap-3 md:grid-cols-2">
        <label className="space-y-1 text-sm">
          <span>Starting XI (select 11)</span>
          <select multiple size={8} disabled={!editable} value={starters} onChange={(event) => handleMultiSelect(event, setStarters)} className="w-full rounded border bg-background p-2">
            {players.map((player) => <option key={player._id} value={player._id}>{PlayerOption({ player })}</option>)}
          </select>
        </label>
        <label className="space-y-1 text-sm">
          <span>Substitutes (up to 7)</span>
          <select multiple size={8} disabled={!editable} value={substitutes} onChange={(event) => handleMultiSelect(event, setSubstitutes)} className="w-full rounded border bg-background p-2">
            {players.filter(({ _id }) => !starters.includes(_id)).map((player) => <option key={player._id} value={player._id}>{PlayerOption({ player })}</option>)}
          </select>
        </label>
      </div>
      <div className="flex flex-wrap gap-3">
        <label className="space-y-1 text-sm"><span>Captain</span><select disabled={!editable} value={captainId} onChange={(event) => setCaptainId(event.target.value)} required className="ml-2 rounded border bg-background px-3 py-2"><option value="">Select starter</option>{players.filter(({ _id }) => starters.includes(_id)).map((player) => <option key={player._id} value={player._id}>{PlayerOption({ player })}</option>)}</select></label>
        <label className="space-y-1 text-sm"><span>Formation</span><input disabled={!editable} value={formation} onChange={(event) => setFormation(event.target.value)} placeholder="4-3-3" className="ml-2 rounded border bg-background px-3 py-2" /></label>
      </div>
      {editable && <button disabled={busy} className="rounded bg-primary px-4 py-2 text-primary-foreground disabled:opacity-50">Submit lineup</button>}
      {!editable && <p className="text-xs text-muted-foreground">Official lineup: {starters.length} starters · {substitutes.length} substitutes · Formation {formation || "not set"}</p>}
    </form>
  );
}

export function MatchLineupsDashboard({ matchId, role }) {
  const now = useMatchNow();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [receivedAt, setReceivedAt] = useState(0);
  const refreshGeneration = useRef(0);
  const refresh = useCallback(async () => {
    const requestGeneration = ++refreshGeneration.current;
    const result = await request(`/api/matches/${matchId}/lineups`);
    if (requestGeneration === refreshGeneration.current) {
      setReceivedAt(Date.now());
      setData(result);
    }
  }, [matchId]);
  useEffect(() => {
    refresh().catch((requestError) => setError(requestError.message));
  }, [refresh]);

  useEffect(() => {
    if (busy) return undefined;
    let active = true;
    const timer = setInterval(() => {
      if (document.hidden) return;
      const requestGeneration = ++refreshGeneration.current;
      request(`/api/matches/${matchId}/lineups`)
        .then((result) => {
          if (active && requestGeneration === refreshGeneration.current) {
            setReceivedAt(Date.now());
            setData((current) => current ? { ...current, match: result.match } : current);
          }
        })
        .catch((requestError) => { if (active) setError(requestError.message); });
    }, 20_000);
    return () => { active = false; clearInterval(timer); };
  }, [busy, matchId]);

  async function save() {
    await refresh();
    setMessage("Lineup submitted.");
  }

  async function confirmSheet() {
    setBusy(true);
    setError("");
    try {
      await request(`/api/matches/${matchId}/lineups`, {
        method: "PATCH",
        body: JSON.stringify({ action: "confirm" }),
      });
      await refresh();
      setMessage("Final match sheet confirmed.");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  if (!data) return <ErrorMessage>{error || "Loading match lineups…"}</ErrorMessage>;
  const editable = ["draft", "scheduled"].includes(data.match.status) && !data.match.matchSheetConfirmed;
  const canConfirm = ["system_owner", "tournament_organizer", "match_official"].includes(role);
  const teams = [
    ...(data.home ? [{ team: data.home.team, lineup: data.home.lineup }] : []),
    ...(data.away ? [{ team: data.away.team, lineup: data.away.lineup }] : []),
  ];
  return (
    <section className="space-y-5">
      <header>
        <h1 className="text-2xl font-bold">{data.match.homeTeam?.teamName} vs. {data.match.awayTeam?.teamName} · Match lineups</h1>
        <p className="text-sm text-muted-foreground">Status: <MatchStatus match={data.match} now={now} receivedAt={receivedAt} className="font-semibold tabular-nums" />{data.match.matchSheetConfirmed ? " · Match sheet confirmed" : " · Awaiting match-sheet confirmation"}</p>
      </header>
      <ErrorMessage>{error}</ErrorMessage>
      {message && <p role="status" className="text-sm text-green-700">{message}</p>}
      <div className="space-y-4">
        {teams.map(({ team, lineup }) => (
          <TeamLineupForm
            key={objectId(team)}
            matchId={matchId}
            team={team}
            lineup={lineup}
            editable={editable}
            onSaved={save}
          />
        ))}
      </div>
      {canConfirm && editable && teams.length === 2 && (
        <button disabled={busy} onClick={confirmSheet} className="rounded bg-primary px-4 py-2 text-primary-foreground disabled:opacity-50">
          Confirm final match sheet
        </button>
      )}
    </section>
  );
}

export function PublicMatchCentre({ matchId }) {
  const now = useMatchNow();
  const [state, setState] = useState(null);
  const [error, setError] = useState("");
  const [receivedAt, setReceivedAt] = useState(0);
  const refresh = useCallback(async () => {
    const result = await request(`/api/matches/${matchId}`);
    setReceivedAt(Date.now());
    setState(result);
  }, [matchId]);
  useEffect(() => {
    let active = true;
    let source;
    request(`/api/matches/${matchId}`)
      .then((result) => {
        if (!active) return;
        setReceivedAt(Date.now());
        setState(result);
        const after = result.events.at(-1)?._id || "";
        source = new EventSource(`/api/matches/${matchId}/stream${after ? `?after=${after}` : ""}`);
        source.addEventListener("match-update", () => {
          refresh().catch((requestError) => {
            if (active) setError(requestError.message);
          });
        });
        source.onerror = () => {
          if (active) setError("Live connection interrupted. Reconnecting…");
        };
        source.onopen = () => {
          if (active) setError("");
        };
      })
      .catch((requestError) => {
        if (active) setError(requestError.message);
      });
    return () => {
      active = false;
      source?.close();
    };
  }, [matchId, refresh]);

  if (error && !state) return <ErrorMessage>{error}</ErrorMessage>;
  if (!state) return <p className="text-sm text-muted-foreground">Loading live match…</p>;
  const { match, events, tournament } = state;
  const activeEvents = events.filter(({ voidedAt }) => !voidedAt);
  const scoreHome = match.homeScore ?? 0;
  const scoreAway = match.awayScore ?? 0;
  return (
    <section className="mx-auto max-w-4xl space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm text-muted-foreground">{tournament.name}</p>
          <h1 className="text-2xl font-bold">{match.homeTeam?.teamName} vs. {match.awayTeam?.teamName}</h1>
          <p className="text-sm text-muted-foreground">{match.venue} · {match.kickoffAt ? new Date(match.kickoffAt).toLocaleString() : "Kick-off pending"}</p>
        </div>
        <Link href={`/tournaments/${tournament._id}/standings`} className="text-sm text-primary underline">Standings</Link>
        <Link href={`/tournaments/${tournament._id}/matches`} className="text-sm text-primary underline">Fixtures</Link>
      </header>
      <div className="rounded-xl border p-6 text-center">
        <div className="mb-3 flex items-center justify-center gap-8">
          {[match.homeTeam, match.awayTeam].map((team, index) => team?.logoUrl
            ? <Image key={team._id || index} src={team.logoUrl} alt={`${team.teamName} badge`} width={48} height={48} className="h-12 w-12 object-contain" />
            : <span key={team?._id || index} className="text-sm font-semibold">{team?.teamName || "Team"}</span>)}
        </div>
        <p className="text-4xl font-black tabular-nums">{scoreHome} – {scoreAway}</p>
        {(match.status === "penalty_shootout" ||
          match.penaltyScore?.homeScore > 0 ||
          match.penaltyScore?.awayScore > 0) && (
          <p className="mt-1 text-sm font-medium">
            Penalties: {match.penaltyScore?.homeScore || 0} – {match.penaltyScore?.awayScore || 0}
          </p>
        )}
        <MatchStatus match={match} now={now} receivedAt={receivedAt} className="mt-2 block text-lg font-bold tabular-nums" />
        {match.clock.injuryTimeMinutes > 0 && <p className="text-sm text-muted-foreground">Injury time announced: +{match.clock.injuryTimeMinutes}</p>}
      </div>
      <YouTubeMatchBroadcast matchId={matchId} />
      {error && <p role="status" className="text-xs text-muted-foreground">{error}</p>}
      <section>
        <h2 className="text-lg font-semibold">Match events</h2>
        <ol className="mt-2 space-y-2">
          {[...activeEvents].reverse().map((event) => (
            <li key={event._id} className="flex flex-wrap items-center gap-2 rounded border p-3 text-sm">
              <strong className="min-w-12">{event.minute}{event.seconds ? `:${String(event.seconds).padStart(2, "0")}` : "'"}</strong>
              <span className="font-medium">{event.type.replaceAll("_", " ")}</span>
              {event.player && <span>{event.player.fullName}</span>}
              {event.assist && <span className="text-muted-foreground">Assist: {event.assist.fullName}</span>}
              {event.creditedTeam && <span className="ml-auto">{event.creditedTeam.teamName}</span>}
              {event.description && <span className="basis-full text-muted-foreground">{event.description}</span>}
            </li>
          ))}
          {!activeEvents.length && <li className="text-sm text-muted-foreground">No match events recorded yet.</li>}
        </ol>
      </section>
      {match.matchSheetConfirmed && (
        <div className="grid gap-4 md:grid-cols-2">
          {[
            ["Home lineup", match.homeTeam, "home"],
            ["Away lineup", match.awayTeam, "away"],
          ].map(([label, team, side]) => (
            <section key={side} className="rounded border p-3">
              <h2 className="font-semibold">{team?.teamName} · {label}</h2>
              <Link href={`/matches/${matchId}/lineups`} className="text-sm text-primary underline">View confirmed lineups</Link>
            </section>
          ))}
        </div>
      )}
    </section>
  );
}

export function TournamentStandings({ tournamentId }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const stop = startScoreboardRefresh(async () => {
      const result = await request(`/api/tournaments/${tournamentId}/standings`, { signal: controller.signal });
      if (active) { setData(result); setError(""); }
    }, { onError: (requestError) => { if (active && requestError.name !== "AbortError") setError(requestError.message); } });
    return () => { active = false; stop(); controller.abort(); };
  }, [tournamentId]);
  if (error && !data) return <ErrorMessage>{error}</ErrorMessage>;
  if (!data) return <p className="text-sm text-muted-foreground">Loading standings…</p>;
  const tables = data.groups.length
    ? data.groups
    : [{ groupCode: "", standings: data.standings }];
  return (
    <section className="space-y-6">
      <h1 className="text-2xl font-bold">{data.tournament.name} · Standings</h1>
      <ErrorMessage>{error}</ErrorMessage>
      {tables.map((table) => (
        <section key={table.groupCode || "league"} className="overflow-x-auto rounded-lg border">
          <h2 className="p-3 font-semibold">{table.groupCode ? `Group ${table.groupCode}` : "League table"}</h2>
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead><tr className="border-y bg-muted/50"><th className="p-2">#</th><th className="p-2">Team</th><th className="p-2">P</th><th className="p-2">W</th><th className="p-2">D</th><th className="p-2">L</th><th className="p-2">GF</th><th className="p-2">GA</th><th className="p-2">GD</th><th className="p-2">Pts</th></tr></thead>
            <tbody>{table.standings.map((row) => <tr key={objectId(row.teamId)} className="border-b"><td className="p-2">{row.position}</td><td className="p-2 font-medium">{row.teamName}</td><td className="p-2">{row.played}</td><td className="p-2">{row.wins}</td><td className="p-2">{row.draws}</td><td className="p-2">{row.losses}</td><td className="p-2">{row.goalsFor}</td><td className="p-2">{row.goalsAgainst}</td><td className="p-2">{row.goalDifference}</td><td className="p-2 font-semibold">{row.points}</td></tr>)}</tbody>
          </table>
        </section>
      ))}
      <section className="overflow-x-auto rounded-lg border">
        <h2 className="p-3 font-semibold">Top scorers &amp; player statistics</h2>
        <table className="w-full min-w-[520px] text-left text-sm">
          <thead><tr className="border-y bg-muted/50"><th className="p-2">Player</th><th className="p-2">Goals</th><th className="p-2">Assists</th><th className="p-2">Yellow</th><th className="p-2">Red</th><th className="p-2">Appearances</th><th className="p-2">Clean sheets</th></tr></thead>
          <tbody>{[...data.playerStats].sort((a, b) => b.goals - a.goals || (a.playerName || "").localeCompare(b.playerName || "")).map((player) => <tr key={objectId(player.playerId)} className="border-b"><td className="p-2">{player.playerName || "Player"}</td><td className="p-2">{player.goals}</td><td className="p-2">{player.assists}</td><td className="p-2">{player.yellowCards}</td><td className="p-2">{player.redCards}</td><td className="p-2">{player.appearances}</td><td className="p-2">{player.cleanSheets}</td></tr>)}</tbody>
        </table>
      </section>
    </section>
  );
}

export function PublicTournamentFixtures({ tournamentId }) {
  const now = useMatchNow();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const result = await request(`/api/public/tournaments/${tournamentId}/matches`);
        if (active) { setData(result); setError(""); }
      } catch (requestError) {
        if (active) setError(requestError.message);
      }
    }
    load();
    const timer = setInterval(() => { if (!document.hidden) load(); }, 20_000);
    return () => { active = false; clearInterval(timer); };
  }, [tournamentId]);
  if (error && !data) return <ErrorMessage>{error}</ErrorMessage>;
  if (!data) return <p className="text-sm text-muted-foreground">Loading public fixtures…</p>;
  return (
    <section className="mx-auto max-w-4xl space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">{data.tournament.name} · Fixtures</h1>
        <Link href={`/tournaments/${tournamentId}/standings`} className="text-sm text-primary underline">Standings</Link>
      </header>
      <ErrorMessage>{error}</ErrorMessage>
      <ul className="space-y-3">
        {data.matches.map((match) => (
          <li key={match._id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-4">
            <div>
              <p className="font-semibold">{match.homeTeamId?.teamName || "TBD"} {["live", "paused", "half_time", "extra_time", "full_time", "completed"].includes(match.status) ? `${match.homeScore} – ${match.awayScore}` : "vs."} {match.awayTeamId?.teamName || "BYE"}</p>
              <p className="text-sm text-muted-foreground"><MatchStatus match={match} now={now} className="font-semibold tabular-nums" /> · {match.stage.replaceAll("_", " ")}{match.groupCode ? ` · Group ${match.groupCode}` : ""} · {match.venue} · {match.kickoffAt ? new Date(match.kickoffAt).toLocaleString() : "Unscheduled"}</p>
            </div>
            <Link href={`/matches/${match._id}`} className="rounded border px-3 py-2 text-sm text-primary">Open live match centre</Link>
          </li>
        ))}
        {!data.matches.length && <li className="rounded border p-4 text-sm text-muted-foreground">Public fixtures have not been published yet.</li>}
      </ul>
    </section>
  );
}

export function MatchControlDashboard({ matchId, onUpdated, embedded = false }) {
  const now = useMatchNow();
  const [data, setData] = useState(null);
  const [lineups, setLineups] = useState(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [teamId, setTeamId] = useState("");
  const [eventType, setEventType] = useState("goal");
  const [playerId, setPlayerId] = useState("");
  const [assistPlayerId, setAssistPlayerId] = useState("");
  const [correctionTeamId, setCorrectionTeamId] = useState("");
  const [correctionPlayerId, setCorrectionPlayerId] = useState("");
  const [substitutionId, setSubstitutionId] = useState("");
  const [substitutionIncoming, setSubstitutionIncoming] = useState("");
  const [substitutionOutgoing, setSubstitutionOutgoing] = useState("");
  const [substitutionMinute, setSubstitutionMinute] = useState("");
  const [controlTab, setControlTab] = useState("match");
  const [receivedAt, setReceivedAt] = useState(0);
  const refreshGeneration = useRef(0);

  const refresh = useCallback(async () => {
    const requestGeneration = ++refreshGeneration.current;
    const [matchState, lineupData] = await Promise.all([
      request(`/api/matches/${matchId}/control`),
      request(`/api/matches/${matchId}/lineups`),
    ]);
    if (requestGeneration === refreshGeneration.current) {
      setReceivedAt(Date.now());
      setData(matchState);
      setLineups(lineupData);
    }
    return matchState;
  }, [matchId]);
  useEffect(() => {
    refresh().catch((requestError) => setError(requestError.message));
    return () => { refreshGeneration.current += 1; };
  }, [refresh]);

  useEffect(() => {
    if (busy) return undefined;
    const timer = setInterval(() => {
      if (!document.hidden) refresh().catch((requestError) => setError(requestError.message));
    }, 20_000);
    return () => clearInterval(timer);
  }, [busy, refresh]);

  const activeTeams = useMemo(() => [
    { team: data?.match.homeTeamId || lineups?.match.homeTeam, lineup: lineups?.home },
    { team: data?.match.awayTeamId || lineups?.match.awayTeam, lineup: lineups?.away },
  ].filter(({ team }) => team), [data, lineups]);
  const selectedTeam = activeTeams.find(({ team }) => objectId(team) === teamId);
  const players = useMemo(() => {
    if (!selectedTeam?.lineup) return [];
    return [
      ...(selectedTeam.lineup.lineup?.starters || selectedTeam.lineup.starters || []),
      ...(selectedTeam.lineup.lineup?.substitutes || selectedTeam.lineup.substitutes || []),
    ];
  }, [selectedTeam]);
  const pitchPlayers = useMemo(() => {
    const lineup = selectedTeam?.lineup?.lineup || selectedTeam?.lineup;
    return getMatchPlayersOnPitch(lineup, data?.events || [], teamId);
  }, [selectedTeam, data?.events, teamId]);
  const incomingPlayers = (selectedTeam?.lineup?.lineup?.substitutes || selectedTeam?.lineup?.substitutes || [])
    .filter((player) => player && !pitchPlayers.active.has(objectId(player)) && !pitchPlayers.used.has(objectId(player)));
  const outgoingPlayers = players.filter((player) => player && pitchPlayers.active.has(objectId(player)));
  const correctionPlayers = useMemo(() => {
    const team = activeTeams.find(({ team }) => objectId(team) === correctionTeamId);
    if (!team?.lineup) return [];
    return [
      ...(team.lineup.lineup?.starters || team.lineup.starters || []),
      ...(team.lineup.lineup?.substitutes || team.lineup.substitutes || []),
    ];
  }, [activeTeams, correctionTeamId]);

  useEffect(() => {
    if (!teamId && activeTeams.length) setTeamId(objectId(activeTeams[0].team));
    if (!correctionTeamId && activeTeams.length) {
      setCorrectionTeamId(objectId(activeTeams[0].team));
    }
  }, [teamId, correctionTeamId, activeTeams]);

  useEffect(() => {
    if (data?.match.status === "penalty_shootout") {
      if (!["penalty_scored", "penalty_missed"].includes(eventType)) setEventType("penalty_scored");
      if (["cards", "substitutions"].includes(controlTab)) setControlTab("goals");
    } else if (["penalty_scored", "penalty_missed"].includes(eventType)) {
      setEventType("goal");
    }
  }, [data?.match.status, eventType, controlTab]);

  async function control(action, extra = {}) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await request(`/api/matches/${matchId}/control`, {
        method: "POST",
        body: JSON.stringify({ action, idempotencyKey: crypto.randomUUID(), ...extra }),
      });
      setMessage(`Match ${action.replaceAll("_", " ")} recorded.`);
      const updated = await refresh();
      onUpdated?.(matchId, updated.match);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  async function submitEvent(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      await request(`/api/matches/${matchId}/events`, {
        method: "POST",
        body: JSON.stringify({
          type: eventType,
          teamId,
          playerId,
          assistPlayerId: eventType === "goal" ? assistPlayerId || undefined : undefined,
          relatedPlayerId: eventType === "substitution" ? form.get("relatedPlayerId") : undefined,
          minute: Number(form.get("minute")),
          idempotencyKey: crypto.randomUUID(),
          description: form.get("description"),
        }),
      });
      setMessage("Match event recorded.");
      const updated = await refresh();
      onUpdated?.(matchId, updated.match);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  async function submitCorrection(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      await request(`/api/matches/${matchId}/events`, {
        method: "PATCH",
        body: JSON.stringify({
          action: "correct_event",
          eventId: form.get("eventId"),
          reason: form.get("reason"),
          idempotencyKey: crypto.randomUUID(),
          replacement: {
            type: form.get("replacementType"),
            teamId: correctionTeamId,
            playerId: correctionPlayerId,
            minute: Number(form.get("minute")),
            seconds: Number(form.get("seconds")),
          },
        }),
      });
      setMessage("Event correction recorded. The original remains in the audit history.");
      const updated = await refresh();
      onUpdated?.(matchId, updated.match);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  async function correctSubstitution(reason, remove = false) {
    if (!substitutionId || !reason?.trim()) {
      setError("Select a substitution and provide a correction reason.");
      return;
    }
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await request(`/api/matches/${matchId}/events`, {
        method: "PATCH",
        body: JSON.stringify({
          action: remove ? "delete_substitution" : "correct_substitution",
          eventId: substitutionId,
          reason: reason.trim(),
          idempotencyKey: crypto.randomUUID(),
          replacement: {
            playerId: substitutionIncoming,
            relatedPlayerId: substitutionOutgoing,
            minute: Number(substitutionMinute),
          },
        }),
      });
      setSubstitutionId("");
      setMessage(remove ? "Substitution removed from the active history." : "Substitution corrected.");
      const updated = await refresh();
      onUpdated?.(matchId, updated.match);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  if (!data) return <ErrorMessage>{error || "Loading match control…"}</ErrorMessage>;
  const { match, events, clock, penaltyScore } = data;
  const scorers = new Map();
  for (const event of events) {
    if (event.voidedAt || !["goal", "penalty_goal"].includes(event.type) || !event.playerId) continue;
    const id = objectId(event.playerId);
    const current = scorers.get(id) || { name: event.playerId.fullName || "Player", goals: 0 };
    current.goals += 1;
    scorers.set(id, current);
  }
  const substitutionIndex = events.findIndex((event) => event._id === substitutionId);
  const selectedSubstitution = events[substitutionIndex];
  const substitutionTeam = activeTeams.find(({ team }) => objectId(team) === objectId(selectedSubstitution?.teamId));
  const substitutionLineup = substitutionTeam?.lineup?.lineup || substitutionTeam?.lineup;
  const beforeSubstitution = getMatchPlayersOnPitch(substitutionLineup, events.slice(0, Math.max(0, substitutionIndex)), selectedSubstitution?.teamId);
  const substitutionSquad = [...(substitutionLineup?.starters || []), ...(substitutionLineup?.substitutes || [])].filter(Boolean);
  const substitutionChoices = (substitutionLineup?.substitutes || []).filter((player) =>
    player && !beforeSubstitution.active.has(objectId(player)) && !beforeSubstitution.used.has(objectId(player))
  );
  const penaltyShootout = match.status === "penalty_shootout";
  const activeTab = penaltyShootout && ["cards", "substitutions"].includes(controlTab) ? "goals" : controlTab;
  const allEventTypes = penaltyShootout ? ["penalty_scored", "penalty_missed"] : ["goal", "penalty_goal", "own_goal", "yellow_card", "red_card", "substitution", "injury"];
  const eventTypes = !embedded || activeTab === "events" ? allEventTypes
    : activeTab === "goals" ? allEventTypes.filter((type) => ["goal", "penalty_goal", "own_goal", "penalty_scored", "penalty_missed"].includes(type))
      : activeTab === "cards" ? allEventTypes.filter((type) => ["yellow_card", "red_card"].includes(type))
        : activeTab === "substitutions" ? ["substitution"] : allEventTypes;

  function selectControlTab(tab) {
    setControlTab(tab);
    setPlayerId("");
    setAssistPlayerId("");
    if (tab === "goals") setEventType(penaltyShootout ? "penalty_scored" : "goal");
    if (tab === "cards") setEventType("yellow_card");
    if (tab === "substitutions") setEventType("substitution");
  }
  const possibleActions = {
    scheduled: [
      ...(match.matchSheetConfirmedAt ? ["start"] : []),
      "postpone",
      "award_walkover",
    ],
    live: clock.period === "first_half"
      ? ["pause", "half_time", "injury_time"]
      : ["pause", "injury_time", "full_time"],
    paused: ["resume"],
    half_time: ["second_half"],
    extra_time: clock.period === "extra_time_first_half"
      ? ["pause", "extra_time_half", "injury_time"]
      : clock.period === "extra_time_half"
        ? ["extra_time_second_half"]
        : ["pause", "injury_time", "full_time"],
    full_time: match.stage === "knockout" && match.homeScore === match.awayScore
      ? ["extra_time", "penalty_shootout", "finalize"]
      : ["finalize"],
    penalty_shootout: ["finalize"],
  }[match.status] || [];
  return (
    <section className="space-y-5">
      <header>
        <h1 className="text-2xl font-bold">Match control</h1>
        <p className="text-sm text-muted-foreground">
          {match.homeTeamId?.teamName} vs. {match.awayTeamId?.teamName} · {match.venue}
        </p>
      </header>
      <ErrorMessage>{error}</ErrorMessage>
      {message && <p role="status" className="text-sm text-green-700">{message}</p>}
      {embedded && <MatchControlNavigation value={activeTab} onChange={selectControlTab} substitutions penaltyShootout={penaltyShootout} />}
      <div className="rounded-xl border p-4 text-center">
        <p className="text-3xl font-bold tabular-nums">{match.homeScore} – {match.awayScore}</p>
        {(match.status === "penalty_shootout" ||
          penaltyScore.homeScore > 0 ||
          penaltyScore.awayScore > 0) && (
          <p className="mt-1 text-sm font-medium">
            Penalties: {penaltyScore.homeScore} – {penaltyScore.awayScore}
          </p>
        )}
        <MatchStatus match={{ ...match, clock: match.clock || clock }} now={now} receivedAt={receivedAt} className="mt-1 block text-2xl font-semibold tabular-nums" />
        <p className="text-xs text-muted-foreground">Server clock · {clock.period.replaceAll("_", " ")}</p>
      </div>
      <div hidden={embedded && activeTab !== "match"} className="space-y-5">
      <div className="flex flex-wrap gap-2">
        {possibleActions.filter((action) => !["postpone", "award_walkover"].includes(action)).map((action) => (
          <button key={action} disabled={busy} onClick={() => control(action)} className="rounded border px-3 py-2 text-sm disabled:opacity-50">
            {action.replaceAll("_", " ")}
          </button>
        ))}
      </div>
      {match.status === "scheduled" && (
        <div className="grid gap-3 md:grid-cols-2">
          <form onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            control("postpone", { reason: form.get("reason") });
          }} className="flex items-end gap-2 rounded border p-3">
            <label className="min-w-0 flex-1 space-y-1 text-sm"><span>Postponement reason</span><input name="reason" required maxLength={500} className="w-full rounded border bg-background px-3 py-2" /></label>
            <button disabled={busy} className="rounded border px-3 py-2 text-sm">Postpone</button>
          </form>
          <form onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            control("award_walkover", {
              winnerTeamId: form.get("winnerTeamId"),
              reason: form.get("reason"),
            });
          }} className="grid gap-2 rounded border p-3 md:grid-cols-2">
            <label className="space-y-1 text-sm"><span>Walkover winner</span><select name="winnerTeamId" required className="w-full rounded border bg-background px-3 py-2"><option value="">Select</option><option value={objectId(match.homeTeamId)}>{match.homeTeamId?.teamName}</option><option value={objectId(match.awayTeamId)}>{match.awayTeamId?.teamName}</option></select></label>
            <label className="space-y-1 text-sm"><span>Reason</span><input name="reason" required maxLength={500} className="w-full rounded border bg-background px-3 py-2" /></label>
            <button disabled={busy} className="rounded border px-3 py-2 text-sm md:col-span-2">Record walkover</button>
          </form>
        </div>
      )}
      {["live", "extra_time"].includes(match.status) && (
        <>
          <form onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            control("injury_time", { minutes: Number(form.get("minutes")) });
          }} className="flex flex-wrap items-end gap-2 rounded border p-3">
            <label className="space-y-1 text-sm"><span>Injury time (minutes)</span><input name="minutes" type="number" min="0" max="30" required className="block rounded border bg-background px-3 py-2" /></label>
            <button disabled={busy} className="rounded border px-3 py-2 text-sm">Set injury time</button>
          </form>
          <form onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            const elapsedSeconds = Number(form.get("minutes")) * 60 + Number(form.get("seconds"));
            control("correct_time", { elapsedSeconds, period: form.get("period"), reason: form.get("reason") });
          }} className="grid gap-2 rounded border p-3 md:grid-cols-4">
            <h2 className="font-semibold md:col-span-4">Authorized clock correction</h2>
            <label className="space-y-1 text-sm"><span>Elapsed minutes</span><input name="minutes" type="number" min="0" max="250" required className="w-full rounded border bg-background px-3 py-2" /></label>
            <label className="space-y-1 text-sm"><span>Seconds</span><input name="seconds" type="number" min="0" max="59" defaultValue="0" required className="w-full rounded border bg-background px-3 py-2" /></label>
            <label className="space-y-1 text-sm"><span>Period</span><select name="period" className="w-full rounded border bg-background px-3 py-2">{["first_half", "half_time", "second_half", "extra_time_first_half", "extra_time_half", "extra_time_second_half"].map((period) => <option key={period}>{period}</option>)}</select></label>
            <label className="space-y-1 text-sm"><span>Reason</span><input name="reason" required maxLength={1000} className="w-full rounded border bg-background px-3 py-2" /></label>
            <button disabled={busy} className="rounded border px-3 py-2 text-sm md:col-span-4">Correct server clock</button>
          </form>
        </>
      )}
      {["full_time", "penalty_shootout"].includes(match.status) && (
        <form onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          control("finalize", { winnerTeamId: form.get("winnerTeamId") || undefined });
        }} className="flex flex-wrap items-end gap-2 rounded border p-3">
          <label className="space-y-1 text-sm"><span>Winner (knockout only)</span><select name="winnerTeamId" className="block rounded border bg-background px-3 py-2"><option value="">Draw / not applicable</option><option value={objectId(match.homeTeamId)}>{match.homeTeamId?.teamName}</option><option value={objectId(match.awayTeamId)}>{match.awayTeamId?.teamName}</option></select></label>
          <button disabled={busy} className="rounded bg-primary px-3 py-2 text-primary-foreground">Finalize result</button>
        </form>
      )}
      </div>
      <div hidden={embedded && activeTab === "match"}>
      {(!embedded || activeTab === "goals") && scorers.size > 0 && <section className="mb-4 rounded-lg border p-4">
        <h2 className="font-semibold">Goals in this match</h2>
        <ul className="mt-2 space-y-1 text-sm">{[...scorers.entries()].map(([id, scorer]) => <li key={id}>{scorer.name} · {scorer.goals} {scorer.goals === 1 ? "goal" : "goals"}</li>)}</ul>
      </section>}
      <form onSubmit={submitEvent} className="grid gap-3 rounded-lg border p-4 md:grid-cols-2">
        <h2 className="font-semibold md:col-span-2">Record match event</h2>
        <label className="space-y-1 text-sm"><span>Event</span><select value={eventType} onChange={(event) => { setEventType(event.target.value); setPlayerId(""); setAssistPlayerId(""); }} className="w-full rounded border bg-background px-3 py-2">{eventTypes.map((type) => <option key={type} value={type}>{type.replaceAll("_", " ")}</option>)}</select></label>
        <label className="space-y-1 text-sm"><span>Team</span><select value={teamId} onChange={(event) => { setTeamId(event.target.value); setPlayerId(""); setAssistPlayerId(""); }} className="w-full rounded border bg-background px-3 py-2">{activeTeams.map(({ team }) => <option key={objectId(team)} value={objectId(team)}>{team.teamName}</option>)}</select></label>
        <label className="space-y-1 text-sm"><span>{eventType === "substitution" ? "Player coming on" : "Player"}</span><select required value={playerId} onChange={(event) => setPlayerId(event.target.value)} className="w-full rounded border bg-background px-3 py-2"><option value="">Select player</option>{(eventType === "substitution" ? incomingPlayers : players.filter(Boolean)).map((player) => <option key={objectId(player)} value={objectId(player)}>{PlayerOption({ player })}</option>)}</select></label>
        {eventType === "goal" && <label className="space-y-1 text-sm"><span>Assist (optional)</span><select value={assistPlayerId} onChange={(event) => setAssistPlayerId(event.target.value)} className="w-full rounded border bg-background px-3 py-2"><option value="">No assist</option>{players.filter(({ _id }) => objectId(_id) !== playerId).map((player) => <option key={objectId(player)} value={objectId(player)}>{PlayerOption({ player })}</option>)}</select></label>}
        {eventType === "substitution" && <label className="space-y-1 text-sm"><span>Player leaving</span><select key={teamId} name="relatedPlayerId" required className="w-full rounded border bg-background px-3 py-2"><option value="">Select active player</option>{outgoingPlayers.map((player) => <option key={objectId(player)} value={objectId(player)}>{PlayerOption({ player })}</option>)}</select></label>}
        <label className="space-y-1 text-sm"><span>Match minute</span><input name="minute" type="number" min="0" max="250" required defaultValue={clock.minute} className="w-full rounded border bg-background px-3 py-2" /></label>
        <label className="space-y-1 text-sm md:col-span-2"><span>Description (optional)</span><input name="description" maxLength={500} className="w-full rounded border bg-background px-3 py-2" /></label>
        <button disabled={busy || !["live", "paused", "half_time", "extra_time", "penalty_shootout"].includes(match.status)} className="rounded bg-primary px-4 py-2 text-primary-foreground disabled:opacity-50 md:col-span-2">Record event</button>
      </form>
      </div>
      <div hidden={embedded && activeTab !== "events"} className="space-y-5">
      <form onSubmit={(event) => {
        event.preventDefault();
        correctSubstitution(new FormData(event.currentTarget).get("reason"));
      }} className="grid gap-3 rounded-lg border p-4 md:grid-cols-2">
        <h2 className="font-semibold md:col-span-2">Correct a substitution</h2>
        <label className="space-y-1 text-sm"><span>Substitution</span><select value={substitutionId} required onChange={(event) => {
          const item = events.find((entry) => entry._id === event.target.value);
          setSubstitutionId(event.target.value);
          setSubstitutionIncoming(objectId(item?.playerId) || "");
          setSubstitutionOutgoing(objectId(item?.relatedPlayerId) || "");
          setSubstitutionMinute(item ? String(item.minute) : "");
        }} className="w-full rounded border bg-background px-3 py-2"><option value="">Select substitution</option>{events.filter((item) => item.type === "substitution" && !item.voidedAt).map((item) => <option key={item._id} value={item._id}>{item.minute}&apos; · {item.playerId?.fullName} replaces {item.relatedPlayerId?.fullName}</option>)}</select></label>
        <label className="space-y-1 text-sm"><span>Team</span><input readOnly value={substitutionTeam?.team?.teamName || ""} className="w-full rounded border bg-background px-3 py-2" /></label>
        <label className="space-y-1 text-sm"><span>Player coming off</span><select required value={substitutionOutgoing} onChange={(event) => setSubstitutionOutgoing(event.target.value)} className="w-full rounded border bg-background px-3 py-2"><option value="">Select player</option>{substitutionSquad.filter((player) => beforeSubstitution.active.has(objectId(player))).map((player) => <option key={objectId(player)} value={objectId(player)}>{PlayerOption({ player })}</option>)}</select></label>
        <label className="space-y-1 text-sm"><span>Player coming on</span><select required value={substitutionIncoming} onChange={(event) => setSubstitutionIncoming(event.target.value)} className="w-full rounded border bg-background px-3 py-2"><option value="">Select substitute</option>{substitutionChoices.map((player) => <option key={objectId(player)} value={objectId(player)}>{PlayerOption({ player })}</option>)}</select></label>
        <label className="space-y-1 text-sm"><span>Match minute</span><input required type="number" min="0" max="250" value={substitutionMinute} onChange={(event) => setSubstitutionMinute(event.target.value)} className="w-full rounded border bg-background px-3 py-2" /></label>
        <label className="space-y-1 text-sm"><span>Correction reason</span><input name="reason" required maxLength={1000} className="w-full rounded border bg-background px-3 py-2" /></label>
        <div className="flex flex-wrap gap-2 md:col-span-2"><button disabled={busy || !substitutionId} className="rounded border px-3 py-2 text-sm">Save correction</button><button type="button" disabled={busy || !substitutionId} onClick={() => {
          const reason = window.prompt("Reason for removing this substitution:");
          if (reason !== null) correctSubstitution(reason, true);
        }} className="rounded border px-3 py-2 text-sm">Delete substitution</button></div>
      </form>
      <form onSubmit={submitCorrection} className="grid gap-3 rounded-lg border p-4 md:grid-cols-3">
        <h2 className="font-semibold md:col-span-3">Correct a recorded event</h2>
        <label className="space-y-1 text-sm"><span>Event to correct</span><select name="eventId" required className="w-full rounded border bg-background px-3 py-2"><option value="">Select event</option>{events.filter(({ voidedAt, type }) => !voidedAt && ["goal", "penalty_goal", "own_goal", "penalty_scored", "penalty_missed", "yellow_card", "red_card", "injury"].includes(type)).map((event) => <option key={event._id} value={event._id}>{event.minute}:{String(event.seconds).padStart(2, "0")} · {event.type}</option>)}</select></label>
        <label className="space-y-1 text-sm"><span>Replacement type</span><select name="replacementType" className="w-full rounded border bg-background px-3 py-2">{["goal", "penalty_goal", "own_goal", "penalty_scored", "penalty_missed", "yellow_card", "red_card", "injury"].map((type) => <option key={type} value={type}>{type.replaceAll("_", " ")}</option>)}</select></label>
        <label className="space-y-1 text-sm"><span>Team</span><select value={correctionTeamId} onChange={(event) => { setCorrectionTeamId(event.target.value); setCorrectionPlayerId(""); }} className="w-full rounded border bg-background px-3 py-2">{activeTeams.map(({ team }) => <option key={objectId(team)} value={objectId(team)}>{team.teamName}</option>)}</select></label>
        <label className="space-y-1 text-sm"><span>Correct player</span><select required value={correctionPlayerId} onChange={(event) => setCorrectionPlayerId(event.target.value)} className="w-full rounded border bg-background px-3 py-2"><option value="">Select player</option>{correctionPlayers.map((player) => <option key={objectId(player)} value={objectId(player)}>{PlayerOption({ player })}</option>)}</select></label>
        <label className="space-y-1 text-sm"><span>Correct minute</span><input name="minute" type="number" min="0" max="250" required className="w-full rounded border bg-background px-3 py-2" /></label>
        <label className="space-y-1 text-sm"><span>Seconds</span><input name="seconds" type="number" min="0" max="59" defaultValue="0" required className="w-full rounded border bg-background px-3 py-2" /></label>
        <label className="space-y-1 text-sm md:col-span-3"><span>Correction reason</span><input name="reason" required maxLength={1000} className="w-full rounded border bg-background px-3 py-2" /></label>
        <button disabled={busy || !events.some(({ voidedAt }) => !voidedAt)} className="rounded border px-3 py-2 text-sm md:col-span-3">Record authorized correction</button>
      </form>
      <section>
        <h2 className="font-semibold">Event audit history</h2>
        <ol className="mt-2 space-y-2">{[...events].reverse().map((event) => <li key={event._id} className="rounded border p-2 text-sm">
          <p className={`flex items-center gap-2 ${event.voidedAt ? "opacity-60 line-through" : ""}`}>
            {embedded && (["goal", "penalty_goal", "own_goal", "penalty_scored", "penalty_missed"].includes(event.type) ? <FootballIcon className="size-4 shrink-0" /> : ["yellow_card", "red_card"].includes(event.type) ? <CardsIcon className="size-4 shrink-0" /> : null)}
            <span>{event.minute}:{String(event.seconds).padStart(2, "0")} · {event.type.replaceAll("_", " ")} {event.playerId?.fullName || ""} {event.description}</span>
          </p>
          <p className="mt-1 text-xs text-muted-foreground">Recorded by {event.officialId?.name || "Unknown user"}{event.createdAt ? ` · ${new Date(event.createdAt).toLocaleString()}` : ""}{event.voidedAt ? ` · Voided by ${event.voidedBy?.name || "Unknown user"} · ${new Date(event.voidedAt).toLocaleString()}` : ""}</p>
        </li>)}</ol>
      </section>
      </div>
    </section>
  );
}
