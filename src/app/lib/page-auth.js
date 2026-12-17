import { redirect } from "next/navigation";
import { ApiError } from "@/app/lib/api";
import { requireCurrentUser, requireRole } from "@/app/lib/authz";

async function guard(promise) {
  try {
    return await promise;
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) redirect("/login");
    if (error instanceof ApiError && error.status === 403) redirect("/unauthorized");
    throw error;
  }
}

export function requirePageUser() {
  return guard(requireCurrentUser());
}

export function requirePageRole(...roles) {
  return guard(requireRole(...roles));
}
