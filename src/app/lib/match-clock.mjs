export function calculateElapsedSeconds(clock, now = Date.now()) {
  if (!clock) return 0;
  const accumulated = Math.max(0, Number(clock.accumulatedSeconds) || 0);
  if (!clock.running || !clock.startedAt) return Math.floor(accumulated);
  const startedAt = new Date(clock.startedAt).getTime();
  if (!Number.isFinite(startedAt)) return Math.floor(accumulated);
  return Math.floor(accumulated + Math.max(0, now - startedAt) / 1000);
}

export function formatMatchTime(elapsedSeconds, period, injuryTimeMinutes = 0) {
  const totalSeconds = Math.max(0, Math.floor(elapsedSeconds));
  const minute = Math.floor(totalSeconds / 60);
  return {
    minute,
    seconds: totalSeconds % 60,
    label: `${minute}'`,
    injuryTimeMinutes: Math.max(0, Number(injuryTimeMinutes) || 0),
    period,
  };
}

export function formatElapsedClock(elapsedSeconds) {
  const total = Math.max(0, Math.floor(elapsedSeconds));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

export function transitionClock(clock, action, now = new Date()) {
  const currentSeconds = calculateElapsedSeconds(clock, now.getTime());
  const next = {
    accumulatedSeconds: currentSeconds,
    startedAt: null,
    running: false,
  };
  if (action === "start" || action === "resume" || action === "second_half" || action === "extra_time") {
    next.startedAt = now;
    next.running = true;
  }
  return next;
}
