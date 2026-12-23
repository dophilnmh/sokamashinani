"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { CirclePlay } from "lucide-react";

function formatDuration(seconds) {
  const minutes = Math.floor(seconds / 60);
  const remaining = seconds % 60;
  return `${minutes}:${String(remaining).padStart(2, "0")}`;
}

export default function ScoreboardHighlights() {
  const [highlights, setHighlights] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    const controller = new AbortController();

    async function loadHighlights() {
      try {
        const response = await fetch("/api/highlights", {
          cache: "no-store",
          signal: controller.signal,
        });
        const result = await response.json();
        if (!response.ok) {
          throw new Error(result.error || "Highlights could not be loaded.");
        }
        if (active) setHighlights(result.highlights || []);
      } catch (loadError) {
        if (active && loadError.name !== "AbortError") {
          setError(loadError.message);
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    loadHighlights();
    return () => {
      active = false;
      controller.abort();
    };
  }, []);

  return (
    <section aria-labelledby="scoreboard-highlights-title" className="mb-5">
      <div className="overflow-hidden rounded-xl border border-white/10 bg-[#102138] bg-cover bg-center p-4 sm:p-5" style={{ backgroundImage: "url('/assets/matchday-stadium.svg')" }}>
        <p className="inline-flex items-center gap-1 rounded-full bg-green-600 px-2 py-1 text-[10px] font-bold uppercase tracking-wide text-white">
          <CirclePlay aria-hidden="true" className="size-3" /> Watch the action
        </p>
        <h2 id="scoreboard-highlights-title" className="mt-2 font-sans text-xl font-black sm:text-2xl">
          Match highlights
        </h2>
        {loading ? (
          <p role="status" className="mt-1 text-xs text-white/75">Loading highlights…</p>
        ) : error ? (
          <p role="alert" className="mt-1 text-xs text-red-200">{error}</p>
        ) : (
          <p className="mt-1 text-xs text-white/75">
            {highlights.length ? "Catch up on the latest match action." : "No match highlights available yet."}
          </p>
        )}
        <Link href="/highlights" className="mt-3 inline-flex items-center gap-1 rounded-full bg-green-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-green-500">
          <CirclePlay aria-hidden="true" className="size-3" /> View highlights
        </Link>
      </div>

      {!loading && !error && highlights.length > 0 && (
        <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {highlights.slice(0, 3).map((highlight) => (
            <Link
              key={highlight.id}
              href={`/highlights/${highlight.id}`}
              className="group flex min-w-0 items-center gap-3 rounded-lg border border-white/10 p-2 transition hover:border-emerald-400/50 hover:bg-white/[0.03]"
            >
              <span className="relative block aspect-video w-28 shrink-0 overflow-hidden rounded-md bg-white/5">
                <Image
                  src={highlight.thumbnailUrl}
                  alt=""
                  fill
                  sizes="112px"
                  className="object-cover transition group-hover:scale-105"
                />
                <span className="absolute bottom-1 right-1 rounded bg-black/80 px-1.5 py-0.5 text-[10px] text-white">
                  {formatDuration(highlight.durationSeconds)}
                </span>
              </span>
              <span className="min-w-0">
                <span className="block line-clamp-2 text-sm font-semibold text-white">
                  {highlight.title}
                </span>
                <span className="mt-1 block truncate text-xs text-white/50">
                  {highlight.tournament?.name || "Local tournament"}
                </span>
              </span>
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}
