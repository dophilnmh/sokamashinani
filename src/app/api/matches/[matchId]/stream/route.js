import mongoose from "mongoose";
import MatchEvent from "@/app/models/MatchEvent";
import connect from "@/app/utils/db";
import { isValidObjectId } from "@/app/lib/authz";
import {
  getPublicMatchState,
  serializePublicEvent,
} from "@/app/lib/public-match";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const encoder = new TextEncoder();
const STREAM_MILLISECONDS = 20_000;
const POLL_MILLISECONDS = 1_500;

function frame(event, match) {
  return `id: ${event._id}\nevent: match-update\ndata: ${JSON.stringify({ event, match })}\n\n`;
}

export async function GET(request, { params }) {
  const { matchId } = await params;
  if (!isValidObjectId(matchId)) {
    return new Response("Match not found.", { status: 404 });
  }
  try {
    await connect();
    const initialState = await getPublicMatchState(matchId, { includeEvents: false });
    const searchCursor = new URL(request.url).searchParams.get("after");
    const headerCursor = request.headers.get("last-event-id");
    const cursor = headerCursor || searchCursor;
    if (cursor && !mongoose.isValidObjectId(cursor)) {
      return new Response("Invalid event cursor.", { status: 400 });
    }

    const stream = new ReadableStream({
      async start(controller) {
        let lastId = cursor ? new mongoose.Types.ObjectId(cursor) : null;
        const endsAt = Date.now() + STREAM_MILLISECONDS;
        let closed = false;
        const close = () => {
          if (closed || request.signal.aborted) return;
          closed = true;
          controller.close();
        };
        request.signal.addEventListener("abort", close, { once: true });
        try {
          controller.enqueue(encoder.encode("retry: 1500\n\n"));
          while (!request.signal.aborted && Date.now() < endsAt) {
            const filter = { matchId: initialState.match._id };
            if (lastId) filter._id = { $gt: lastId };
            const events = await MatchEvent.find(filter)
              .populate("teamId", "teamName")
              .populate("creditedTeamId", "teamName")
              .populate("playerId", "fullName jerseyNumber")
              .populate("assistPlayerId", "fullName jerseyNumber")
              .populate("relatedPlayerId", "fullName jerseyNumber")
              .sort({ _id: 1 })
              .limit(100)
              .lean();
            if (events.length) {
              const state = await getPublicMatchState(matchId, { includeEvents: false });
              for (const event of events) {
                if (request.signal.aborted) break;
                controller.enqueue(encoder.encode(
                  frame(serializePublicEvent(event), state.match)
                ));
                lastId = event._id;
              }
            } else {
              controller.enqueue(encoder.encode(": heartbeat\n\n"));
            }
            await new Promise((resolve) => setTimeout(resolve, POLL_MILLISECONDS));
          }
          if (!request.signal.aborted) {
            controller.enqueue(encoder.encode("event: reconnect\ndata: {}\n\n"));
            close();
          }
        } catch (error) {
          console.error("Match event stream failed:", error);
          close();
        } finally {
          request.signal.removeEventListener("abort", close);
        }
      },
      cancel() {},
    });
    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
      },
    });
  } catch (error) {
    return new Response(error?.message === "Match not found." ? "Match not found." : "Match stream unavailable.", {
      status: error?.status || 503,
    });
  }
}
