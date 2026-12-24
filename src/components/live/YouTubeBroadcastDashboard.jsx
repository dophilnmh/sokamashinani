"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { facebookEmbedUrl } from "@/app/lib/facebook-live.mjs";
import { ownerLiveMatches } from "@/app/lib/owner-live-matches.mjs";

async function request(path, options = {}) {
  const response = await fetch(path, { ...options, cache: "no-store", headers: { "Content-Type": "application/json" } });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Broadcast request failed.");
  return result;
}

const field = "w-full rounded border bg-background px-3 py-2";
const statuses = ["upcoming", "live", "ended", "unavailable"];

function BroadcastForm({ options, owner, initial, selectedMatch, busy, onSubmit, onCancel }) {
  const [provider, setProvider] = useState(initial?.provider || "youtube");
  const [contentKind, setContentKind] = useState(selectedMatch?.category === "completed" ? "replay" : "live");
  const kind = "tournament";
  const [ownerMatchId, setOwnerMatchId] = useState(selectedMatch ? `${selectedMatch.kind}:${selectedMatch._id}` : "");
  const [tournamentId, setTournamentId] = useState("");
  const matches = kind === "standalone" ? options.standaloneMatches : options.matches.filter((match) => String(match.tournamentId) === tournamentId);
  const ownerMatches = ownerLiveMatches(options).filter((match) => contentKind === "replay" ? match.category === "completed" : ["upcoming", "live"].includes(match.category));
  return <form key={initial?._id || "create"} onSubmit={(event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const ownerMatch = owner && !initial ? ownerMatches.find((match) => `${match.kind}:${match._id}` === form.get("ownerMatch")) : null;
    onSubmit({
      provider, contentKind, matchKind: ownerMatch?.kind || kind, tournamentId: ownerMatch?.tournamentId || tournamentId, matchId: ownerMatch?._id || form.get("matchId"), title: form.get("title"),
      broadcasterName: form.get("broadcasterName"), description: form.get("description"),
      url: form.get("url"), availability: form.get("availability"), accessType: "free",
    }, event.currentTarget);
  }} className="grid gap-3 rounded-lg border p-4 md:grid-cols-2">
    <h2 className="font-semibold md:col-span-2">{initial ? "Edit broadcast" : owner ? "Publish a broadcast" : "Submit a broadcast"}</h2>
    {!initial && !owner && kind === "tournament" && <label className="space-y-1 text-sm"><span>Tournament</span><select value={tournamentId} onChange={(event) => setTournamentId(event.target.value)} required className={field}><option value="">Select tournament</option>{options.tournaments.map((tournament) => <option key={tournament._id} value={tournament._id}>{tournament.name}</option>)}</select></label>}
    {!initial && owner && <label className="space-y-1 text-sm"><span>Content type</span><select value={contentKind} onChange={(event) => { setContentKind(event.target.value); setOwnerMatchId(""); }} className={field}><option value="live">Live broadcast</option><option value="replay">Replay link</option></select></label>}
    {!initial && owner && <label className="space-y-1 text-sm md:col-span-2"><span>{contentKind === "replay" ? "Completed match" : "Upcoming or live match"}</span><select name="ownerMatch" value={ownerMatchId} onChange={(event) => setOwnerMatchId(event.target.value)} required className={field}><option value="">Select match</option>{ownerMatches.map((match) => <option key={`${match.kind}:${match._id}`} value={`${match.kind}:${match._id}`}>{match.homeTeamId?.teamName || "Home"} vs {match.awayTeamId?.teamName || "Away"} · {match.tournamentName} · {match.kickoffAt ? new Date(match.kickoffAt).toLocaleString() : "TBD"}</option>)}</select></label>}
    {!initial && !owner && <label className="space-y-1 text-sm"><span>Match</span><select name="matchId" key={tournamentId} required className={field}><option value="">Select match</option>{matches.map((match) => <option key={match._id} value={match._id}>{match.homeTeamId?.teamName || "Home"} vs {match.awayTeamId?.teamName || "Away"} · {match.kickoffAt ? new Date(match.kickoffAt).toLocaleString() : "TBD"}{match.published === false ? " · unpublished" : ""}</option>)}</select></label>}
    <label className="space-y-1 text-sm"><span>Source</span><select value={provider} onChange={(event) => setProvider(event.target.value)} className={field}><option value="youtube">YouTube Live</option><option value="facebook">Facebook Live</option></select></label>
    <label className="space-y-1 text-sm"><span>Broadcaster name</span><input name="broadcasterName" defaultValue={initial?.broadcasterName} required maxLength={160} className={field} /></label>
    <label className="space-y-1 text-sm"><span>Broadcast title</span><input name="title" defaultValue={initial?.title} required maxLength={160} className={field} /></label>
    <label className="space-y-1 text-sm md:col-span-2"><span>Description</span><textarea name="description" defaultValue={initial?.description || ""} maxLength={3000} rows={3} className={field} /></label>
    <label className="space-y-1 text-sm md:col-span-2"><span>{provider === "youtube" ? "YouTube" : "Facebook"} video URL</span><input name="url" type="url" defaultValue={initial?.originalUrl} required maxLength={2000} className={field} /></label>
    {provider === "facebook" && <label className="space-y-1 text-sm"><span>Facebook status (not independently verified)</span><select key={contentKind} name="availability" defaultValue={!initial && contentKind === "replay" ? "ended" : initial?.provider === "facebook" ? initial.availability : "upcoming"} className={field}>{(contentKind === "replay" || initial?.contentKind === "replay" ? ["ended", "unavailable"] : statuses).map((status) => <option key={status} value={status}>{status}</option>)}</select><span className="block text-muted-foreground">Use a public Facebook video, reel, or watch URL with a numeric video ID. Short and share links are not supported. Update this status as the broadcast changes.</span></label>}
    <p className="text-sm text-muted-foreground md:col-span-2">Viewing: Free. Use the existing Mux service for premium streams. Unpublished matches and non-public tournaments remain private.</p>
    <div className="flex gap-2 md:col-span-2"><button disabled={busy || (!initial && !(owner ? ownerMatches : matches).length)} className="w-fit rounded bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50">{initial ? "Save changes" : owner ? "Publish broadcast" : "Submit for approval"}</button>{initial && <button type="button" onClick={onCancel} className="rounded border px-4 py-2 text-sm">Cancel</button>}</div>
  </form>;
}

function Analytics({ data }) {
  if (!data) return null;
  const labels = [["total", "All broadcasts, including history"], ["live", "Live"], ["upcoming", "Upcoming"], ["pending", "Pending approval"], ["completed", "Completed"], ["youtube", "YouTube"], ["facebook", "Facebook"]];
  return <section className="space-y-3 rounded-lg border p-4">
    <h2 className="font-semibold">Platform broadcasting overview</h2>
    <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">{labels.map(([key, label]) => <p key={key}>{label}: <strong>{data.counts[key]}</strong></p>)}</div>
    <p className="text-sm">Website sessions, last 30 days: <strong>{data.websiteSessions}</strong> · Active in the last 10 minutes: <strong>{data.activeWebsiteSessions}</strong></p>
    <p className="text-sm text-muted-foreground">Mux viewer samples: {data.muxViewers == null ? "Unavailable" : `${data.muxViewers} across ${data.muxSampleCount} of ${data.muxLiveCount} live Mux streams (oldest sample ${new Date(data.muxSampledAt).toLocaleString()})`}. Use Audience stats below to refresh Mux samples. YouTube and Facebook viewer counts are not available. Facebook statuses are broadcaster-reported.</p>
    <h3 className="font-semibold">By tournament</h3>
    {data.tournaments.length ? <ul className="space-y-1 text-sm">{data.tournaments.map((item, index) => <li key={index}>{item.name}: {item.total} total · {item.live} live · {item.upcoming} upcoming · {item.pending} pending · {item.completed} completed</li>)}</ul> : <p className="text-sm text-muted-foreground">No broadcasts recorded.</p>}
    <h3 className="font-semibold">Recent broadcast activity</h3>
    {data.logs.length ? <ul className="space-y-1 text-sm">{data.logs.map((log) => <li key={log._id}>{new Date(log.createdAt).toLocaleString()} · {log.actorId?.name || "System"} · {log.action}{log.resourceId ? ` · ${log.resourceId}` : ""}</li>)}</ul> : <p className="text-sm text-muted-foreground">No broadcast activity recorded.</p>}
    <Link href="/owner/audit" className="text-sm text-primary underline">View full audit history</Link>
  </section>;
}

export default function YouTubeBroadcastDashboard({ selectedMatch = null, onChanged, onClearMatch, compact = false }) {
  const [options, setOptions] = useState({ tournaments: [], matches: [], standaloneMatches: [] });
  const [broadcasts, setBroadcasts] = useState([]);
  const [canReview, setCanReview] = useState(false);
  const [analytics, setAnalytics] = useState(null);
  const [analyticsError, setAnalyticsError] = useState("");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState("");
  const [editing, setEditing] = useState(null);
  const matchFilter = selectedMatch ? `&matchId=${encodeURIComponent(selectedMatch._id)}&matchKind=${encodeURIComponent(selectedMatch.kind)}` : "";

  async function refresh(selectedPage = page) {
    const [available, result] = await Promise.all([request("/api/youtube-broadcasts/options"), request(`/api/youtube-broadcasts?page=${selectedPage}${matchFilter}`)]);
    setOptions(available); setBroadcasts(result.broadcasts); setCanReview(result.canReview); setTotal(result.total);
    if (result.canReview && !compact) {
      try {
        setAnalytics(await request("/api/owner/broadcast-analytics"));
        setAnalyticsError("");
      } catch (statsError) {
        setAnalyticsError(statsError.message);
      }
    }
  }

  useEffect(() => {
    let active = true;
    Promise.all([request("/api/youtube-broadcasts/options"), request(`/api/youtube-broadcasts?page=${page}${matchFilter}`)])
      .then(async ([available, result]) => {
        if (active) { setOptions(available); setBroadcasts(result.broadcasts); setCanReview(result.canReview); setTotal(result.total); }
        if (result.canReview && !compact) {
          try {
            const stats = await request("/api/owner/broadcast-analytics");
            if (active) { setAnalytics(stats); setAnalyticsError(""); }
          } catch (statsError) {
            if (active) setAnalyticsError(statsError.message);
          }
        }
      }).catch((loadError) => { if (active) setError(loadError.message); });
    return () => { active = false; };
  }, [page, matchFilter, compact]);

  async function submit(data, element) {
    setBusy(true); setError(""); setMessage("");
    try {
      if (editing) {
        await request(`/api/youtube-broadcasts/${editing._id}`, { method: "PATCH", body: JSON.stringify({ ...data, action: "edit" }) });
        setEditing(null); setMessage("Broadcast updated.");
      } else {
        await request("/api/youtube-broadcasts", { method: "POST", body: JSON.stringify(data) });
        element.reset(); setMessage(canReview ? "Broadcast approved and published. Non-public matches remain private." : "Broadcast submitted for owner approval.");
      }
      if (page !== 1 && !editing) setPage(1); else await refresh();
      onChanged?.();
    } catch (submitError) { setError(submitError.message); } finally { setBusy(false); }
  }

  async function action(id, name, extra = {}) {
    if (name === "remove" && !window.confirm("Remove this broadcast from the platform?")) return;
    if (name === "end" && !window.confirm("Mark complete and unpublish? This does not stop the stream on YouTube or Facebook.")) return;
    setBusy(true); setError(""); setMessage("");
    try {
      await request(`/api/youtube-broadcasts/${id}`, { method: "PATCH", body: JSON.stringify({ action: name, ...extra }) });
      setMessage(`Broadcast ${name} completed.`); await refresh();
      onChanged?.();
    } catch (actionError) { setError(actionError.message); } finally { setBusy(false); }
  }

  async function uploadThumbnail(id, file) {
    if (!file) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const form = new FormData();
      form.set("file", file);
      form.set("targetType", "broadcast-thumbnail");
      form.set("targetId", id);
      const response = await fetch("/api/uploads/images", { method: "POST", body: form });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Thumbnail upload failed.");
      setMessage("Broadcast thumbnail updated.");
      await refresh();
      onChanged?.();
    } catch (uploadError) { setError(uploadError.message); } finally { setBusy(false); }
  }

  return <section className="space-y-5">
    {!compact && <header><h1 className="text-2xl font-bold">Live broadcasting</h1><p className="mt-1 text-sm text-muted-foreground">Share a YouTube or Facebook live link without sharing stream keys.</p></header>}
    {error && <p role="alert" className="rounded border border-destructive/40 p-3 text-sm text-destructive">{error}</p>}
    {message && <p role="status" className="text-sm text-green-700">{message}</p>}
    {canReview && analyticsError && <p role="alert" className="text-sm text-destructive">Analytics unavailable: {analyticsError}</p>}
    {canReview && !compact && <Analytics data={analytics} />}
    {selectedMatch && <p className="text-sm">Showing broadcasts for {selectedMatch.homeTeamId?.teamName || "Home"} vs {selectedMatch.awayTeamId?.teamName || "Away"}. <button type="button" onClick={onClearMatch} className="text-emerald-300 underline">Show all broadcasts</button></p>}
    <BroadcastForm key={editing?._id || `create-${selectedMatch?.kind || ""}-${selectedMatch?._id || ""}`} options={options} owner={canReview} initial={editing} selectedMatch={selectedMatch} busy={busy} onSubmit={submit} onCancel={() => setEditing(null)} />
    <section className="space-y-3"><h2 className="font-semibold">External broadcasts</h2>
      {broadcasts.map((broadcast) => <article key={broadcast._id} className="space-y-3 rounded-lg border p-4">
        <div><h3 className="font-semibold">{broadcast.title}</h3><p className="text-sm text-muted-foreground">{broadcast.tournamentId?.name || "Standalone match"} · {(broadcast.matchId || broadcast.standaloneMatchId)?.homeTeamId?.teamName || "Home"} vs {(broadcast.matchId || broadcast.standaloneMatchId)?.awayTeamId?.teamName || "Away"} · {broadcast.broadcasterName}</p>
          <p className="text-sm">{broadcast.provider === "facebook" ? "Facebook" : "YouTube"} · Approval: {broadcast.approvalStatus} · Status: {broadcast.endedAt ? "completed on Soka Mashinani" : broadcast.availability}{broadcast.provider === "facebook" ? " (unverified)" : ""} · {broadcast.removedAt ? `Removed ${new Date(broadcast.removedAt).toLocaleString()}` : broadcast.published ? "Published" : "Unpublished"} · Free</p></div>
        {!broadcast.removedAt && broadcast.provider === "facebook" && broadcast.canUpdateStatus && <form onSubmit={(event) => { event.preventDefault(); action(broadcast._id, "status", { availability: new FormData(event.currentTarget).get("availability") }); }} className="flex flex-wrap gap-2"><label className="text-sm">Facebook status <select name="availability" defaultValue={broadcast.availability} className="rounded border bg-background px-2 py-1">{(broadcast.contentKind === "replay" ? ["ended", "unavailable"] : statuses).map((status) => <option key={status} value={status}>{status}</option>)}</select></label><button disabled={busy} className="rounded border px-3 py-1 text-sm">Update status</button></form>}
        {canReview && !broadcast.removedAt && <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setPreview(preview === broadcast._id ? "" : broadcast._id)} className="rounded border px-3 py-2 text-sm">Preview</button>
          <button type="button" onClick={() => setEditing(broadcast)} className="rounded border px-3 py-2 text-sm">Edit / replace</button>
          <label className="cursor-pointer rounded border px-3 py-2 text-sm">Upload thumbnail<input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} className="sr-only" onChange={(event) => { uploadThumbnail(broadcast._id, event.target.files?.[0]); event.target.value = ""; }} /></label>
          {["approve", "reject", "publish", "unpublish", ...(broadcast.provider === "facebook" ? [] : ["refresh"]), "end", "remove"].map((item) => <button key={item} type="button" disabled={busy || (item === "publish" && broadcast.approvalStatus !== "approved")} onClick={() => action(broadcast._id, item)} className="rounded border px-3 py-2 text-sm capitalize disabled:opacity-50">{item === "refresh" ? "Refresh status" : item === "end" ? "Mark completed" : item}</button>)}
        </div>}
        {canReview && !broadcast.removedAt && preview === broadcast._id && (broadcast.provider === "facebook"
          ? <iframe className="aspect-video w-full rounded-lg bg-black" src={facebookEmbedUrl(broadcast.originalUrl) || undefined} title={`Preview: ${broadcast.title}`} allow="encrypted-media; picture-in-picture" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
          : <iframe className="aspect-video w-full rounded-lg bg-black" src={`https://www.youtube-nocookie.com/embed/${broadcast.youtubeVideoId}`} title={`Preview: ${broadcast.title}`} allow="encrypted-media; picture-in-picture" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />)}
      </article>)}
      {!broadcasts.length && <p className="text-sm text-muted-foreground">No broadcasts found.</p>}
      <div className="flex items-center gap-3 text-sm"><button disabled={page === 1} onClick={() => setPage(page - 1)} className="rounded border px-3 py-1 disabled:opacity-50">Previous</button><span>Page {page} · {total} broadcasts</span><button disabled={page * 50 >= total} onClick={() => setPage(page + 1)} className="rounded border px-3 py-1 disabled:opacity-50">Next</button></div>
    </section>
  </section>;
}
