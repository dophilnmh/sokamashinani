import { ApiError } from "@/app/lib/api";

const integerFields = ["priceKES", "maximumTeams", "maximumPlayers", "durationDays"];
const numericMinimums = {
  priceKES: 1,
  maximumTeams: 2,
  maximumPlayers: 2,
  durationDays: 1,
};

export function parseHostingPackageInput(input, partial = false) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new ApiError(400, "Package details must be an object.");
  }

  const updates = {};
  const textFields = {
    name: 100,
    description: 2000,
  };
  for (const [field, maximum] of Object.entries(textFields)) {
    if (input[field] === undefined && partial) continue;
    if (
      typeof input[field] !== "string" ||
      !input[field].trim() ||
      input[field].trim().length > maximum
    ) {
      throw new ApiError(400, `Provide a valid package ${field}.`);
    }
    updates[field] = input[field].trim();
  }

  for (const field of integerFields) {
    if (input[field] === undefined && partial) continue;
    if (
      !Number.isInteger(input[field]) ||
      input[field] < numericMinimums[field]
    ) {
      throw new ApiError(400, `${field} must be a whole number of at least ${numericMinimums[field]}.`);
    }
    updates[field] = input[field];
  }

  if (input.features !== undefined || !partial) {
    if (
      !Array.isArray(input.features) ||
      input.features.length > 30 ||
      input.features.some(
        (feature) =>
          typeof feature !== "string" ||
          !feature.trim() ||
          feature.trim().length > 120
      )
    ) {
      throw new ApiError(400, "Provide up to 30 non-empty package features.");
    }
    updates.features = [...new Set(input.features.map((feature) => feature.trim()))];
  }

  if (input.status !== undefined) {
    if (!["active", "inactive", "archived"].includes(input.status)) {
      throw new ApiError(400, "Package status must be active, inactive, or archived.");
    }
    updates.status = input.status;
  }

  return updates;
}

export function createPackageSnapshot(hostingPackage) {
  return {
    packageId: hostingPackage._id,
    version: hostingPackage.version,
    name: hostingPackage.name,
    description: hostingPackage.description,
    priceKES: hostingPackage.priceKES,
    maximumTeams: hostingPackage.maximumTeams,
    maximumPlayers: hostingPackage.maximumPlayers,
    durationDays: hostingPackage.durationDays,
    features: [...hostingPackage.features],
  };
}
