import { calculateElapsedSeconds, formatElapsedClock } from "./match-clock.mjs";
import { standaloneClockWithSeconds } from "./standalone-matches.mjs";

const IN_PROGRESS = new Set(["live", "paused", "half_time", "extra_time", "penalty_shootout"]);
const INACTIVE = new Set(["postponed", "cancelled", "canceled", "abandoned"]);

function countdown(seconds) {
  if (seconds >= 86400) {
    return `${Math.floor(seconds / 86400)}d ${Math.floor(seconds % 86400 / 3600)}h`;
  }
  return `${String(Math.floor(seconds / 3600)).padStart(2, "0")}:${String(Math.floor(seconds % 3600 / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
}

export function getMatchStatusDisplay(match, now, { receivedAt = now, standalone = false } = {}) {
  const isStandalone = standalone || match.kind === "standalone";
  const canCalculate = Number.isFinite(now) && now > 0;
  const kickoff = match.kickoffAt ? new Date(match.kickoffAt).getTime() : NaN;
  if (match.status === "full_time" || match.status === "completed") return { tone: "finished", label: "FT" };
  if (INACTIVE.has(match.status)) {
    return { tone: "inactive", label: match.status === "canceled" ? "Cancelled" : match.status[0].toUpperCase() + match.status.slice(1) };
  }
  const standaloneClock = isStandalone && canCalculate && Number.isFinite(kickoff)
    ? standaloneClockWithSeconds(match, now) : null;
  const status = standaloneClock?.status || match.status;

  if (status === "full_time" || status === "completed") return { tone: "finished", label: "FT" };
  if (IN_PROGRESS.has(status)) {
    let time = standaloneClock?.timeLabel;
    if (!isStandalone && match.clock) {
      const clock = match.clock;
      const elapsed = Number.isFinite(clock.elapsedSeconds)
        ? clock.elapsedSeconds + (clock.running && Number.isFinite(receivedAt) ? Math.max(0, now - receivedAt) / 1000 : 0)
        : calculateElapsedSeconds(clock, now);
      time = formatElapsedClock(elapsed);
    }
    const label = { live: "LIVE", paused: "PAUSED", half_time: "HT", extra_time: "EXTRA TIME", penalty_shootout: "PEN" }[status];
    return { tone: "live", label: time && status !== "half_time" ? `${label} · ${time}` : label };
  }
  if (status === "scheduled") {
    if (!canCalculate || !Number.isFinite(kickoff)) return { tone: "upcoming", label: "Scheduled" };
    const remaining = kickoff - now;
    if (remaining <= 0) return { tone: "urgent", label: "Kick-off due" };
    return {
      tone: remaining <= 5 * 60_000 ? "urgent" : remaining <= 30 * 60_000 ? "approaching" : "upcoming",
      label: `Starts in ${countdown(Math.ceil(remaining / 1000))}`,
    };
  }
  return { tone: "inactive", label: status ? status.replaceAll("_", " ") : "Status unavailable" };
}
