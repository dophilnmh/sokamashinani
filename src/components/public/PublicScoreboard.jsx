"use client";

import Link from "next/link";
import Image from "next/image";
import { useEffect, useState } from "react";
import { ChevronDown } from "lucide-react";
import { formatElapsedClock } from "@/app/lib/match-clock.mjs";
import { standaloneClockWithSeconds } from "@/app/lib/standalone-matches.mjs";
import ScoreboardHighlights from "@/components/highlights/ScoreboardHighlights";
import InlineMatchDetails from "@/components/public/InlineMatchDetails";

const VIEWS = [
  { id: "today", label: "Today" },
  { id: "live", label: "Live matches" },
  { id: "fixtures", label: "Fixtures" },
  { id: "previous", label: "Previous matches" },
];

const LIVE_STATUSES = new Set([
  "live",
  "paused",
  "half_time",
  "extra_time",
  "penalty_shootout",
]);

const MATCH_DATE_KEY_FORMATTER = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Africa/Nairobi",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const MATCH_DATE_LABEL_FORMATTER = new Intl.DateTimeFormat("en-KE", {
  timeZone: "Africa/Nairobi",
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
});

function initials(name = "") {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
}

function statusLabel(status) {
  if (status === "completed" || status === "full_time") return "FT";
  if (status === "half_time") return "HT";
  if (status === "penalty_shootout") return "PEN";
  if (status === "postponed") return "Postponed";
  if (LIVE_STATUSES.has(status)) return "LIVE";
  return "Scheduled";
}

function MatchRow({ match, view, now, receivedAt, expanded, onToggle, panelId }) {
  const clock = match.kind === "standalone" ? standaloneClockWithSeconds(match, now) : null;
  const status = clock?.status || match.status;
  const live = LIVE_STATUSES.has(status);
  const result = view === "previous" || ["full_time", "completed"].includes(status);
  const homeScore = Number(match.homeScore) || 0;
  const awayScore = Number(match.awayScore) || 0;
  const secondsUntilKickoff = Math.max(0, Math.floor((new Date(match.kickoffAt).getTime() - now) / 1000));
  const countdown = secondsUntilKickoff >= 86400
    ? `${Math.floor(secondsUntilKickoff / 86400)}d ${Math.floor(secondsUntilKickoff % 86400 / 3600)}h`
    : `${String(Math.floor(secondsUntilKickoff / 3600)).padStart(2, "0")}:${String(Math.floor(secondsUntilKickoff % 3600 / 60)).padStart(2, "0")}:${String(secondsUntilKickoff % 60).padStart(2, "0")}`;
  const tournamentMinute = match.clock
    ? formatElapsedClock(match.clock.elapsedSeconds + (match.clock.running ? Math.max(0, now - receivedAt) / 1000 : 0))
    : "";

  return (
    <>
    <button
      type="button"
      aria-label={`Match details: ${match.homeTeamId?.teamName || "Home team"} vs ${match.awayTeamId?.teamName || "Away team"}`}
      aria-expanded={expanded}
      aria-controls={panelId}
      onClick={onToggle}
      className="group grid w-full grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_auto] items-center gap-3 border-t border-white/10 px-4 py-4 text-left transition hover:bg-white/[0.04] focus-visible:outline-2 focus-visible:outline-emerald-400 sm:px-5"
    >
      <div className="flex min-w-0 items-center gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/10 text-xs font-bold text-white/75">
          {match.kind === "standalone" && match.homeTeamId?.logoUrl ? <Image src={match.homeTeamId.logoUrl} alt="" width={36} height={36} className="h-9 w-9 object-contain" /> : initials(match.homeTeamId?.teamName)}
        </span>
        <span className="truncate text-sm font-semibold text-white">
          {match.homeTeamId?.teamName || "Home team"}
        </span>
      </div>
      <div className="min-w-[82px] text-center">
        {result || live ? (
          <span className="font-mono text-lg font-bold tabular-nums text-white">
            {homeScore} – {awayScore}
          </span>
        ) : (
          <span className="text-sm font-semibold text-white/70">
            {match.kickoffAt
              ? new Date(match.kickoffAt).toLocaleTimeString([], {
                  hour: "2-digit",
                  minute: "2-digit",
                })
              : "TBD"}
          </span>
        )}
        <span
          className={`mt-1 block text-[10px] font-bold uppercase tracking-[0.16em] ${
            live ? "text-emerald-400" : "text-white/45"
          }`}
        >
          {status === "half_time" ? "HT" : live
            ? `${status === "paused" ? "PAUSED" : "LIVE"} · ${clock?.timeLabel || tournamentMinute || ""}`
            : status === "scheduled" && match.kickoffAt && secondsUntilKickoff > 0
              ? `Starts in ${countdown}`
              : statusLabel(status)}
        </span>
      </div>
      <div className="flex min-w-0 items-center justify-end gap-3 text-right">
        <span className="truncate text-sm font-semibold text-white">
          {match.awayTeamId?.teamName || "Away team"}
        </span>
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/10 text-xs font-bold text-white/75">
          {match.kind === "standalone" && match.awayTeamId?.logoUrl ? <Image src={match.awayTeamId.logoUrl} alt="" width={36} height={36} className="h-9 w-9 object-contain" /> : initials(match.awayTeamId?.teamName)}
        </span>
      </div>
      <ChevronDown aria-hidden="true" className={`size-4 text-white/55 transition-transform ${expanded ? "rotate-180" : ""}`} />
    </button>
    <div id={panelId} hidden={!expanded}>
      {expanded && <InlineMatchDetails match={match} now={now} />}
    </div>
    </>
  );
}

function groupByTournament(matches) {
  const groups = new Map();
  for (const match of matches) {
    const key = match.tournamentId?._id || match.tournamentId || "tournament";
    const group = groups.get(key) || {
      key,
      name: match.tournamentId?.name || "Local tournament",
      county: match.tournamentId?.county || "",
      matches: [],
    };
    group.matches.push(match);
    groups.set(key, group);
  }
  return [...groups.values()];
}

function groupByDate(matches) {
  const groups = new Map();
  for (const match of matches) {
    const date = new Date(match.kickoffAt);
    const dateKey = MATCH_DATE_KEY_FORMATTER
      .formatToParts(date)
      .filter(({ type }) => ["year", "month", "day"].includes(type))
      .map(({ value }) => value)
      .join("-");
    const group = groups.get(dateKey) || {
      key: dateKey,
      label: MATCH_DATE_LABEL_FORMATTER.format(date),
      matches: [],
    };
    group.matches.push(match);
    groups.set(dateKey, group);
  }
  return [...groups.values()];
}

export default function PublicScoreboard({ initialView = "today" }) {
  const [matches, setMatches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [now, setNow] = useState(0);
  const [receivedAt, setReceivedAt] = useState(0);
  const [expandedMatch, setExpandedMatch] = useState("");

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    let active = true;
    let timer;
    const controller = new AbortController();

    async function loadMatches() {
      try {
        const response = await fetch(`/api/public/matches?view=${initialView}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Matches could not be loaded.");
        if (!active) return;
        const received = Date.now();
        setNow(received);
        setReceivedAt(received);
        setMatches(result.matches || []);
        setError("");
      } catch (loadError) {
        if (active && loadError.name !== "AbortError") {
          setError(loadError.message);
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    setLoading(true);
    setError("");
    loadMatches();
    if (["today", "live", "fixtures"].includes(initialView)) timer = setInterval(loadMatches, 20_000);

    return () => {
      active = false;
      controller.abort();
      if (timer) clearInterval(timer);
    };
  }, [initialView]);

  const selectedView = VIEWS.find(({ id }) => id === initialView) || VIEWS[0];
  const matchGroups = initialView === "previous"
    ? groupByDate(matches).map((group) => ({
        ...group,
        tournaments: groupByTournament(group.matches),
      }))
    : [{ key: "matches", label: "", tournaments: groupByTournament(matches) }];
  const hasMatches = matchGroups.some((group) => group.tournaments.length);

  return (
    <main className="bg-background text-white">
      <div className="mx-auto grid max-w-[1440px] gap-6 px-4 py-6 sm:px-8 lg:grid-cols-[210px_minmax(0,1fr)_250px]">
        <aside className="hidden lg:block">
          <div className="sticky top-6 space-y-6">
            <section>
              <p className="px-3 text-[11px] font-bold uppercase tracking-[0.18em] text-white/40">
                Football
              </p>
              <nav aria-label="Scoreboard sections" className="mt-3 space-y-1">
                {VIEWS.map((view) => (
                  <Link
                    key={view.id}
                    href={`/?view=${view.id}`}
                    aria-current={initialView === view.id ? "page" : undefined}
                    className={`block rounded-lg px-3 py-3 text-sm font-semibold transition ${
                      initialView === view.id
                        ? "bg-emerald-400/10 text-emerald-300"
                        : "text-white/65 hover:bg-white/[0.06] hover:text-white"
                    }`}
                  >
                    {view.label}
                  </Link>
                ))}
                <Link
                  href="/highlights"
                  className="block rounded-lg px-3 py-3 text-sm font-semibold text-white/65 transition hover:bg-white/[0.06] hover:text-white"
                >
                  Match highlights
                </Link>
              </nav>
            </section>
            <section className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
              <p className="text-sm font-bold">Your local game, live.</p>
              <p className="mt-2 text-xs leading-5 text-white/55">
                Follow community tournaments, match events and final results in one place.
              </p>
            </section>
          </div>
        </aside>

        <section className="min-w-0">
          <div className="mb-5">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-emerald-400">
              Kenyan grassroots football
            </p>
            <h1 className="mt-2 text-3xl font-black tracking-tight sm:text-4xl">
              {selectedView.label}
            </h1>
            <p className="mt-2 text-sm text-white/55">
              Follow local tournaments, matchday scores and results.
            </p>
          </div>

          <nav aria-label="Match views" className="mb-5 flex gap-2 overflow-x-auto border-b border-white/10">
            {VIEWS.map((view) => (
              <Link
                key={view.id}
                href={`/?view=${view.id}`}
                aria-current={initialView === view.id ? "page" : undefined}
                className={`shrink-0 border-b-2 px-4 py-3 text-sm font-bold transition ${
                  initialView === view.id
                    ? "border-emerald-400 text-emerald-300"
                    : "border-transparent text-white/55 hover:text-white"
                }`}
              >
                {view.label}
              </Link>
            ))}
            <Link
              href="/highlights"
              className="shrink-0 border-b-2 border-transparent px-4 py-3 text-sm font-bold text-white/55 transition hover:text-white"
            >
              Highlights
            </Link>
          </nav>

          <ScoreboardHighlights />

          {error && (
            <p role="alert" className="mb-4 rounded-lg border border-red-400/30 bg-red-400/10 p-4 text-sm text-red-200">
              {error}
            </p>
          )}
          {loading && !matches.length ? (
            <p role="status" className="rounded-xl border border-white/10 p-8 text-center text-sm text-white/55">
              Loading matches…
            </p>
          ) : hasMatches ? (
            <div className="space-y-6">
              {matchGroups.map((dateGroup) => (
                <section key={dateGroup.key}>
                  {dateGroup.label && (
                    <h2 className="mb-3 text-sm font-bold uppercase tracking-[0.12em] text-emerald-300">
                      {dateGroup.label}
                    </h2>
                  )}
                  <div className="space-y-4">
                    {dateGroup.tournaments.map((group) => (
                      <section key={group.key} className="overflow-hidden rounded-xl border border-white/10 bg-card">
                        <div className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5">
                          <div className="min-w-0">
                            <h2 className="truncate text-sm font-bold">{group.name}</h2>
                            <p className="mt-1 text-xs text-white/45">
                              {group.county ? `${group.county} · ` : ""}{group.matches[0]?.stage?.replaceAll("_", " ")}
                              {group.matches[0]?.groupCode ? ` · Group ${group.matches[0].groupCode}` : ""}
                            </p>
                          </div>
                          <span className="shrink-0 rounded-full bg-white/[0.06] px-2.5 py-1 text-[11px] font-semibold text-white/55">
                            {group.matches.length} {group.matches.length === 1 ? "match" : "matches"}
                          </span>
                        </div>
                        {group.matches.map((match) => {
                          const key = `${match.kind || "tournament"}-${match._id}`;
                          return <MatchRow key={key} match={match} view={initialView} now={now} receivedAt={receivedAt} expanded={expandedMatch === key} onToggle={() => setExpandedMatch((current) => current === key ? "" : key)} panelId={`match-details-${key}`} />;
                        })}
                      </section>
                    ))}
                  </div>
                </section>
              ))}
            </div>
          ) : (
            <div className="rounded-xl border border-white/10 bg-card px-6 py-12 text-center">
              <p className="text-lg font-bold">
                {initialView === "today"
                  ? "No matches scheduled for today"
                  : initialView === "live"
                  ? "No live matches right now"
                  : initialView === "previous"
                    ? "No previous results yet"
                    : "No upcoming fixtures yet"}
              </p>
              <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-white/55">
                Local matches and published tournament fixtures will appear here.
                Check back on matchday for updates.
              </p>
              <Link href="/register" className="mt-5 inline-flex rounded-lg bg-emerald-400 px-4 py-2.5 text-sm font-bold text-[#101614] hover:bg-emerald-300">
                Get started
              </Link>
            </div>
          )}
        </section>

        <aside className="space-y-4">
          <section className="rounded-xl border border-white/10 bg-card p-5">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-emerald-400">
              For organisers
            </p>
            <h2 className="mt-3 text-lg font-bold">Bring your tournament to Sokamashinani</h2>
            <p className="mt-2 text-sm leading-6 text-white/55">
              Publish fixtures, manage teams and keep supporters up to date with live scores.
            </p>
            <Link href="/register" className="mt-4 inline-flex text-sm font-bold text-emerald-300 hover:text-emerald-200">
              Create an organiser account <span aria-hidden="true" className="ml-1">→</span>
            </Link>
          </section>
          <section className="rounded-xl border border-white/10 p-5">
            <h2 className="text-sm font-bold">Need an account?</h2>
            <p className="mt-2 text-xs leading-5 text-white/55">
              Team managers, match officials and sports media can register and request access.
            </p>
            <Link href="/login" className="mt-3 inline-flex text-sm font-semibold text-white/75 underline decoration-white/25 underline-offset-4 hover:text-white">
              Sign in to your dashboard
            </Link>
          </section>
        </aside>
      </div>

      <footer className="border-t border-white/10 px-4 py-6 text-center text-xs text-white/40">
        Sokamashinani · Local football, closer to the action.
      </footer>
    </main>
  );
}
