import { ApiError } from "./api-error.js";

export function validateWard(wardsByCounty, countyCode, constituency, ward) {
  const found = wardsByCounty[String(countyCode)]?.find((item) => item.name === constituency);
  if (!found || !found.wards.includes(ward)) {
    throw new ApiError(400, "Select a valid constituency and ward.");
  }
  return { constituency, ward };
}
