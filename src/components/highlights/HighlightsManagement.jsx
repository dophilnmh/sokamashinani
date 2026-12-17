"use client";

import Image from "next/image";
import { useCallback, useEffect, useState } from "react";

const emptyForm = {
  tournamentId: "",
  matchId: "",
  teamIds: [],
  youtubeUrl: "",
  description: "",
  proposedPriceKES: "",
};

async function requestJson(path, options) {
  const response = await fetch(path, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options?.headers || {}),
    },
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Request failed.");
  return result;
}

function formatDuration(seconds) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

export default function HighlightsManagement({ canReview = false, canPrice = false }) {
  const [highlights, setHighlights] = useState([]);
  const [tournaments, setTournaments] = useState([]);
  const [matches, setMatches] = useState([]);
  const [teams, setTeams] = useState([]);
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState("");
  const [pricing, setPricing] = useState({});
  const [reviewNotes, setReviewNotes] = useState({});
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async () => {
    const result = await requestJson("/api/highlights/manage");
    setHighlights(result.highlights);
    setTournaments(result.tournaments);
    setPricing((current) => {
      const next = { ...current };
      for (const item of result.highlights) {
        next[item.id] = next[item.id] || {
          priceKES: item.priceKES ?? item.proposedPriceKES ?? 100,
          previewSeconds: item.previewSeconds ?? 30,
        };
      }
      return next;
    });
  }, []);

  useEffect(() => {
    reload().catch((requestError) => setError(requestError.message));
  }, [reload]);

  useEffect(() => {
    if (!form.tournamentId) {
      setMatches([]);
      setTeams([]);
      return undefined;
    }
    let active = true;
    requestJson(`/api/highlights/manage?optionsFor=${encodeURIComponent(form.tournamentId)}`)
      .then((result) => {
        if (active) {
          setMatches(result.matches);
          setTeams(result.teams);
        }
      })
      .catch((requestError) => {
        if (active) setError(requestError.message);
      });
    return () => { active = false; };
  }, [form.tournamentId]);

  function edit(item) {
    setEditingId(item.id);
    setForm({
      tournamentId: String(item.tournamentId),
      matchId: String(item.matchId || ""),
      teamIds: (item.teamIds || []).map(String),
      youtubeUrl: item.youtubeUrl,
      description: item.description || "",
      proposedPriceKES: item.proposedPriceKES ?? "",
    });
    setError("");
    setMessage("");
  }

  function resetForm() {
    setEditingId("");
    setForm(emptyForm);
  }

  async function save(action) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const payload = {
        ...form,
        proposedPriceKES: form.proposedPriceKES === "" ? undefined : Number(form.proposedPriceKES),
        action,
      };
      const result = editingId
        ? await requestJson(`/api/highlights/${editingId}`, {
            method: "PATCH",
            body: JSON.stringify(payload),
          })
        : await requestJson("/api/highlights", {
            method: "POST",
            body: JSON.stringify(payload),
          });
      setMessage(action === "submit" ? "Highlight submitted for review." : "Draft saved.");
      resetForm();
      await reload();
      return result;
    } catch (requestError) {
      setError(requestError.message);
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function updateHighlight(item, action, extra = {}) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await requestJson(`/api/highlights/${item.id}`, {
        method: "PATCH",
        body: JSON.stringify({ action, ...extra }),
      });
      setMessage(`Highlight ${action === "approve" ? "published" : `${action}d`}.`);
      await reload();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  async function savePricing(item) {
    const values = pricing[item.id] || {};
    await updateHighlight(item, "price", {
      priceKES: Number(values.priceKES),
      previewSeconds: Number(values.previewSeconds),
    });
  }

  const canEditForm = !editingId || highlights.some((item) =>
    item.id === editingId && ["draft", "rejected", "unpublished"].includes(item.status)
  );

  return (
    <section className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold">Sports highlights</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Submit YouTube links for review. Video files are not uploaded or stored by Sokamashinani.
        </p>
      </header>
      {error && <p role="alert" className="rounded-lg border border-destructive/30 p-3 text-sm text-destructive">{error}</p>}
      {message && <p role="status" className="rounded-lg border border-primary/30 p-3 text-sm">{message}</p>}

      <form onSubmit={(event) => event.preventDefault()} className="space-y-4 rounded-xl border bg-card p-4">
        <h2 className="font-semibold">{editingId ? "Edit highlight details" : "Submit a YouTube highlight"}</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="space-y-1 text-sm">
            <span>Tournament</span>
            <select
              required
              value={form.tournamentId}
              onChange={(event) => setForm((current) => ({
                ...current,
                tournamentId: event.target.value,
                matchId: "",
                teamIds: [],
              }))}
              className="w-full rounded-md border bg-background px-3 py-2"
            >
              <option value="">Select tournament</option>
              {tournaments.map((tournament) => <option key={tournament.id} value={tournament.id}>{tournament.name}</option>)}
            </select>
          </label>
          <label className="space-y-1 text-sm">
            <span>Published match (optional)</span>
            <select
              value={form.matchId}
              onChange={(event) => setForm((current) => ({ ...current, matchId: event.target.value, teamIds: [] }))}
              disabled={!form.tournamentId}
              className="w-full rounded-md border bg-background px-3 py-2 disabled:opacity-50"
            >
              <option value="">No specific match</option>
              {matches.map((match) => (
                <option key={match.id} value={match.id}>
                  {match.homeTeam?.teamName || "Home"} vs {match.awayTeam?.teamName || "Away"}
                  {match.kickoffAt ? ` · ${new Date(match.kickoffAt).toLocaleDateString()}` : ""}
                </option>
              ))}
            </select>
          </label>
        </div>
        {!form.matchId && teams.length > 0 && (
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">Participating teams (optional)</legend>
            <div className="flex flex-wrap gap-3">
              {teams.map((team) => (
                <label key={team.id} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={form.teamIds.includes(team.id)}
                    onChange={(event) => setForm((current) => ({
                      ...current,
                      teamIds: event.target.checked
                        ? [...current.teamIds, team.id]
                        : current.teamIds.filter((id) => id !== team.id),
                    }))}
                  />
                  {team.name}
                </label>
              ))}
            </div>
          </fieldset>
        )}
        <label className="block space-y-1 text-sm">
          <span>YouTube video URL</span>
          <input
            required
            type="url"
            value={form.youtubeUrl}
            onChange={(event) => setForm((current) => ({ ...current, youtubeUrl: event.target.value }))}
            placeholder="https://www.youtube.com/watch?v=..."
            className="w-full rounded-md border bg-background px-3 py-2"
          />
        </label>
        <label className="block space-y-1 text-sm">
          <span>Description</span>
          <textarea
            rows={3}
            maxLength={3000}
            value={form.description}
            onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))}
            className="w-full rounded-md border bg-background px-3 py-2"
          />
        </label>
        <label className="block max-w-xs space-y-1 text-sm">
          <span>Proposed price (KES, optional)</span>
          <input
            type="number"
            min="0"
            max="100000"
            step="1"
            value={form.proposedPriceKES}
            onChange={(event) => setForm((current) => ({ ...current, proposedPriceKES: event.target.value }))}
            className="w-full rounded-md border bg-background px-3 py-2"
          />
        </label>
        {!canEditForm && <p className="text-sm text-warning">This item cannot be edited in its current state.</p>}
        <div className="flex flex-wrap gap-3">
          <button type="button" disabled={busy || !canEditForm} onClick={() => save("draft")} className="rounded-md border px-4 py-2 text-sm font-medium disabled:opacity-50">
            {busy ? "Saving…" : "Save draft"}
          </button>
          <button type="button" disabled={busy || !canEditForm} onClick={() => save("submit")} className="rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50">
            Submit for review
          </button>
          {editingId && <button type="button" disabled={busy} onClick={resetForm} className="rounded-md px-4 py-2 text-sm">Cancel edit</button>}
        </div>
      </form>

      <div className="space-y-3">
        <h2 className="font-semibold">Submitted highlights</h2>
        {!highlights.length && <p className="rounded-lg border border-dashed p-5 text-sm text-muted-foreground">No highlight submissions yet.</p>}
        {highlights.map((item) => (
          <article key={item.id} className="space-y-4 rounded-xl border bg-card p-4">
            <div className="flex flex-col gap-3 sm:flex-row">
              <div className="relative aspect-video w-full overflow-hidden rounded-md bg-muted sm:w-48">
                <Image src={item.thumbnailUrl} alt="" fill sizes="(max-width: 640px) 100vw, 192px" className="object-cover" />
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="font-semibold">{item.title}</h3>
                <p className="mt-1 text-xs text-muted-foreground">
                  {item.tournament?.name} · {formatDuration(item.durationSeconds)} · {item.status.replaceAll("_", " ")}
                </p>
                {item.availabilityStatus === "unavailable" && (
                  <p className="mt-1 text-sm text-destructive">{item.availabilityMessage}</p>
                )}
                {item.reviewNotes && <p className="mt-1 text-sm text-muted-foreground">Review note: {item.reviewNotes}</p>}
                <a href={item.youtubeUrl} target="_blank" rel="noreferrer" className="mt-2 inline-block text-xs text-primary underline">
                  Source link
                </a>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {["draft", "rejected", "unpublished"].includes(item.status) && (
                <button type="button" onClick={() => edit(item)} className="rounded-md border px-3 py-1.5 text-sm">Edit</button>
              )}
              {item.status === "published" && (
                <a href={`/highlights/${item.id}`} className="rounded-md border px-3 py-1.5 text-sm">View public page</a>
              )}
              {canReview && item.status === "pending_review" && (
                <>
                  <button type="button" disabled={busy} onClick={() => updateHighlight(item, "approve")} className="rounded-md bg-primary px-3 py-1.5 text-sm text-primary-foreground disabled:opacity-50">Approve & publish</button>
                  <input
                    aria-label={`Rejection reason for ${item.title}`}
                    value={reviewNotes[item.id] || ""}
                    onChange={(event) => setReviewNotes((current) => ({ ...current, [item.id]: event.target.value }))}
                    placeholder="Reason required to reject"
                    className="min-w-48 rounded-md border bg-background px-2 py-1.5 text-sm"
                  />
                  <button type="button" disabled={busy || !(reviewNotes[item.id] || "").trim()} onClick={() => updateHighlight(item, "reject", { reviewNotes: reviewNotes[item.id] })} className="rounded-md border px-3 py-1.5 text-sm disabled:opacity-50">Reject</button>
                </>
              )}
              {canReview && item.status === "published" && (
                <>
                  <button type="button" disabled={busy} onClick={() => updateHighlight(item, "unpublish")} className="rounded-md border px-3 py-1.5 text-sm disabled:opacity-50">Unpublish</button>
                  <button type="button" disabled={busy} onClick={() => updateHighlight(item, "archive")} className="rounded-md border px-3 py-1.5 text-sm disabled:opacity-50">Archive</button>
                </>
              )}
            </div>
            {canPrice && item.status === "published" && (
              <div className="flex flex-wrap items-end gap-3 border-t pt-3">
                <label className="space-y-1 text-xs">
                  <span>Price (KES)</span>
                  <input type="number" min="0" max="100000" step="1" value={pricing[item.id]?.priceKES ?? 0} onChange={(event) => setPricing((current) => ({ ...current, [item.id]: { ...current[item.id], priceKES: event.target.value } }))} className="w-32 rounded-md border bg-background px-2 py-1.5 text-sm" />
                </label>
                <label className="space-y-1 text-xs">
                  <span>Free preview (seconds)</span>
                  <input type="number" min="0" max="3600" step="1" value={pricing[item.id]?.previewSeconds ?? 0} onChange={(event) => setPricing((current) => ({ ...current, [item.id]: { ...current[item.id], previewSeconds: event.target.value } }))} className="w-36 rounded-md border bg-background px-2 py-1.5 text-sm" />
                </label>
                <button type="button" disabled={busy} onClick={() => savePricing(item)} className="rounded-md border px-3 py-1.5 text-sm disabled:opacity-50">Save price</button>
              </div>
            )}
          </article>
        ))}
      </div>
    </section>
  );
}
