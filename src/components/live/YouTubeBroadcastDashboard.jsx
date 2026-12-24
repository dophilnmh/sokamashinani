"use client";

import { useEffect, useState } from "react";

async function request(path, options = {}) {
  const response = await fetch(path, { ...options, cache: "no-store", headers: { "Content-Type": "application/json" } });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Broadcast request failed.");
  return result;
}

export default function YouTubeBroadcastDashboard() {
  const [options, setOptions] = useState({ tournaments: [], matches: [] });
  const [broadcasts, setBroadcasts] = useState([]);
  const [canReview, setCanReview] = useState(false);
  const [tournamentId, setTournamentId] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState("");

  async function refresh() {
    const [available, result] = await Promise.all([request("/api/youtube-broadcasts/options"), request("/api/youtube-broadcasts")]);
    setOptions(available);
    setBroadcasts(result.broadcasts);
    setCanReview(result.canReview);
  }

  useEffect(() => {
    let active = true;
    Promise.all([request("/api/youtube-broadcasts/options"), request("/api/youtube-broadcasts")])
      .then(([available, result]) => {
        if (active) { setOptions(available); setBroadcasts(result.broadcasts); setCanReview(result.canReview); }
      }).catch((loadError) => { if (active) setError(loadError.message); });
    return () => { active = false; };
  }, []);

  async function submit(event) {
    event.preventDefault();
    const element = event.currentTarget;
    const form = new FormData(element);
    setBusy(true); setError(""); setMessage("");
    try {
      await request("/api/youtube-broadcasts", { method: "POST", body: JSON.stringify({
        tournamentId, matchId: form.get("matchId"), broadcasterName: form.get("broadcasterName"),
        youtubeUrl: form.get("youtubeUrl"), title: form.get("title"), accessType: "free",
      }) });
      element.reset(); setTournamentId(""); setMessage("Broadcast submitted for owner approval.");
      await refresh();
    } catch (submitError) { setError(submitError.message); } finally { setBusy(false); }
  }

  async function action(id, name) {
    if (name === "remove" && !window.confirm("Remove this broadcast from the platform?")) return;
    setBusy(true); setError(""); setMessage("");
    try {
      await request(`/api/youtube-broadcasts/${id}`, { method: "PATCH", body: JSON.stringify({ action: name }) });
      setMessage(`Broadcast ${name} completed.`);
      await refresh();
    } catch (actionError) { setError(actionError.message); } finally { setBusy(false); }
  }

  const matches = options.matches.filter((match) => String(match.tournamentId) === tournamentId);
  const field = "w-full rounded border bg-background px-3 py-2";
  return <section className="space-y-5">
    <header><h1 className="text-2xl font-bold">YouTube live broadcasting</h1><p className="mt-1 text-sm text-muted-foreground">Stream on your own YouTube channel and submit its link. No stream key is needed. YouTube viewing is free; use the existing streaming service for premium access.</p></header>
    {error && <p role="alert" className="rounded border border-destructive/40 p-3 text-sm text-destructive">{error}</p>}
    {message && <p role="status" className="text-sm text-green-700">{message}</p>}
    <form onSubmit={submit} className="grid gap-3 rounded-lg border p-4 md:grid-cols-2">
      <h2 className="font-semibold md:col-span-2">Submit a YouTube broadcast</h2>
      <label className="space-y-1 text-sm"><span>Tournament</span><select value={tournamentId} onChange={(event) => setTournamentId(event.target.value)} required className={field}><option value="">Select tournament</option>{options.tournaments.map((tournament) => <option key={tournament._id} value={tournament._id}>{tournament.name}</option>)}</select></label>
      <label className="space-y-1 text-sm"><span>Match</span><select name="matchId" key={tournamentId} required className={field}><option value="">Select match</option>{matches.map((match) => <option key={match._id} value={match._id}>{match.homeTeamId?.teamName || "Home"} vs {match.awayTeamId?.teamName || "Away"} · {match.kickoffAt ? new Date(match.kickoffAt).toLocaleString() : "TBD"}</option>)}</select></label>
      <label className="space-y-1 text-sm"><span>Broadcaster name</span><input name="broadcasterName" required maxLength={160} className={field} /></label>
      <label className="space-y-1 text-sm"><span>Broadcast title</span><input name="title" required maxLength={160} className={field} /></label>
      <label className="space-y-1 text-sm md:col-span-2"><span>YouTube Live URL</span><input name="youtubeUrl" type="url" required maxLength={2000} className={field} /></label>
      <p className="text-sm text-muted-foreground">Viewing: Free</p>
      <button disabled={busy || !matches.length} className="w-fit rounded bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50 md:col-span-2">Submit for approval</button>
    </form>
    <section className="space-y-3"><h2 className="font-semibold">YouTube broadcast requests</h2>
      {broadcasts.map((broadcast) => <article key={broadcast._id} className="space-y-3 rounded-lg border p-4">
        <div><h3 className="font-semibold">{broadcast.title}</h3><p className="text-sm text-muted-foreground">{broadcast.tournamentId?.name} · {broadcast.matchId?.homeTeamId?.teamName} vs {broadcast.matchId?.awayTeamId?.teamName} · {broadcast.broadcasterName}</p>
          <p className="text-sm">Approval: {broadcast.approvalStatus} · YouTube: {broadcast.availability} · {broadcast.published ? "Published" : "Unpublished"} · Free</p></div>
        {canReview && <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setPreview(preview === broadcast._id ? "" : broadcast._id)} className="rounded border px-3 py-2 text-sm">Preview</button>
          {["approve", "reject", "publish", "unpublish", "refresh", "remove"].map((item) => <button key={item} type="button" disabled={busy || (item === "publish" && broadcast.approvalStatus !== "approved")} onClick={() => action(broadcast._id, item)} className="rounded border px-3 py-2 text-sm capitalize disabled:opacity-50">{item === "refresh" ? "Refresh status" : item}</button>)}
        </div>}
        {canReview && preview === broadcast._id && <iframe className="aspect-video w-full rounded-lg bg-black" src={`https://www.youtube-nocookie.com/embed/${broadcast.youtubeVideoId}`} title={`Preview: ${broadcast.title}`} allow="encrypted-media; picture-in-picture" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />}
      </article>)}
      {!broadcasts.length && <p className="text-sm text-muted-foreground">No YouTube broadcasts submitted yet.</p>}
    </section>
  </section>;
}
