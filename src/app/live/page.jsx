"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

export default function LiveBroadcastsPage() {
  const [broadcasts, setBroadcasts] = useState([]);
  const [error, setError] = useState("");
  useEffect(() => {
    fetch("/api/live-broadcasts?public=1")
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Could not load live streams.");
        setBroadcasts(result.broadcasts);
      })
      .catch((requestError) => setError(requestError.message));
  }, []);
  return (
    <main className="mx-auto max-w-5xl space-y-5 p-6">
      <h1 className="text-3xl font-bold">Live sports</h1>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="grid gap-4 md:grid-cols-2">
        {broadcasts.map((broadcast) => (
          <article key={broadcast.id} className="overflow-hidden rounded-lg border">
            {broadcast.thumbnailUrl && (
              <div
                role="img"
                aria-label=""
                className="aspect-video w-full bg-cover bg-center"
                style={{ backgroundImage: `url("${broadcast.thumbnailUrl}")` }}
              />
            )}
            <div className="space-y-2 p-4">
              <p className="text-xs font-semibold uppercase text-red-600">Live</p>
              <h2 className="text-xl font-semibold">{broadcast.title}</h2>
              <p className="text-sm text-muted-foreground">{broadcast.tournament?.name}</p>
              <Link href={`/live/${broadcast.id}`} className="inline-block rounded bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground">Watch live</Link>
            </div>
          </article>
        ))}
      </div>
      {!broadcasts.length && !error && <p className="text-muted-foreground">There are no live streams right now.</p>}
    </main>
  );
}
