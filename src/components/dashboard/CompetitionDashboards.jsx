"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

async function request(path, options) {
  const response = await fetch(path, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options?.headers || {}),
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

async function uploadImage(file, targetType, targetId) {
  if (!file || !file.size) return "";
  const form = new FormData();
  form.append("file", file);
  form.append("targetType", targetType);
  form.append("targetId", targetId);
  const response = await fetch("/api/uploads/images", { method: "POST", body: form });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Image upload failed.");
  return result.imageUrl;
}

function dateInputValue(value) {
  return value ? new Date(value).toISOString().slice(0, 10) : "";
}

export function TournamentTeamsDashboard({ tournamentId, role }) {
  const [tournament, setTournament] = useState(null);
  const [teams, setTeams] = useState([]);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function refresh() {
    try {
      const [tournamentResult, teamResult] = await Promise.all([
        request(`/api/tournaments/${tournamentId}`),
        request(`/api/tournaments/${tournamentId}/teams`),
      ]);
      setTournament(tournamentResult.tournament);
      setTeams(teamResult.teams);
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  useEffect(() => {
    let active = true;
    Promise.all([
      request(`/api/tournaments/${tournamentId}`),
      request(`/api/tournaments/${tournamentId}/teams`),
    ])
      .then(([tournamentResult, teamResult]) => {
        if (!active) return;
        setTournament(tournamentResult.tournament);
        setTeams(teamResult.teams);
      })
      .catch((requestError) => {
        if (active) setError(requestError.message);
      });
    return () => {
      active = false;
    };
  }, [tournamentId]);

  async function registerTeam(event) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const { team } = await request(`/api/tournaments/${tournamentId}/teams`, {
        method: "POST",
        body: JSON.stringify({
          teamName: form.get("teamName"),
          location: form.get("location"),
          county: form.get("county"),
          description: form.get("description"),
          managerName: form.get("managerName"),
          managerEmail: form.get("managerEmail"),
          managerPhone: form.get("managerPhone"),
          registrationInfo: form.get("registrationInfo"),
        }),
      });
      if (form.get("logo")?.size) {
        await uploadImage(form.get("logo"), "team-logo", team._id);
      }
      formElement.reset();
      setMessage("Team registration submitted for organizer review.");
      await refresh();
    } catch (requestError) {
      setError(requestError.message);
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  async function reviewTeam(team, status, reviewNotes) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await request(`/api/teams/${team._id}`, {
        method: "PATCH",
        body: JSON.stringify({ status, reviewNotes }),
      });
      setMessage(`Team ${status.replace("_", " ")}.`);
      await refresh();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  if (error && !tournament) {
    return <p role="alert" className="text-sm text-destructive">{error}</p>;
  }
  if (!tournament) return <p className="text-sm text-muted-foreground">Loading tournament…</p>;

  const canReview = ["system_owner", "tournament_organizer"].includes(role);
  const registrationOpen =
    ["approved", "active", "published"].includes(tournament.status) &&
    tournament.paymentStatus === "successful" &&
    tournament.approvalStatus === "approved" &&
    new Date(tournament.registrationOpensAt) <= new Date() &&
    new Date(tournament.registrationClosesAt) >= new Date();

  return (
    <section className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{tournament.name} · Teams</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Package: {tournament.hostingPackageSnapshot?.name} · {tournament.hostingFeeExempt ? "Hosting fee exempt" : `Payment: ${tournament.paymentStatus}`} · Approval: {tournament.approvalStatus} · {tournament.status}
          </p>
        </div>
        <Link href="/player-lookup" className="text-sm text-primary underline">Player lookup</Link>
      </header>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {message && <p role="status" className="text-sm text-success">{message}</p>}
      {tournament.approvalStatus === "changes_requested" && role === "tournament_organizer" && (
        <TournamentCorrectionsForm tournament={tournament} onSaved={async () => {
          setMessage("Tournament corrections submitted for review.");
          await refresh();
        }} />
      )}
      {!registrationOpen && (
        <p className="rounded border p-3 text-sm text-muted-foreground">
          Team registration opens after tournament approval and during the configured registration dates.
        </p>
      )}
      {registrationOpen && (
        <form onSubmit={registerTeam} className="grid gap-3 rounded-lg border p-4 md:grid-cols-2">
          <h2 className="font-semibold md:col-span-2">Register a team</h2>
          <label className="space-y-1 text-sm">
            <span>Team name</span>
            <input name="teamName" required maxLength={120} className="w-full rounded border bg-background px-3 py-2" />
          </label>
          <label className="space-y-1 text-sm">
            <span>Location</span>
            <input name="location" required maxLength={200} className="w-full rounded border bg-background px-3 py-2" />
          </label>
          <label className="space-y-1 text-sm">
            <span>County</span>
            <input name="county" required maxLength={80} className="w-full rounded border bg-background px-3 py-2" />
          </label>
          <label className="space-y-1 text-sm md:col-span-2">
            <span>Team description</span>
            <textarea name="description" maxLength={3000} rows={3} className="w-full rounded border bg-background px-3 py-2" />
          </label>
          <label className="space-y-1 text-sm">
            <span>Manager name</span>
            <input name="managerName" required maxLength={120} className="w-full rounded border bg-background px-3 py-2" />
          </label>
          <label className="space-y-1 text-sm">
            <span>Manager email</span>
            <input name="managerEmail" type="email" required maxLength={254} className="w-full rounded border bg-background px-3 py-2" />
          </label>
          <label className="space-y-1 text-sm">
            <span>Manager phone</span>
            <input name="managerPhone" type="tel" required maxLength={30} className="w-full rounded border bg-background px-3 py-2" />
          </label>
          <label className="space-y-1 text-sm md:col-span-2">
            <span>Registration information</span>
            <textarea name="registrationInfo" maxLength={2000} rows={2} className="w-full rounded border bg-background px-3 py-2" />
          </label>
          <label className="space-y-1 text-sm md:col-span-2">
            <span>Team logo (optional)</span>
            <input name="logo" type="file" accept="image/png,image/jpeg,image/webp" className="w-full text-sm" />
          </label>
          <button disabled={busy} className="w-fit rounded bg-primary px-4 py-2 font-semibold text-primary-foreground disabled:opacity-50">
            {busy ? "Submitting…" : "Submit team"}
          </button>
        </form>
      )}
      <section className="space-y-3">
        <h2 className="font-semibold">Team registrations ({teams.length}/{tournament.teamLimit || tournament.hostingPackageSnapshot?.maximumTeams})</h2>
        {teams.map((team) => (
          <TeamCard
            key={team._id}
            team={team}
            canReview={canReview}
            busy={busy}
            onReview={reviewTeam}
          />
        ))}
        {!teams.length && <p className="text-sm text-muted-foreground">No teams have registered.</p>}
      </section>
    </section>
  );
}

function TeamCard({ team, canReview, busy, onReview }) {
  return (
    <article className="space-y-3 rounded-lg border p-4">
      <div className="flex flex-wrap justify-between gap-3">
        <div className="flex items-center gap-3">
          {team.logoUrl && <img src={team.logoUrl} alt="" className="h-12 w-12 rounded object-cover" />}
          <div>
            <h3 className="font-semibold">{team.teamName}</h3>
            <p className="text-sm text-muted-foreground">{team.location}, {team.county} · {team.managerName}</p>
            <p className="text-xs text-muted-foreground">{team.managerEmail} · {team.managerPhone}</p>
          </div>
        </div>
        <p className="text-sm capitalize">{team.status.replaceAll("_", " ")}</p>
      </div>
      {team.reviewNotes && <p className="text-sm">{team.reviewNotes}</p>}
      <div className="flex flex-wrap gap-3 text-sm">
        <Link href={`/competition/teams/${team._id}/players`} className="text-primary underline">Players &amp; lineup</Link>
      </div>
      {canReview && ["submitted", "under_review"].includes(team.status) && (
        <TeamReviewForm team={team} busy={busy} onReview={onReview} />
      )}
    </article>
  );
}

function TeamReviewForm({ team, busy, onReview }) {
  const [notes, setNotes] = useState("");
  return (
    <div className="space-y-2 border-t pt-3">
      <label className="block space-y-1 text-sm">
        <span>Review notes (required for rejection or corrections)</span>
        <textarea maxLength={1000} rows={2} value={notes} onChange={(event) => setNotes(event.target.value)} className="w-full rounded border bg-background px-3 py-2" />
      </label>
      <div className="flex flex-wrap gap-2">
        <button disabled={busy} onClick={() => onReview(team, "under_review", notes)} className="rounded border px-3 py-2 text-sm">Mark under review</button>
        <button disabled={busy} onClick={() => onReview(team, "approved", notes)} className="rounded bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground">Approve team</button>
        <button disabled={busy || !notes.trim()} onClick={() => onReview(team, "changes_requested", notes)} className="rounded border px-3 py-2 text-sm">Request corrections</button>
        <button disabled={busy || !notes.trim()} onClick={() => onReview(team, "rejected", notes)} className="rounded border px-3 py-2 text-sm">Reject</button>
      </div>
    </div>
  );
}

function TournamentCorrectionsForm({ tournament, onSaved }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      const updates = {
        name: form.get("name"),
        description: form.get("description"),
        sport: form.get("sport"),
        genderCategories: form.getAll("genderCategories"),
        ageCategories: String(form.get("ageCategories") || "").split(",").map((item) => item.trim()).filter(Boolean),
        location: form.get("location"),
        county: form.get("county"),
        venues: String(form.get("venues") || "").split("\n").map((item) => item.trim()).filter(Boolean),
        registrationOpensAt: form.get("registrationOpensAt"),
        registrationClosesAt: form.get("registrationClosesAt"),
        startDate: form.get("startDate"),
        endDate: form.get("endDate"),
        teamLimit: Number(form.get("teamLimit")),
        maxPlayersPerTeam: Number(form.get("maxPlayersPerTeam")),
        competitionFormat: form.get("competitionFormat"),
        rules: form.get("rules"),
        minimumAge: form.get("minimumAge") ? Number(form.get("minimumAge")) : undefined,
        maximumAge: form.get("maximumAge") ? Number(form.get("maximumAge")) : undefined,
        allowDuplicateTeams: form.get("allowDuplicateTeams") === "on",
        requirePlayerIdentification: form.get("requirePlayerIdentification") === "on",
      };
      await Promise.all([
        uploadImage(form.get("tournamentLogo"), "tournament-logo", tournament._id),
        uploadImage(form.get("tournamentBanner"), "tournament-banner", tournament._id),
      ]);
      await request(`/api/tournaments/${tournament._id}`, {
        method: "PATCH",
        body: JSON.stringify({ ...updates, resubmitChanges: true }),
      });
      await onSaved();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <details className="rounded-lg border p-4" open>
      <summary className="cursor-pointer font-semibold">Owner requested corrections</summary>
      <p className="mt-2 text-sm text-muted-foreground">{tournament.approvalNotes}</p>
      <form onSubmit={submit} className="mt-4 grid gap-3 md:grid-cols-2">
        {error && <p role="alert" className="text-sm text-destructive md:col-span-2">{error}</p>}
        <label className="space-y-1 text-sm"><span>Name</span><input name="name" required defaultValue={tournament.name} className="w-full rounded border bg-background px-3 py-2" /></label>
        <label className="space-y-1 text-sm"><span>Sport</span><input name="sport" required defaultValue={tournament.sport} className="w-full rounded border bg-background px-3 py-2" /></label>
        <label className="space-y-1 text-sm md:col-span-2"><span>Description</span><textarea name="description" defaultValue={tournament.description} rows={2} className="w-full rounded border bg-background px-3 py-2" /></label>
        <label className="space-y-1 text-sm"><span>Location</span><input name="location" required defaultValue={tournament.location} className="w-full rounded border bg-background px-3 py-2" /></label>
        <label className="space-y-1 text-sm"><span>County</span><input name="county" required defaultValue={tournament.county} className="w-full rounded border bg-background px-3 py-2" /></label>
        <label className="space-y-1 text-sm"><span>Age categories (comma separated)</span><input name="ageCategories" defaultValue={(tournament.ageCategories || []).join(", ")} className="w-full rounded border bg-background px-3 py-2" /></label>
        <label className="space-y-1 text-sm"><span>Venues (one per line)</span><textarea name="venues" required defaultValue={(tournament.venues || []).join("\n")} rows={2} className="w-full rounded border bg-background px-3 py-2" /></label>
        <fieldset className="space-y-2 text-sm md:col-span-2"><legend>Gender categories</legend><div className="flex flex-wrap gap-4">{["men", "women", "mixed", "open"].map((item) => <label key={item} className="flex items-center gap-2"><input type="checkbox" name="genderCategories" value={item} defaultChecked={tournament.genderCategories?.includes(item)} /><span className="capitalize">{item}</span></label>)}</div></fieldset>
        <label className="space-y-1 text-sm"><span>Registration opens</span><input name="registrationOpensAt" type="date" required defaultValue={dateInputValue(tournament.registrationOpensAt)} className="w-full rounded border bg-background px-3 py-2" /></label>
        <label className="space-y-1 text-sm"><span>Registration closes</span><input name="registrationClosesAt" type="date" required defaultValue={dateInputValue(tournament.registrationClosesAt)} className="w-full rounded border bg-background px-3 py-2" /></label>
        <label className="space-y-1 text-sm"><span>Starts</span><input name="startDate" type="date" required defaultValue={dateInputValue(tournament.startDate)} className="w-full rounded border bg-background px-3 py-2" /></label>
        <label className="space-y-1 text-sm"><span>Ends</span><input name="endDate" type="date" required defaultValue={dateInputValue(tournament.endDate)} className="w-full rounded border bg-background px-3 py-2" /></label>
        <label className="space-y-1 text-sm"><span>Team limit</span><input name="teamLimit" type="number" min="2" max={tournament.hostingPackageSnapshot.maximumTeams} required defaultValue={tournament.teamLimit} className="w-full rounded border bg-background px-3 py-2" /></label>
        <label className="space-y-1 text-sm"><span>Players per team</span><input name="maxPlayersPerTeam" type="number" min="1" max={tournament.hostingPackageSnapshot.maximumPlayers} required defaultValue={tournament.maxPlayersPerTeam} className="w-full rounded border bg-background px-3 py-2" /></label>
        <label className="space-y-1 text-sm"><span>Format</span><select name="competitionFormat" defaultValue={tournament.competitionFormat} className="w-full rounded border bg-background px-3 py-2"><option value="round_robin">Round robin</option><option value="knockout">Knockout</option><option value="league">League</option><option value="group_knockout">Groups and knockout</option><option value="custom">Custom</option></select></label>
        <label className="space-y-1 text-sm"><span>Rules</span><textarea name="rules" defaultValue={tournament.rules} rows={2} className="w-full rounded border bg-background px-3 py-2" /></label>
        <label className="space-y-1 text-sm"><span>Min age</span><input name="minimumAge" type="number" min="5" max="100" defaultValue={tournament.minimumAge ?? ""} className="w-full rounded border bg-background px-3 py-2" /></label>
        <label className="space-y-1 text-sm"><span>Max age</span><input name="maximumAge" type="number" min="5" max="100" defaultValue={tournament.maximumAge ?? ""} className="w-full rounded border bg-background px-3 py-2" /></label>
        <label className="space-y-1 text-sm"><span>New logo (optional)</span><input name="tournamentLogo" type="file" accept="image/png,image/jpeg,image/webp" className="w-full text-sm" /></label>
        <label className="space-y-1 text-sm"><span>New banner (optional)</span><input name="tournamentBanner" type="file" accept="image/png,image/jpeg,image/webp" className="w-full text-sm" /></label>
        <label className="flex items-center gap-2 text-sm"><input name="allowDuplicateTeams" type="checkbox" defaultChecked={tournament.allowDuplicateTeams} /><span>Allow duplicate team names</span></label>
        <label className="flex items-center gap-2 text-sm"><input name="requirePlayerIdentification" type="checkbox" defaultChecked={tournament.requirePlayerIdentification} /><span>Require player ID</span></label>
        <button disabled={busy} className="w-fit rounded bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50">{busy ? "Submitting…" : "Save corrections and resubmit"}</button>
      </form>
    </details>
  );
}

export function TeamPlayersDashboard({ teamId, role }) {
  const [team, setTeam] = useState(null);
  const [tournament, setTournament] = useState(null);
  const [players, setPlayers] = useState([]);
  const [selectedIds, setSelectedIds] = useState([]);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [importFile, setImportFile] = useState(null);
  const [importReport, setImportReport] = useState(null);
  const [qrByPlayer, setQrByPlayer] = useState({});
  const isReviewer = ["system_owner", "tournament_organizer", "match_official"].includes(role);

  async function refresh() {
    try {
      const [teamResult, playerResult] = await Promise.all([
        request(`/api/teams/${teamId}`),
        request(`/api/teams/${teamId}/players`),
      ]);
      setTeam(teamResult.team);
      setTournament(teamResult.tournament);
      setPlayers(playerResult.players);
      setSelectedIds((teamResult.team.lineupPlayerIds || []).map(String));
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  useEffect(() => {
    let active = true;
    Promise.all([
      request(`/api/teams/${teamId}`),
      request(`/api/teams/${teamId}/players`),
    ])
      .then(([teamResult, playerResult]) => {
        if (!active) return;
        setTeam(teamResult.team);
        setTournament(teamResult.tournament);
        setPlayers(playerResult.players);
        setSelectedIds((teamResult.team.lineupPlayerIds || []).map(String));
      })
      .catch((requestError) => {
        if (active) setError(requestError.message);
      });
    return () => {
      active = false;
    };
  }, [teamId]);

  async function registerPlayer(event) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const photoUrl = await uploadImage(form.get("photo"), "player-photo-upload", teamId);
      await request(`/api/teams/${teamId}/players`, {
        method: "POST",
        body: JSON.stringify({
          fullName: form.get("fullName"),
          dateOfBirth: form.get("dateOfBirth"),
          gender: form.get("gender"),
          identificationType: form.get("identificationType"),
          identificationNumber: form.get("identificationNumber"),
          jerseyNumber: Number(form.get("jerseyNumber")),
          playingPosition: form.get("playingPosition"),
          nationality: form.get("nationality"),
          biography: form.get("biography"),
          phone: form.get("phone"),
          email: form.get("email"),
          photoUrl,
        }),
      });
      formElement.reset();
      setMessage("Player submitted for verification.");
      await refresh();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  async function saveTeamProfile(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await request(`/api/teams/${teamId}`, {
        method: "PATCH",
        body: JSON.stringify({
          teamName: form.get("teamName"),
          location: form.get("location"),
          county: form.get("county"),
          description: form.get("description"),
        }),
      });
      if (form.get("logo")?.size) {
        await uploadImage(form.get("logo"), "team-logo", teamId);
      }
      setMessage("Team profile updated.");
      await refresh();
    } catch (requestError) {
      setError(requestError.message);
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  async function updatePlayer(playerId, details) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await request(`/api/players/${playerId}`, {
        method: "PATCH",
        body: JSON.stringify(details),
      });
      setMessage("Player profile updated.");
      await refresh();
    } catch (requestError) {
      setError(requestError.message);
      throw requestError;
    } finally {
      setBusy(false);
    }
  }

  async function validateImport() {
    if (!importFile) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const form = new FormData();
      form.append("file", importFile);
      form.append("mode", "validate");
      const response = await fetch(`/api/teams/${teamId}/players/import`, {
        method: "POST",
        body: form,
      });
      const result = await response.json();
      setImportReport(result.report || null);
      if (!response.ok && !result.report) throw new Error(result.error || "Workbook validation failed.");
      if (result.report?.readyForImport) {
        setMessage("Workbook is valid. Review the report, then confirm the import.");
      }
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  async function commitImport() {
    if (!importFile || !importReport?.readyForImport) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const form = new FormData();
      form.append("file", importFile);
      form.append("mode", "commit");
      const response = await fetch(`/api/teams/${teamId}/players/import`, {
        method: "POST",
        body: form,
      });
      const result = await response.json();
      if (!response.ok) {
        setImportReport(result.report || null);
        throw new Error(result.error || "Player import failed.");
      }
      setMessage(`${result.importedCount} players imported. Possible duplicates are flagged for human review.`);
      setImportFile(null);
      setImportReport(null);
      await refresh();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  async function reviewPlayer(playerId, status, reason) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await request(`/api/players/${playerId}/verification`, {
        method: "PATCH",
        body: JSON.stringify({ status, reason }),
      });
      if (result.pass?.qrDataUrl) {
        setQrByPlayer((previous) => ({
          ...previous,
          [playerId]: { dataUrl: result.pass.qrDataUrl, registrationNumber: result.player.registrationNumber },
        }));
      }
      setMessage(`Player marked ${status}.`);
      await refresh();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  async function resolveDuplicate(playerId, resolution, notes) {
    setBusy(true);
    setError("");
    try {
      await request(`/api/players/${playerId}/duplicates`, {
        method: "PATCH",
        body: JSON.stringify({ resolution, notes }),
      });
      setMessage("Possible duplicate review recorded.");
      await refresh();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  async function showQr(player) {
    setError("");
    try {
      const result = await request(`/api/players/${player._id}/qr`);
      setQrByPlayer((previous) => ({
        ...previous,
        [player._id]: { dataUrl: result.pass.qrDataUrl, registrationNumber: player.registrationNumber },
      }));
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  async function saveLineup() {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await request(`/api/teams/${teamId}/lineup`, {
        method: "PUT",
        body: JSON.stringify({ playerIds: selectedIds }),
      });
      setMessage("Official lineup saved.");
      await refresh();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  if (error && !team) return <p role="alert" className="text-sm text-destructive">{error}</p>;
  if (!team) return <p className="text-sm text-muted-foreground">Loading team…</p>;

  const canRegisterPlayers =
    team.status === "approved" &&
    ["approved", "active", "published"].includes(tournament?.status) &&
    tournament?.approvalStatus === "approved" &&
    tournament?.paymentStatus === "successful";
  const canUseLineup = canRegisterPlayers && ["approved", "active", "published"].includes(tournament?.status);
  const canManageProfiles = ["system_owner", "tournament_organizer", "team_manager"].includes(role);
  const canEditTeamProfile =
    ["system_owner", "tournament_organizer"].includes(role) ||
    (role === "team_manager" && ["submitted", "changes_requested"].includes(team.status));

  return (
    <section className="space-y-6">
      <header className="flex flex-wrap items-center gap-3">
        {team.logoUrl && <img src={team.logoUrl} alt="" className="h-14 w-14 rounded object-cover" />}
        <div>
          <h1 className="text-2xl font-bold">{team.teamName} · Players</h1>
          <p className="text-sm text-muted-foreground">{tournament?.name} · Team status: {team.status} · Roster: {players.length}/{tournament?.maxPlayersPerTeam}</p>
        </div>
        <Link href={`/competition/tournaments/${team.tournamentId}/teams`} className="ml-auto text-sm text-primary underline">Back to teams</Link>
      </header>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {message && <p role="status" className="text-sm text-success">{message}</p>}
      {canManageProfiles && canEditTeamProfile && (
        <form onSubmit={saveTeamProfile} className="grid gap-3 rounded-lg border p-4 sm:grid-cols-2">
          <h2 className="font-semibold sm:col-span-2">Edit team profile</h2>
          <label className="space-y-1 text-sm"><span>Team name</span><input name="teamName" required maxLength={120} defaultValue={team.teamName} className="w-full rounded border bg-background px-3 py-2" /></label>
          <label className="space-y-1 text-sm"><span>Location</span><input name="location" required maxLength={200} defaultValue={team.location} className="w-full rounded border bg-background px-3 py-2" /></label>
          <label className="space-y-1 text-sm"><span>County or region</span><input name="county" required maxLength={80} defaultValue={team.county} className="w-full rounded border bg-background px-3 py-2" /></label>
          <label className="space-y-1 text-sm sm:col-span-2"><span>Description</span><textarea name="description" maxLength={3000} rows={3} defaultValue={team.description || ""} className="w-full rounded border bg-background px-3 py-2" /></label>
          <label className="space-y-1 text-sm sm:col-span-2"><span>Team logo or image (optional)</span><input name="logo" type="file" accept="image/png,image/jpeg,image/webp" className="w-full text-sm" /></label>
          <button disabled={busy} className="w-fit rounded bg-primary px-4 py-2 font-semibold text-primary-foreground disabled:opacity-50">{busy ? "Saving…" : "Save team profile"}</button>
        </form>
      )}
      {role === "team_manager" && !canEditTeamProfile && (
        <p className="rounded border p-3 text-sm text-muted-foreground">Team profile changes are available while the registration is submitted or awaiting corrections.</p>
      )}
      {!canRegisterPlayers && <p className="rounded border p-3 text-sm text-muted-foreground">Player registration requires an approved team and a fee-cleared, owner-approved tournament.</p>}
      {canRegisterPlayers && (
        <div className="grid gap-6 lg:grid-cols-2">
          <form onSubmit={registerPlayer} className="grid gap-3 rounded-lg border p-4 sm:grid-cols-2">
            <h2 className="font-semibold sm:col-span-2">Register one player</h2>
            <label className="space-y-1 text-sm sm:col-span-2"><span>Full name</span><input name="fullName" required maxLength={160} className="w-full rounded border bg-background px-3 py-2" /></label>
            <label className="space-y-1 text-sm"><span>Date of birth</span><input name="dateOfBirth" type="date" required className="w-full rounded border bg-background px-3 py-2" /></label>
            <label className="space-y-1 text-sm"><span>Gender</span><select name="gender" className="w-full rounded border bg-background px-3 py-2"><option value="prefer_not_to_say">Prefer not to say</option><option value="male">Male</option><option value="female">Female</option><option value="other">Other</option></select></label>
            <label className="space-y-1 text-sm"><span>Jersey number</span><input name="jerseyNumber" type="number" min="0" max="999" required className="w-full rounded border bg-background px-3 py-2" /></label>
            <label className="space-y-1 text-sm"><span>Playing position</span><input name="playingPosition" maxLength={60} className="w-full rounded border bg-background px-3 py-2" /></label>
            <label className="space-y-1 text-sm"><span>Nationality</span><input name="nationality" maxLength={80} className="w-full rounded border bg-background px-3 py-2" /></label>
            <label className="space-y-1 text-sm sm:col-span-2"><span>Biography</span><textarea name="biography" maxLength={1200} rows={3} className="w-full rounded border bg-background px-3 py-2" /></label>
            <label className="space-y-1 text-sm"><span>Identification type</span><input name="identificationType" maxLength={40} required={tournament?.requirePlayerIdentification} className="w-full rounded border bg-background px-3 py-2" /></label>
            <label className="space-y-1 text-sm"><span>Identification number</span><input name="identificationNumber" maxLength={100} required={tournament?.requirePlayerIdentification} className="w-full rounded border bg-background px-3 py-2" /></label>
            <label className="space-y-1 text-sm"><span>Phone (optional)</span><input name="phone" type="tel" maxLength={30} className="w-full rounded border bg-background px-3 py-2" /></label>
            <label className="space-y-1 text-sm"><span>Email (optional)</span><input name="email" type="email" maxLength={254} className="w-full rounded border bg-background px-3 py-2" /></label>
            <label className="space-y-1 text-sm sm:col-span-2"><span>Player photo (optional)</span><input name="photo" type="file" accept="image/png,image/jpeg,image/webp" className="w-full text-sm" /></label>
            <button disabled={busy} className="w-fit rounded bg-primary px-4 py-2 font-semibold text-primary-foreground disabled:opacity-50">{busy ? "Submitting…" : "Submit player"}</button>
          </form>
          <section className="space-y-3 rounded-lg border p-4">
            <h2 className="font-semibold">Bulk import players</h2>
            <p className="text-sm text-muted-foreground">Upload the template to validate each row first. No players are accepted until you confirm a clean workbook.</p>
            <a href={`/api/teams/${teamId}/players/template`} className="text-sm text-primary underline">Download Excel template</a>
            <input type="file" accept=".xlsx" onChange={(event) => { setImportFile(event.target.files?.[0] || null); setImportReport(null); }} className="block w-full text-sm" />
            <button disabled={!importFile || busy} onClick={validateImport} className="rounded border px-3 py-2 text-sm disabled:opacity-50">{busy ? "Validating…" : "Validate workbook"}</button>
            {importReport && (
              <div className="space-y-2 rounded bg-card p-3">
                <p className="text-sm">{importReport.validRowCount} of {importReport.totalRows} rows valid.</p>
                {!!importReport.errors.length && (
                  <ul className="max-h-48 space-y-1 overflow-auto text-sm text-destructive">
                    {importReport.errors.map((item, index) => <li key={`${item.row}-${item.field}-${index}`}>Row {item.row || "—"} · {item.field}: {item.message}</li>)}
                  </ul>
                )}
                {!!importReport.duplicateWarnings.length && (
                  <ul className="space-y-1 text-sm text-amber-700">
                    {importReport.duplicateWarnings.map((item) => <li key={item.row}>Row {item.row}: possible duplicate in {item.possibleTeams.join(", ")}; records will be flagged for review.</li>)}
                  </ul>
                )}
                {importReport.readyForImport && <button disabled={busy} onClick={commitImport} className="rounded bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50">Import validated players</button>}
              </div>
            )}
          </section>
        </div>
      )}
      {canUseLineup && (
        <section className="space-y-3 rounded-lg border p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div><h2 className="font-semibold">Official lineup</h2><p className="text-xs text-muted-foreground">Only verified players can be saved.</p></div>
            <button disabled={busy} onClick={saveLineup} className="rounded border px-3 py-2 text-sm disabled:opacity-50">Save lineup ({selectedIds.length})</button>
          </div>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {players.map((player) => (
              <label key={player._id} className="flex items-start gap-2 rounded border p-2 text-sm">
                <input type="checkbox" checked={selectedIds.includes(String(player._id))} onChange={(event) => setSelectedIds((previous) => event.target.checked ? [...previous, String(player._id)] : previous.filter((id) => id !== String(player._id)))} />
                <span>{player.fullName} · #{player.jerseyNumber}<span className="block text-xs capitalize text-muted-foreground">{player.status}{player.duplicateReviewStatus === "flagged" ? " · possible duplicate" : ""}</span></span>
              </label>
            ))}
          </div>
        </section>
      )}
      <section className="space-y-3">
        <h2 className="font-semibold">Player roster ({players.length})</h2>
        {players.map((player) => (
          <PlayerCard
            key={player._id}
            player={player}
            teamId={teamId}
            isReviewer={isReviewer}
            canEditProfile={
              ["system_owner", "tournament_organizer"].includes(role) ||
              (role === "team_manager" && ["submitted", "under_review"].includes(player.status))
            }
            busy={busy}
            qr={qrByPlayer[player._id]}
            onReview={reviewPlayer}
            onDuplicate={resolveDuplicate}
            onShowQr={showQr}
            onUpdate={updatePlayer}
          />
        ))}
        {!players.length && <p className="text-sm text-muted-foreground">No players registered.</p>}
      </section>
    </section>
  );
}

function PlayerCard({ player, teamId, isReviewer, canEditProfile, busy, qr, onReview, onDuplicate, onShowQr, onUpdate }) {
  const [reason, setReason] = useState("");
  const [duplicateNotes, setDuplicateNotes] = useState("");
  const [editing, setEditing] = useState(false);
  const [profileError, setProfileError] = useState("");

  async function saveProfile(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setProfileError("");
    try {
      const photoUrl = form.get("photo")?.size
        ? await uploadImage(form.get("photo"), "player-photo-upload", teamId)
        : player.photoUrl || "";
      await onUpdate(player._id, {
        fullName: form.get("fullName"),
        dateOfBirth: form.get("dateOfBirth"),
        jerseyNumber: Number(form.get("jerseyNumber")),
        playingPosition: form.get("playingPosition"),
        nationality: form.get("nationality"),
        biography: form.get("biography"),
        photoUrl,
      });
      setEditing(false);
    } catch (requestError) {
      setProfileError(requestError.message);
    }
  }

  return (
    <article className="space-y-3 rounded-lg border p-4">
      <div className="flex flex-wrap items-center gap-3">
        {player.photoUrl && <img src={player.photoUrl} alt="" className="h-14 w-14 rounded-full object-cover" />}
        <div className="min-w-0 flex-1">
          <h3 className="font-semibold">{player.fullName} <span className="font-normal text-muted-foreground">#{player.jerseyNumber}</span></h3>
          <p className="text-sm text-muted-foreground">{player.playingPosition || "Position not set"} · {new Date(player.dateOfBirth).toLocaleDateString()} · <span className="capitalize">{player.status}</span></p>
          {player.registrationNumber && <p className="text-xs text-muted-foreground">{player.registrationNumber}</p>}
          {player.reviewNotes && <p className="mt-1 text-sm">{player.reviewNotes}</p>}
        </div>
        {player.status === "verified" && <button onClick={() => onShowQr(player)} className="rounded border px-3 py-2 text-sm">Show QR pass</button>}
        {canEditProfile && <button type="button" onClick={() => setEditing((value) => !value)} className="rounded border px-3 py-2 text-sm">{editing ? "Close editor" : "Edit profile"}</button>}
      </div>
      {editing && (
        <form onSubmit={saveProfile} className="grid gap-3 border-t pt-3 sm:grid-cols-2">
          {profileError && <p role="alert" className="text-sm text-destructive sm:col-span-2">{profileError}</p>}
          <label className="space-y-1 text-sm"><span>Full name</span><input name="fullName" required maxLength={160} defaultValue={player.fullName} className="w-full rounded border bg-background px-3 py-2" /></label>
          <label className="space-y-1 text-sm"><span>Date of birth</span><input name="dateOfBirth" type="date" required defaultValue={dateInputValue(player.dateOfBirth)} className="w-full rounded border bg-background px-3 py-2" /></label>
          <label className="space-y-1 text-sm"><span>Jersey number</span><input name="jerseyNumber" type="number" min="0" max="999" required defaultValue={player.jerseyNumber} className="w-full rounded border bg-background px-3 py-2" /></label>
          <label className="space-y-1 text-sm"><span>Playing position</span><input name="playingPosition" maxLength={60} defaultValue={player.playingPosition || ""} className="w-full rounded border bg-background px-3 py-2" /></label>
          <label className="space-y-1 text-sm"><span>Nationality</span><input name="nationality" maxLength={80} defaultValue={player.nationality || ""} className="w-full rounded border bg-background px-3 py-2" /></label>
          <label className="space-y-1 text-sm"><span>Player photograph</span><input name="photo" type="file" accept="image/png,image/jpeg,image/webp" className="w-full text-sm" /></label>
          <label className="space-y-1 text-sm sm:col-span-2"><span>Biography</span><textarea name="biography" maxLength={1200} rows={3} defaultValue={player.biography || ""} className="w-full rounded border bg-background px-3 py-2" /></label>
          <button disabled={busy} className="w-fit rounded bg-primary px-4 py-2 font-semibold text-primary-foreground disabled:opacity-50">{busy ? "Saving…" : "Save player profile"}</button>
        </form>
      )}
      {player.duplicateReviewStatus === "flagged" && (
        <div className="space-y-2 rounded bg-amber-50 p-3 text-sm">
          <p className="font-medium">Possible duplicate across teams — human review required.</p>
          {isReviewer && (
            <>
              <textarea required value={duplicateNotes} onChange={(event) => setDuplicateNotes(event.target.value)} placeholder="Record how you resolved the possible duplicate" className="w-full rounded border bg-background px-3 py-2" />
              <div className="flex gap-2">
                <button disabled={busy || !duplicateNotes.trim()} onClick={() => onDuplicate(player._id, "not_duplicate", duplicateNotes)} className="rounded border px-3 py-2">Not a duplicate</button>
                <button disabled={busy || !duplicateNotes.trim()} onClick={() => onDuplicate(player._id, "confirmed_duplicate", duplicateNotes)} className="rounded border px-3 py-2">Confirm duplicate</button>
              </div>
            </>
          )}
        </div>
      )}
      {isReviewer && player.status !== "verified" && player.status !== "rejected" && (
        <div className="grid gap-2 border-t pt-3 sm:grid-cols-[1fr_auto]">
          <textarea value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Verification decision reason (required)" className="rounded border bg-background px-3 py-2 text-sm" />
          <div className="flex flex-wrap gap-2 sm:flex-col">
            <button disabled={busy || !reason.trim()} onClick={() => onReview(player._id, "under_review", reason)} className="rounded border px-3 py-2 text-sm">Under review</button>
            <button disabled={busy || !reason.trim() || player.duplicateReviewStatus === "flagged"} onClick={() => onReview(player._id, "verified", reason)} className="rounded bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground">Verify</button>
            <button disabled={busy || !reason.trim()} onClick={() => onReview(player._id, "rejected", reason)} className="rounded border px-3 py-2 text-sm">Reject</button>
            <button disabled={busy || !reason.trim()} onClick={() => onReview(player._id, "suspended", reason)} className="rounded border px-3 py-2 text-sm">Suspend</button>
          </div>
        </div>
      )}
      {isReviewer && player.status === "verified" && (
        <div className="flex items-center gap-2 border-t pt-3">
          <input value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Suspension reason" className="min-w-0 flex-1 rounded border bg-background px-3 py-2 text-sm" />
          <button disabled={busy || !reason.trim()} onClick={() => onReview(player._id, "suspended", reason)} className="rounded border px-3 py-2 text-sm">Suspend</button>
        </div>
      )}
      {qr && <div className="flex items-center gap-3 border-t pt-3"><img src={qr.dataUrl} alt={`QR pass for ${player.fullName}`} className="h-28 w-28" /><div><p className="font-medium">{qr.registrationNumber}</p><a href={qr.dataUrl} download={`${qr.registrationNumber}.png`} className="text-sm text-primary underline">Download QR pass</a></div></div>}
    </article>
  );
}

export function PlayerLookup() {
  const [playerNumber, setPlayerNumber] = useState("");
  const [player, setPlayer] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function lookup(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setPlayer(null);
    try {
      const result = await request(`/api/players/lookup?number=${encodeURIComponent(playerNumber)}`);
      setPlayer(result.player);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto max-w-xl space-y-5 px-4 py-12">
      <header><h1 className="text-2xl font-bold">Player eligibility lookup</h1><p className="mt-1 text-sm text-muted-foreground">Enter the registration number shown on a Sokamashinani QR pass.</p></header>
      <form onSubmit={lookup} className="flex gap-2">
        <input value={playerNumber} onChange={(event) => setPlayerNumber(event.target.value)} required placeholder="LS-2026-0123456789ABCDEF" className="min-w-0 flex-1 rounded border bg-background px-3 py-2" />
        <button disabled={busy} className="rounded bg-primary px-4 py-2 font-semibold text-primary-foreground disabled:opacity-50">{busy ? "Checking…" : "Check"}</button>
      </form>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {player && (
        <article className="rounded-lg border p-5">
          <h2 className="text-lg font-semibold">{player.fullName}</h2>
          <p>{player.registrationNumber}</p>
          <p className="mt-2 text-sm text-muted-foreground">{player.team} · {player.tournament}</p>
          <p className={`mt-4 font-bold ${player.eligible ? "text-success" : "text-destructive"}`}>
            {player.eligible ? "ELIGIBLE" : `NOT ELIGIBLE · ${player.status}`}
          </p>
        </article>
      )}
    </main>
  );
}
