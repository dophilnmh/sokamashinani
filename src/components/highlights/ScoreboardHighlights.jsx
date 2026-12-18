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
    <section aria-labelledby="scoreboard-highlights-title" className="mb-5 rounded-xl border border-white/10 bg-card p-4 sm:p-5">
      <div className="mb-4 flex items-center justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-emerald-400">
            Watch the action
          </p>
          <h2 id="scoreboard-highlights-title" className="mt-1 text-lg font-bold">
            Match highlights
          </h2>
        </div>
        <Link href="/highlights" className="shrink-0 text-sm font-semibold text-emerald-300 hover:text-emerald-200">
          All highlights <span aria-hidden="true">→</span>
        </Link>
      </div>

      {loading ? (
        <p role="status" className="text-sm text-white/55">Loading highlights…</p>
      ) : error ? (
        <p role="alert" className="rounded-lg border border-red-400/30 bg-red-400/10 p-3 text-sm text-red-200">
          {error}
        </p>
      ) : highlights.length ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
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
      ) : (
        <div className="flex items-center gap-4 rounded-lg border border-dashed border-white/15 bg-white/[0.02] px-4 py-5">
          <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-emerald-400/10 text-emerald-300">
            <CirclePlay aria-hidden="true" className="size-6" />
          </span>
          <div>
            <p className="text-sm font-semibold text-white">No match highlights available yet</p>
            <p className="mt-1 text-xs leading-5 text-white/55">
              They will appear here when a match is live or a highlight video has been published.
            </p>
          </div>
        </div>
      )}
    </section>
  );
}
