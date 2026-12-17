import { NextResponse } from "next/server";
import { ApiError } from "./api-error.js";

export { ApiError };

export async function readJson(request) {
  try {
    return await request.json();
  } catch {
    throw new ApiError(400, "Request body must be valid JSON.");
  }
}

export function apiErrorResponse(error) {
  if (error instanceof ApiError) {
    return NextResponse.json(
      { error: error.message, ...(error.details ? { details: error.details } : {}) },
      { status: error.status }
    );
  }

  if (error?.name === "ValidationError") {
    return NextResponse.json({ error: "Invalid request data." }, { status: 400 });
  }

  if (error?.code === 11000) {
    return NextResponse.json(
      { error: "A record with those details already exists." },
      { status: 409 }
    );
  }

  console.error("API request failed:", error);
  return NextResponse.json(
    { error: "The request could not be completed." },
    { status: 500 }
  );
}
