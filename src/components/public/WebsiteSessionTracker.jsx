"use client";

import { useEffect } from "react";

export default function WebsiteSessionTracker() {
  useEffect(() => {
    let active = true;
    let inFlight = false;
    const controller = new AbortController();
    async function record() {
      if (!active || inFlight || document.visibilityState !== "visible") return;
      inFlight = true;
      try {
        const response = await fetch("/api/public/viewing-sessions", { method: "POST", cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error(`Session tracking failed (${response.status}).`);
      } catch (error) {
        if (error.name !== "AbortError") console.error(error);
      } finally {
        inFlight = false;
      }
    }
    record();
    const timer = setInterval(record, 5 * 60_000);
    document.addEventListener("visibilitychange", record);
    return () => { active = false; controller.abort(); clearInterval(timer); document.removeEventListener("visibilitychange", record); };
  }, []);
  return null;
}
