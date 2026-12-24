import { getNairobiDayRange } from "./tournament-schedule.mjs";

export const OWNER_MATCH_PAGE_SIZE = 20;

export function ownerMatchFilters(view, now = new Date()) {
  const { start, end } = getNairobiDayRange(now);
  if (view === "today") {
    return {
      tournament: { kickoffAt: { $gte: start, $lt: end } },
      standalone: { kickoffAt: { $gte: start, $lt: end } },
    };
  }
  if (view === "upcoming") {
    return {
      tournament: { status: { $in: ["draft", "scheduled", "postponed"] }, kickoffAt: { $gt: now } },
      standalone: { completedAt: null, kickoffAt: { $gt: now } },
    };
  }
  if (view === "previous") {
    return {
      tournament: { status: { $in: ["full_time", "completed"] } },
      standalone: {
        $or: [
          { completedAt: { $ne: null } },
          {
            completedAt: null,
            $expr: {
              $lte: [
                { $add: [
                  "$kickoffAt",
                  { $multiply: [
                    60000,
                    { $add: [
                      { $multiply: [{ $ifNull: ["$halfMinutes", 45] }, 2] },
                      { $ifNull: ["$breakMinutes", 15] },
                      { $ifNull: ["$firstHalfAdded", 0] },
                      { $ifNull: ["$secondHalfAdded", 0] },
                    ] },
                  ] },
                ] },
                now,
              ],
            },
          },
        ],
      },
    };
  }
  throw new Error("Choose upcoming, today, or previous matches.");
}

export function sortOwnerMatches(a, b) {
  const dateOrder = new Date(b.updatedAt) - new Date(a.updatedAt);
  if (dateOrder) return dateOrder;
  const aId = String(a._id);
  const bId = String(b._id);
  if (aId !== bId) return aId < bId ? 1 : -1;
  return a.kind.localeCompare(b.kind);
}

export function ownerMatchCursorFilter(cursor, kind) {
  if (!cursor) return {};
  const branches = [
    { updatedAt: { $lt: new Date(cursor.updatedAt) } },
    { updatedAt: new Date(cursor.updatedAt), _id: { $lt: cursor.id } },
  ];
  if (kind > cursor.kind) branches.push({ updatedAt: new Date(cursor.updatedAt), _id: cursor.id });
  return { $or: branches };
}
