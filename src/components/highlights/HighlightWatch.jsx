"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import YouTubePlayer from "@/components/highlights/YouTubePlayer";

async function requestJson(url, options) {
  const response = await fetch(url, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options?.headers || {}),
    },
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "The request could not be completed.");
  return result;
}

export default function HighlightWatch({ highlightId }) {
  const [highlight, setHighlight] = useState(null);
  const [access, setAccess] = useState(null);
  const [phoneNumber, setPhoneNumber] = useState("");
  const [payment, setPayment] = useState(null);
  const [error, setError] = useState("");
  const [playerError, setPlayerError] = useState("");
  const [busy, setBusy] = useState(false);

  const loadAccess = useCallback(async () => {
    const result = await requestJson(`/api/highlights/${highlightId}/access`);
    setAccess(result);
  }, [highlightId]);

  useEffect(() => {
    let active = true;
    Promise.all([
      requestJson(`/api/highlights/${highlightId}`),
      requestJson(`/api/highlights/${highlightId}/access`),
    ])
      .then(([details, accessResult]) => {
        if (!active) return;
        setHighlight(details.highlight);
        setAccess(accessResult);
      })
      .catch((requestError) => {
        if (active) setError(requestError.message);
      });
    return () => { active = false; };
  }, [highlightId]);

  useEffect(() => {
    if (
      !payment ||
      payment.status !== "pending" ||
      (payment.expiresAt && new Date(payment.expiresAt).getTime() <= Date.now())
    ) return undefined;
    let active = true;
    const interval = window.setInterval(async () => {
      try {
        const result = await requestJson(`/api/payments/${payment.id}`);
        if (!active) return;
        setPayment(result.payment);
        if (result.payment.status === "successful") {
          await loadAccess();
        }
      } catch (requestError) {
        if (active) setError(requestError.message);
      }
    }, 4000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [payment, loadAccess]);

  const expirePreview = useCallback(() => {
    setAccess((current) => current?.access === "preview" ? { ...current, access: "locked" } : current);
  }, []);

  const reportPlayerError = useCallback((message) => setPlayerError(message), []);

  async function purchase(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setPayment(null);
    try {
      const result = await requestJson(`/api/highlights/${highlightId}/payments`, {
        method: "POST",
        body: JSON.stringify({
          phoneNumber,
          idempotencyKey: globalThis.crypto.randomUUID(),
        }),
      });
      setPayment(result.payment);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  async function startPreview() {
    setBusy(true);
    setError("");
    try {
      const result = await requestJson(`/api/highlights/${highlightId}/access`, {
        method: "POST",
      });
      setAccess(result);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  if (error && !highlight) {
    return <main className="mx-auto max-w-3xl px-4 py-10"><p role="alert" className="text-destructive">{error}</p><Link className="mt-4 inline-block text-primary underline" href="/highlights">Back to highlights</Link></main>;
  }
  if (!highlight || !access) return <main className="mx-auto max-w-3xl px-4 py-10 text-muted-foreground">Loading highlight…</main>;

  return (
    <main className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6">
      <Link href="/highlights" className="text-sm font-medium text-primary hover:underline">← All highlights</Link>
      <div>
        <p className="text-sm text-muted-foreground">{highlight.tournament?.name || "Tournament highlight"}</p>
        <h1 className="mt-1 text-2xl font-bold">{highlight.title}</h1>
        {highlight.teams?.length > 0 && (
          <p className="mt-1 text-sm text-muted-foreground">{highlight.teams.map((team) => team.name).join(" vs ")}</p>
        )}
        {highlight.description && <p className="mt-3 whitespace-pre-wrap text-sm text-muted-foreground">{highlight.description}</p>}
      </div>

      {access.videoId && (
        <YouTubePlayer
          videoId={access.videoId}
          access={access.access}
          expiresAt={access.expiresAt}
          onExpire={expirePreview}
          onUnavailable={reportPlayerError}
        />
      )}
      {playerError && (
        <p role="alert" className="rounded-lg border border-destructive/30 p-3 text-sm text-destructive">
          Playback is unavailable. The video may have been deleted, made private, or restricted from embedding.
        </p>
      )}
      {access.access === "preview" && access.expiresAt && (
        <p className="text-sm text-muted-foreground">
          Free preview ends at {new Date(access.expiresAt).toLocaleTimeString()}.
        </p>
      )}
      {access.access === "preview_available" && (
        <section className="space-y-3 rounded-xl border bg-card p-5">
          <h2 className="font-semibold">Try a {access.previewSeconds}-second free preview</h2>
          <button type="button" disabled={busy} onClick={startPreview} className="rounded-md border px-4 py-2 font-semibold disabled:opacity-50">
            {busy ? "Starting preview…" : "Start free preview"}
          </button>
        </section>
      )}
      {["locked", "preview_available"].includes(access.access) && (
        <section className="space-y-4 rounded-xl border bg-card p-5">
          <div>
            <h2 className="font-semibold">Unlock the full highlight</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Pay KES {highlight.priceKES} with M-Pesa. Access is granted only after the server verifies payment.
            </p>
          </div>
          <form onSubmit={purchase} className="flex flex-col gap-3 sm:flex-row">
            <label className="flex-1 space-y-1 text-sm">
              <span>M-Pesa phone number</span>
              <input
                type="tel"
                required
                value={phoneNumber}
                onChange={(event) => setPhoneNumber(event.target.value)}
                placeholder="0712 345 678"
                className="w-full rounded-md border bg-background px-3 py-2"
              />
            </label>
            <button disabled={busy} className="self-end rounded-md bg-primary px-4 py-2 font-semibold text-primary-foreground disabled:opacity-50">
              {busy ? "Starting payment…" : "Pay with M-Pesa"}
            </button>
          </form>
          {payment && (
            <p role="status" className="text-sm">
              Payment status: <strong>{payment.status}</strong>
              {payment.status === "pending" && (
                payment.expiresAt && new Date(payment.expiresAt).getTime() <= Date.now()
                  ? " — confirmation is still pending. Do not retry until the payment status is confirmed."
                  : " — approve the STK prompt on your phone. This page checks for server confirmation."
              )}
            </p>
          )}
        </section>
      )}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <p className="text-xs text-muted-foreground">
        Highlights are streamed from YouTube. Preview controls do not provide DRM or prevent copying the original YouTube link.
      </p>
    </main>
  );
}
