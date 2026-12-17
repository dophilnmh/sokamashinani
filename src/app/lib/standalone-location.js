import counties from "@/lib/kenyan_counties.json";
import { ApiError } from "@/app/lib/api";

export function validateLocation(county, subCounty) {
  const found = counties.find((item) => item.name === county);
  if (!found || !found.sub_counties.includes(subCounty)) {
    throw new ApiError(400, "Select a valid county and sub-county.");
  }
  return { county, subCounty };
}
