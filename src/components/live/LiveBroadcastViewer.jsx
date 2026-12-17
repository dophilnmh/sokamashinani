"use client";

import Script from "next/script";
import Link from "next/link";
import { createElement, useCallback, useEffect, useRef, useState } from "react";

async function request(path, options) {
  const response = await fetch(path, {
    ...options,
    headers: { "Content-Type": "application/json", ...(options?.headers || {}) },
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Request failed.");
  return result;
}

export default function LiveBroadcastViewer({ broadcastId }) {
  const [access, setAccess] = useState(null);
  const [error, setError] = useState("");
  const [paymentId, setPaymentId] = useState("");
  const [paymentStatus, setPaymentStatus] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [busy, setBusy] = useState(false);
  const [playerReady, setPlayerReady] = useState(false);
  const playerRef = useRef(null);

  const refreshAccess = useCallback(async () => {
    try {
      const result = await request(`/api/live-broadcasts/${broadcastId}/access`);
      setAccess(result);
      setError("");
    } catch (requestError) {
      setError(requestError.message);
    }
  }, [broadcastId]);

  useEffect(() => {
    refreshAccess();
    const interval = setInterval(refreshAccess, 25000);
    return () => clearInterval(interval);
  }, [refreshAccess]);

  useEffect(() => {
    if (!paymentId) return undefined;
    let active = true;
    const check = async () => {
      try {
        const result = await request(`/api/payments/${paymentId}`);
        if (!active) return;
        setPaymentStatus(result.payment.status);
        if (result.payment.status === "successful") {
          setPaymentId("");
          await refreshAccess();
        }
      } catch (requestError) {
        if (active) setError(requestError.message);
      }
    };
    check();
    const interval = setInterval(check, 5000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [paymentId, refreshAccess]);

  useEffect(() => {
    const player = playerRef.current;
    if (!playerReady || !player || !access?.playbackId || !access?.playbackToken) return;
    player.playbackId = access.playbackId;
    player.tokens = { playback: access.playbackToken };
    player.streamType = "live";
    player.metadataVideoTitle = access.title;
    player.autoplay = true;
    player.controls = true;
  }, [access?.playbackId, access?.playbackToken, access?.title, playerReady]);

  async function unlock(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setPaymentStatus("initiating");
    try {
      const result = await request(`/api/live-broadcasts/${broadcastId}/payments`, {
        method: "POST",
        body: JSON.stringify({
          phoneNumber,
          idempotencyKey: crypto.randomUUID(),
        }),
      });
      setPaymentId(result.payment.id);
      setPaymentStatus(result.payment.status);
    } catch (requestError) {
      setError(requestError.message);
      setPaymentStatus("");
    } finally {
      setBusy(false);
    }
  }

  let content = <p className="text-sm text-muted-foreground">Loading secure playback…</p>;
  if (access?.access === "full" || access?.access === "preview") {
    content = createElement("mux-player", {
      ref: playerRef,
      key: access.playbackToken,
      style: { width: "100%", aspectRatio: "16 / 9" },
    });
  } else if (access?.access === "locked") {
    content = (
      <div className="space-y-4 rounded-lg border p-6">
        <h2 className="text-xl font-semibold">Unlock this live stream</h2>
        <p>Free preview ended. Pay KES {access.priceKES} once to watch for the rest of this broadcast.</p>
        <form onSubmit={unlock} className="flex flex-wrap gap-2">
          <label className="sr-only" htmlFor="mpesa-phone">M-Pesa phone number</label>
          <input id="mpesa-phone" type="tel" required value={phoneNumber} onChange={(event) => setPhoneNumber(event.target.value)} placeholder="07XX XXX XXX" className="rounded border bg-background px-3 py-2" />
          <button disabled={busy || Boolean(paymentId)} className="rounded bg-primary px-4 py-2 font-semibold text-primary-foreground disabled:opacity-50">
            {busy ? "Sending request…" : "Pay with M-Pesa"}
          </button>
        </form>
        {paymentStatus && <p role="status" className="text-sm">Payment status: {paymentStatus}. Playback unlocks after verified M-Pesa confirmation.</p>}
        {paymentStatus && ["failed", "cancelled", "expired"].includes(paymentStatus) && (
          <button onClick={() => { setPaymentId(""); setPaymentStatus(""); }} className="rounded border px-3 py-2 text-sm">Retry payment</button>
        )}
      </div>
    );
  } else if (access?.access === "unavailable") {
    content = <p role="status" className="rounded-lg border p-6">This stream is {access.status}. Check back at the scheduled time or return to the live listings.</p>;
  } else if (access?.access === "sign_in_required") {
    content = (
      <div className="space-y-3 rounded-lg border p-6">
        <h2 className="text-xl font-semibold">Sign in to watch</h2>
        <p>{access.description}</p>
        <Link href={`/login?callbackUrl=${encodeURIComponent(`/live/${broadcastId}`)}`} className="inline-block rounded bg-primary px-4 py-2 font-semibold text-primary-foreground">Sign in or create an account</Link>
      </div>
    );
  }

  return (
    <section className="mx-auto max-w-5xl space-y-4 p-4">
      <Script
        src="https://cdn.jsdelivr.net/npm/@mux/mux-player"
        strategy="afterInteractive"
        onReady={() => setPlayerReady(true)}
      />
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {access?.title && <div><h1 className="text-2xl font-bold">{access.title}</h1><p className="text-sm text-muted-foreground">{access.description}</p></div>}
      <div className="overflow-hidden rounded-lg bg-black">{content}</div>
      {access?.access === "preview" && access.expiresAt && (
        <p role="status" className="text-sm text-muted-foreground">
          Free preview ends at {new Date(access.expiresAt).toLocaleTimeString()}.
        </p>
      )}
      {access?.access === "full" && <p className="text-sm text-success">Full stream access is active for this broadcast.</p>}
    </section>
  );
}
