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

export default function TournamentBroadcasterManager() {
  const [tournaments, setTournaments] = useState([]);
  const [tournamentId, setTournamentId] = useState("");
  const [broadcasters, setBroadcasters] = useState([]);
  const [error, setError] = useState("");

  useEffect(() => {
    request("/api/tournaments")
      .then(({ tournaments: items }) => setTournaments(items.filter((item) =>
        ["approved", "active", "published"].includes(item.status)
      )))
      .catch((requestError) => setError(requestError.message));
  }, []);

  useEffect(() => {
    if (!tournamentId) return undefined;
    let active = true;
    request(`/api/tournaments/${tournamentId}/broadcasters`)
      .then(({ broadcasters: items }) => {
        if (active) setBroadcasters(items);
      })
      .catch((requestError) => {
        if (active) setError(requestError.message);
      });
    return () => { active = false; };
  }, [tournamentId]);

  async function changeAuthorization(item) {
    setError("");
    try {
      if (item.authorized) {
        const result = await request(`/api/tournaments/${tournamentId}/broadcasters?broadcasterId=${item.userId}`, {
          method: "DELETE",
        });
        if (result.shutdownWarnings?.length) {
          setError(`Authorization revoked, but provider shutdown needs attention: ${result.shutdownWarnings.join("; ")}`);
        }
      } else {
        await request(`/api/tournaments/${tournamentId}/broadcasters`, {
          method: "POST",
          body: JSON.stringify({ broadcasterId: item.userId }),
        });
      }
      const { broadcasters: updated } = await request(`/api/tournaments/${tournamentId}/broadcasters`);
      setBroadcasters(updated);
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  return (
    <section className="space-y-4">
      <header>
        <h1 className="text-2xl font-bold">Tournament broadcasters</h1>
        <p className="mt-1 text-sm text-muted-foreground">Authorize approved broadcasters before they can create official match streams.</p>
      </header>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <label className="block max-w-xl space-y-1 text-sm"><span>Tournament</span>
        <select value={tournamentId} onChange={(event) => setTournamentId(event.target.value)} className="w-full rounded border bg-background px-3 py-2">
          <option value="">Select a tournament</option>
          {tournaments.map((tournament) => <option key={tournament._id} value={tournament._id}>{tournament.name}</option>)}
        </select>
      </label>
      <div className="space-y-3">
        {(tournamentId ? broadcasters : []).map((item) => (
          <article key={item.userId} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-4">
            <div>
              <h2 className="font-semibold">{item.name} · {item.organizationName}</h2>
              <p className="text-sm text-muted-foreground">{item.accountName} · {item.email} · {item.phone}</p>
            </div>
            <button onClick={() => changeAuthorization(item)} className={`rounded px-3 py-2 text-sm ${item.authorized ? "border" : "bg-primary text-primary-foreground"}`}>
              {item.authorized ? "Revoke authorization" : "Authorize to stream"}
            </button>
          </article>
        ))}
        {tournamentId && !broadcasters.length && <p className="text-sm text-muted-foreground">No approved broadcasters are available.</p>}
      </div>
    </section>
  );
}
