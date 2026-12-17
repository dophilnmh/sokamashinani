"use client";

import { useEffect, useState } from "react";

async function request(path, options) {
  const response = await fetch(path, {
    ...options,
    headers: { "Content-Type": "application/json", ...(options?.headers || {}) },
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Request failed.");
  return result;
}

export default function OwnerLiveStreamPricing() {
  const [tournaments, setTournaments] = useState([]);
  const [broadcasts, setBroadcasts] = useState([]);
  const [prices, setPrices] = useState({});
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [stats, setStats] = useState({});

  async function refresh() {
    const [tournamentResult, broadcastResult] = await Promise.all([
      request("/api/owner/tournaments"),
      request("/api/live-broadcasts"),
    ]);
    setTournaments(tournamentResult.tournaments);
    setBroadcasts(broadcastResult.broadcasts);
    setPrices(Object.fromEntries(
      broadcastResult.broadcasts.map((broadcast) => [
        broadcast.id,
        { priceKES: broadcast.priceKES, accessType: broadcast.accessType, previewMinutes: broadcast.previewMinutes },
      ])
    ));
  }

  useEffect(() => {
    Promise.all([
      request("/api/owner/tournaments"),
      request("/api/live-broadcasts"),
    ])
      .then(([tournamentResult, broadcastResult]) => {
        setTournaments(tournamentResult.tournaments);
        setBroadcasts(broadcastResult.broadcasts);
        setPrices(Object.fromEntries(
          broadcastResult.broadcasts.map((broadcast) => [
            broadcast.id,
            {
              priceKES: broadcast.priceKES,
              accessType: broadcast.accessType,
              previewMinutes: broadcast.previewMinutes,
            },
          ])
        ));
      })
      .catch((requestError) => setError(requestError.message));
  }, []);

  async function saveTournament(tournament, event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const value = String(form.get("priceKES")).trim();
    const priceKES = value === "" ? null : Number(value);
    setError("");
    try {
      await request(`/api/owner/tournaments/${tournament._id}/live-stream-settings`, {
        method: "PUT",
        body: JSON.stringify({ priceKES }),
      });
      setMessage(`Saved pricing for ${tournament.name}.`);
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  async function saveBroadcast(broadcast) {
    setError("");
    try {
      await request(`/api/live-broadcasts/${broadcast.id}`, {
        method: "PATCH",
        body: JSON.stringify(prices[broadcast.id]),
      });
      setMessage(`Saved pricing for ${broadcast.title}.`);
      await refresh();
    } catch (requestError) {
      setError(requestError.message);
    }

    async function loadStats(broadcast) {
      setError("");
      try {
        const result = await request(`/api/live-broadcasts/${broadcast.id}/stats`);
        setStats((current) => ({ ...current, [broadcast.id]: result.stats }));
      } catch (requestError) {
        setError(requestError.message);
      }
    }
  }

  return (
    <section className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold">Live stream pricing</h1>
        <p className="mt-1 text-sm text-muted-foreground">Tournament prices override the platform default. Individual scheduled broadcasts can also be priced here. Purchases last for the rest of that broadcast.</p>
      </header>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {message && <p role="status" className="text-sm text-success">{message}</p>}
      <section className="space-y-3">
        <h2 className="font-semibold">Broadcast performance and collections</h2>
        {broadcasts.map((broadcast) => (
          <article key={broadcast.id} className="rounded-lg border p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div><h3 className="font-medium">{broadcast.title}</h3><p className="text-sm text-muted-foreground">{broadcast.status} · {broadcast.tournament?.name}</p></div>
              <button onClick={() => loadStats(broadcast)} className="rounded border px-3 py-2 text-sm">Load stats</button>
            </div>
            {stats[broadcast.id] && <p className="mt-2 text-sm text-muted-foreground">Current viewers: {stats[broadcast.id].currentViewers} · Peak observed: {stats[broadcast.id].peakConcurrentViewers} · Preview sessions: {stats[broadcast.id].previewViewerSessions} · Paid unlocks: {stats[broadcast.id].paidUnlocks} · Gross collections: KES {stats[broadcast.id].grossCollectionsKES} · Total views are not reported by this live-input endpoint.</p>}
          </article>
        ))}
      </section>
      <section className="space-y-3">
        <h2 className="font-semibold">Tournament overrides</h2>
        {tournaments.map((tournament) => (
          <form key={tournament._id} onSubmit={(event) => saveTournament(tournament, event)} className="flex flex-wrap items-end gap-3 rounded-lg border p-4">
            <label className="min-w-60 flex-1 space-y-1 text-sm"><span>{tournament.name}</span>
              <input name="priceKES" type="number" min="0" max="100000" step="1" defaultValue={tournament.liveStreamPriceKES ?? ""} placeholder="Use platform default" className="w-full rounded border bg-background px-3 py-2" />
            </label>
            <button className="rounded bg-primary px-3 py-2 text-sm text-primary-foreground">Save override</button>
          </form>
        ))}
      </section>
      <section className="space-y-3">
        <h2 className="font-semibold">Scheduled broadcast overrides</h2>
        {broadcasts.filter(({ status }) => status === "scheduled").map((broadcast) => (
          <article key={broadcast.id} className="flex flex-wrap items-end gap-3 rounded-lg border p-4">
            <div className="min-w-56 flex-1"><h3 className="font-medium">{broadcast.title}</h3><p className="text-sm text-muted-foreground">{broadcast.tournament?.name}</p></div>
            <label className="space-y-1 text-sm"><span>Access</span>
              <select value={prices[broadcast.id]?.accessType || "preview"} onChange={(event) => setPrices((current) => ({ ...current, [broadcast.id]: { ...current[broadcast.id], accessType: event.target.value } }))} className="rounded border bg-background px-3 py-2">
                <option value="preview">Preview then pay</option><option value="paid">Paid</option><option value="free">Free</option>
              </select>
            </label>
            <label className="space-y-1 text-sm"><span>Price (KES)</span>
              <input type="number" min="0" max="100000" step="1" value={prices[broadcast.id]?.priceKES ?? 0} onChange={(event) => setPrices((current) => ({ ...current, [broadcast.id]: { ...current[broadcast.id], priceKES: Number(event.target.value) } }))} className="w-32 rounded border bg-background px-3 py-2" />
            </label>
            <label className="space-y-1 text-sm"><span>Preview (min)</span>
              <select value={prices[broadcast.id]?.previewMinutes || 2} onChange={(event) => setPrices((current) => ({ ...current, [broadcast.id]: { ...current[broadcast.id], previewMinutes: Number(event.target.value) } }))} className="rounded border bg-background px-3 py-2">
                {[2, 5, 10].map((minutes) => <option key={minutes} value={minutes}>{minutes}</option>)}
              </select>
            </label>
            <button onClick={() => saveBroadcast(broadcast)} className="rounded bg-primary px-3 py-2 text-sm text-primary-foreground">Save</button>
          </article>
        ))}
      </section>
    </section>
  );
}
