import { NextResponse } from "next/server";

const retiredResponse = () =>
  NextResponse.json(
    { error: "This legacy alumni registration API is no longer available." },
    { status: 410 }
  );

export async function GET() {
  return retiredResponse();
}

export async function POST() {
  return retiredResponse();
}
