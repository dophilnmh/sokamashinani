const TIE_BREAKERS = [
  "goal_difference",
  "goals_for",
  "head_to_head",
  "wins",
  "fair_play",
];

const boundedInteger = (value, minimum, maximum) =>
  Number.isInteger(value) && value >= minimum && value <= maximum;

export function validateMatchRules(input = {}) {
  const errors = {};
  const defaults = {
    matchDurationMinutes: 90,
    halfTimeMinutes: 15,
    extraTimeMinutes: 30,
    penaltiesEnabled: true,
    squadSize: 18,
    substitutions: 5,
    pointsForWin: 3,
    pointsForDraw: 1,
    pointsForLoss: 0,
    tieBreakers: ["goal_difference", "goals_for", "head_to_head", "wins"],
    groupCount: 4,
    qualifyingTeamsPerGroup: 2,
    walkoverGoals: 3,
    suspensionRules: "",
    walkoverRules: "",
    postponementRules: "",
    schedulingBufferMinutes: 15,
  };
  const values = { ...defaults, ...input };
  const ranges = {
    matchDurationMinutes: [20, 180],
    halfTimeMinutes: [0, 60],
    extraTimeMinutes: [0, 60],
    squadSize: [2, 40],
    substitutions: [0, 15],
    pointsForWin: [0, 10],
    pointsForDraw: [0, 10],
    pointsForLoss: [0, 10],
    groupCount: [2, 16],
    qualifyingTeamsPerGroup: [1, 8],
    walkoverGoals: [0, 20],
    schedulingBufferMinutes: [0, 180],
  };
  for (const [field, [minimum, maximum]] of Object.entries(ranges)) {
    if (!boundedInteger(values[field], minimum, maximum)) {
      errors[field] = `Must be a whole number from ${minimum} to ${maximum}.`;
    }
  }
  if (typeof values.penaltiesEnabled !== "boolean") {
    errors.penaltiesEnabled = "Penalty settings must be enabled or disabled.";
  }
  if (
    !Array.isArray(values.tieBreakers) ||
    values.tieBreakers.length === 0 ||
    values.tieBreakers.length > TIE_BREAKERS.length ||
    values.tieBreakers.some((item) => !TIE_BREAKERS.includes(item)) ||
    new Set(values.tieBreakers).size !== values.tieBreakers.length
  ) {
    errors.tieBreakers = "Choose one or more valid tie-breakers.";
  }
  for (const field of ["suspensionRules", "walkoverRules", "postponementRules"]) {
    if (typeof values[field] !== "string" || values[field].trim().length > 2000) {
      errors[field] = "Rule text must be 2,000 characters or fewer.";
    } else {
      values[field] = values[field].trim();
    }
  }
  if (values.squadSize < 11) errors.squadSize = "Squad size must allow at least 11 players.";
  return { values, errors };
}

export { TIE_BREAKERS };
