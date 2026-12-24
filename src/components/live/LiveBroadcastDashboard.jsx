"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

async function request(path, options) {
  const response = await fetch(path, {
    ...options,
    headers: { "Content-Type": "application/json", ...(options?.headers || {}) },
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Request failed.");
  return result;
}

function matchLabel(match) {
  return `${match.homeTeam?.teamName || match.homeTeamId?.teamName || "Home"} vs ${match.awayTeam?.teamName || match.awayTeamId?.teamName || "Away"}`;
}

export default function LiveBroadcastDashboard({ matchFirst = false }) {
  const [broadcasts, setBroadcasts] = useState([]);
  const [options, setOptions] = useState({ tournaments: [], matches: [] });
  const [ingest, setIngest] = useState(null);
  const [selectedTournamentId, setSelectedTournamentId] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [stats, setStats] = useState({});

  async function refresh() {
    const [broadcastResult, optionsResult] = await Promise.all([
      request("/api/live-broadcasts"),
      request("/api/live-broadcasts/options"),
    ]);
    setBroadcasts(broadcastResult.broadcasts);
    setOptions(optionsResult);
  }

  useEffect(() => {
    let active = true;
    Promise.all([request("/api/live-broadcasts"), request("/api/live-broadcasts/options")])
      .then(([broadcastResult, optionsResult]) => {
        if (!active) return;
        setBroadcasts(broadcastResult.broadcasts);
        setOptions(optionsResult);
      })
      .catch((requestError) => {
        if (active) setError(requestError.message);
      });
    return () => { active = false; };
  }, []);

  async function createBroadcast(event) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    setBusy(true);
    setError("");
    try {
      const selectedMatch = options.matches.find((match) => match.id === form.get("matchId"));
      if (!selectedMatch) throw new Error("Choose a match from the selected tournament.");
      const result = await request("/api/live-broadcasts", {
        method: "POST",
        body: JSON.stringify({
          tournamentId: matchFirst ? selectedMatch.tournamentId : form.get("tournamentId"),
          matchId: form.get("matchId"),
          title: form.get("title"),
          description: form.get("description"),
          thumbnailUrl: form.get("thumbnailUrl"),
          scheduledStartAt: new Date(form.get("scheduledStartAt")).toISOString(),
          accessType: form.get("accessType"),
        }),
      });
      setIngest(result.ingest);
      formElement.reset();
      await refresh();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  async function control(id, action) {
    setError("");
    try {
      await request(`/api/live-broadcasts/${id}/control`, {
        method: "POST",
        body: JSON.stringify({ action }),
      });
      await refresh();
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  async function loadStats(id) {
    setError("");
    try {
      const result = await request(`/api/live-broadcasts/${id}/stats`);
      setStats((current) => ({ ...current, [id]: result.stats }));
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  async function loadCredentials(id) {
    setError("");
    try {
      const result = await request(`/api/live-broadcasts/${id}/credentials`);
      setIngest(result.ingest);
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  async function uploadThumbnail(id, file) {
    if (!file) return;
    setBusy(true);
    setError("");
    try {
      const form = new FormData();
      form.set("file", file);
      form.set("targetType", "mux-broadcast-thumbnail");
      form.set("targetId", id);
      const response = await fetch("/api/uploads/images", { method: "POST", body: form });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Thumbnail upload failed.");
      await refresh();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  const matches = options.matches.filter(
    (match) => !match.alreadyScheduled && (matchFirst || match.tournamentId === selectedTournamentId)
  );
  return (
    <section className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold">Live broadcasts</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Schedule eligible tournament matches, then send your encoder to Mux RTMP ingest.
        </p>
        <Link href="/live" className="mt-2 inline-block text-sm text-primary underline">View public live streams</Link>
      </header>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {ingest && (
        <section className="space-y-2 rounded-lg border border-primary p-4" aria-live="polite">
          <h2 className="font-semibold">RTMP ingest credentials</h2>
          <p className="text-sm">Keep the RTMP stream key private. Credential access is restricted and audited.</p>
          <p className="text-sm"><strong>Server:</strong> {ingest.url}</p>
          <p className="break-all font-mono text-sm"><strong>Stream key:</strong> {ingest.streamKey}</p>
          <button type="button" onClick={() => setIngest(null)} className="rounded border px-3 py-1 text-sm">Hide credentials</button>
        </section>
      )}
      <form onSubmit={createBroadcast} className="grid gap-3 rounded-lg border p-4 md:grid-cols-2">
        <h2 className="font-semibold md:col-span-2">Schedule a broadcast</h2>
        {!matchFirst && <label className="space-y-1 text-sm"><span>Tournament</span>
          <select name="tournamentId" required value={selectedTournamentId} onChange={(event) => setSelectedTournamentId(event.target.value)} className="w-full rounded border bg-background px-3 py-2">
            <option value="">Select a tournament</option>
            {options.tournaments.map((tournament) => <option key={tournament.id} value={tournament.id}>{tournament.name}</option>)}
          </select>
        </label>}
        <label className="space-y-1 text-sm"><span>{matchFirst ? "Upcoming or live published match" : "Published match"}</span>
          <select name="matchId" required className="w-full rounded border bg-background px-3 py-2">
            <option value="">Select a match</option>
            {matches.map((match) => (
              <option key={match.id} value={match.id}>
                {matchLabel(match)}{matchFirst ? ` · ${options.tournaments.find((item) => item.id === match.tournamentId)?.name || "Tournament"}` : ""} · {match.kickoffAt ? new Date(match.kickoffAt).toLocaleString() : "TBD"}
              </option>
            ))}
          </select>
        </label>
        {matchFirst && <p className="text-xs text-muted-foreground md:col-span-2">Mux supports published tournament matches; use a YouTube or Facebook link for standalone matches.</p>}
        <label className="space-y-1 text-sm"><span>Broadcast title</span><input name="title" required maxLength={160} className="w-full rounded border bg-background px-3 py-2" /></label>
        <label className="space-y-1 text-sm"><span>Scheduled start</span><input name="scheduledStartAt" type="datetime-local" required className="w-full rounded border bg-background px-3 py-2" /></label>
        <label className="space-y-1 text-sm"><span>Access</span>
          <select name="accessType" className="w-full rounded border bg-background px-3 py-2">
            <option value="preview">Free preview, then paid</option>
            <option value="paid">Paid from the beginning</option>
            <option value="free">Free</option>
          </select>
        </label>
        <label className="space-y-1 text-sm"><span>Thumbnail URL (optional, HTTPS)</span><input name="thumbnailUrl" type="url" maxLength={1000} className="w-full rounded border bg-background px-3 py-2" /></label>
        <label className="space-y-1 text-sm md:col-span-2"><span>Description</span><textarea name="description" rows={3} maxLength={3000} className="w-full rounded border bg-background px-3 py-2" /></label>
        <p className="text-xs text-muted-foreground md:col-span-2">Paid streams use the tournament override or owner-configured default. Preview duration is owner-configured.</p>
        <button disabled={busy || !matches.length} className="w-fit rounded bg-primary px-4 py-2 font-semibold text-primary-foreground disabled:opacity-50 md:col-span-2">
          {busy ? "Creating…" : "Create broadcast"}
        </button>
      </form>

      <section className="space-y-3">
        <h2 className="font-semibold">Broadcasts</h2>
        {broadcasts.map((broadcast) => (
          <article key={broadcast.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-4">
            <div>
              <h3 className="font-semibold">{broadcast.title}</h3>
              <p className="text-sm text-muted-foreground">
                {broadcast.tournament?.name} · {matchLabel(broadcast.match || {})} · {new Date(broadcast.scheduledStartAt).toLocaleString()}
              </p>
              <p className="text-sm capitalize">Status: {broadcast.status} · {broadcast.accessType} · KES {broadcast.priceKES}</p>
              {broadcast.providerError && <p role="status" className="text-sm text-destructive">{broadcast.providerError}</p>}
            </div>
            <div className="flex flex-wrap gap-2">
              <Link href={`/live/${broadcast.id}`} className="rounded border px-3 py-2 text-sm">Viewer page</Link>
              {matchFirst && <label className="cursor-pointer rounded border px-3 py-2 text-sm">Upload thumbnail<input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} className="sr-only" onChange={(event) => { uploadThumbnail(broadcast.id, event.target.files?.[0]); event.target.value = ""; }} /></label>}
              <button onClick={() => loadCredentials(broadcast.id)} className="rounded border px-3 py-2 text-sm">Ingest credentials</button>
              <button onClick={() => loadStats(broadcast.id)} className="rounded border px-3 py-2 text-sm">Audience stats</button>
              {broadcast.status === "scheduled" && <button onClick={() => control(broadcast.id, "start")} className="rounded bg-primary px-3 py-2 text-sm text-primary-foreground">Prepare stream</button>}
              {["preparing", "live"].includes(broadcast.status) && <button onClick={() => control(broadcast.id, "end")} className="rounded border px-3 py-2 text-sm">End stream</button>}
              {["scheduled", "preparing"].includes(broadcast.status) && <button onClick={() => control(broadcast.id, "cancel")} className="rounded border px-3 py-2 text-sm">Cancel</button>}
            </div>
            {stats[broadcast.id] && (
              <p className="w-full text-sm text-muted-foreground">
                Current: {stats[broadcast.id].currentViewers} · Peak observed: {stats[broadcast.id].peakConcurrentViewers} · Preview sessions: {stats[broadcast.id].previewViewerSessions} · Paid unlocks: {stats[broadcast.id].paidUnlocks} · Gross: KES {stats[broadcast.id].grossCollectionsKES}
              </p>
            )}
          </article>
        ))}
        {!broadcasts.length && <p className="text-sm text-muted-foreground">No broadcasts have been scheduled.</p>}
      </section>
    </section>
  );
}
