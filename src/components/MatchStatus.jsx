"use client";

import { useEffect, useState } from "react";
import { getMatchStatusDisplay } from "@/app/lib/match-status-display.mjs";

const colors = {
  upcoming: "text-emerald-300",
  approaching: "text-amber-300",
  urgent: "text-orange-400 match-status-urgent",
  live: "text-red-400",
  finished: "text-blue-400",
  inactive: "text-slate-400",
};

export function useMatchNow() {
  const [now, setNow] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

export default function MatchStatus({ match, now, receivedAt, standalone = false, className = "" }) {
  const { tone, label } = getMatchStatusDisplay(match, now, { receivedAt, standalone });
  return <span className={`${colors[tone]} ${className}`}>{label}</span>;
}
