const NAIROBI_DATE_FORMATTER = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Africa/Nairobi",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const NAIROBI_DATE_LABEL_FORMATTER = new Intl.DateTimeFormat("en-KE", {
  timeZone: "Africa/Nairobi",
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
});

function nairobiDateKey(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const parts = Object.fromEntries(
    NAIROBI_DATE_FORMATTER.formatToParts(date).map(({ type, value: part }) => [
      type,
      part,
    ])
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function groupMatchesByNairobiDay(matches, descending = false) {
  const groups = new Map();
  const sorted = [...matches].sort((a, b) => {
    const difference = new Date(a.kickoffAt) - new Date(b.kickoffAt);
    return descending ? -difference : difference;
  });
  for (const match of sorted) {
    const date = new Date(match.kickoffAt);
    const key = nairobiDateKey(date);
    if (!key) throw new RangeError("Invalid match date.");
    const group = groups.get(key) || {
      key,
      label: NAIROBI_DATE_LABEL_FORMATTER.format(date),
      matches: [],
    };
    group.matches.push(match);
    groups.set(key, group);
  }
  return [...groups.values()];
}

export function getNairobiDayRange(now = new Date()) {
  const date = nairobiDateKey(now);
  if (!date) throw new RangeError("Invalid date.");
  const start = new Date(`${date}T00:00:00+03:00`);
  return { start, end: new Date(start.getTime() + 24 * 60 * 60 * 1000) };
}

export function getPreviousMatchesRange(now = new Date()) {
  const end = now instanceof Date ? now : new Date(now);
  if (Number.isNaN(end.getTime())) throw new RangeError("Invalid date.");
  return { start: new Date(end.getTime() - 5 * 24 * 60 * 60 * 1000), end };
}

export function getTournamentDateStatus(tournament, now = new Date()) {
  const today = nairobiDateKey(now);
  const start = nairobiDateKey(tournament?.startDate);
  const end = nairobiDateKey(tournament?.endDate);
  if (!today || !start || !end) return null;
  if (today < start) return "upcoming";
  if (today > end) return "finished";
  return "ongoing";
}
