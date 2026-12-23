"use client";

import Link from "next/link";
import Image from "next/image";
import { useEffect, useState } from "react";
import { CalendarDays, ChevronDown, CirclePlay, Home, Megaphone, Shield, Trophy } from "lucide-react";
import { formatElapsedClock } from "@/app/lib/match-clock.mjs";
import { standaloneClockWithSeconds } from "@/app/lib/standalone-matches.mjs";
import { groupMatchesByNairobiDay } from "@/app/lib/tournament-schedule.mjs";
import { loadScoreboardMatches } from "@/app/lib/public-scoreboard.mjs";
import ScoreboardHighlights from "@/components/highlights/ScoreboardHighlights";
import InlineMatchDetails from "@/components/public/InlineMatchDetails";

const VIEWS = [
  { id: "today", label: "Today", icon: Home },
  { id: "live", label: "Live matches", icon: CirclePlay },
  { id: "fixtures", label: "Fixtures", icon: Trophy },
  { id: "previous", label: "Previous matches", icon: CalendarDays },
];

const LIVE_STATUSES = new Set([
  "live",
  "paused",
  "half_time",
  "extra_time",
  "penalty_shootout",
]);

function initials(name = "") {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
}

const AVATAR_COLORS = ["#2563a6", "#168044", "#b52f45", "#663eb1", "#b66b19"];

function TeamAvatar({ team }) {
  const [failedLogo, setFailedLogo] = useState("");
  const name = team?.teamName || "Team";
  const seed = String(team?._id || name);
  const color = AVATAR_COLORS[[...seed].reduce((hash, char) => (hash * 31 + char.charCodeAt(0)) >>> 0, 0) % AVATAR_COLORS.length];

  if (team?.logoUrl && failedLogo !== team.logoUrl) {
    return <Image src={team.logoUrl} alt="" width={36} height={36} className="size-8 shrink-0 object-contain sm:size-9" onError={() => setFailedLogo(team.logoUrl)} />;
  }

  return (
    <span aria-hidden="true" className="relative flex size-8 shrink-0 items-center justify-center sm:size-9">
      <Shield className="absolute size-full fill-current" style={{ color }} strokeWidth={1.5} />
      <Shield className="absolute size-full text-white/80" strokeWidth={1.5} />
      <span className="relative text-[9px] font-black text-white">{initials(name)}</span>
    </span>
  );
}

function TeamName({ name }) {
  return (
    <span className={`min-w-0 leading-tight font-semibold text-white ${name.length > 20 ? "text-[10px] sm:text-xs" : "text-xs sm:text-sm"}`} style={{ overflowWrap: "anywhere" }}>
      {name}
    </span>
  );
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
      className="group grid w-full items-center gap-1.5 border-t border-white/10 px-2 py-3 text-left transition hover:bg-white/[0.04] focus-visible:outline-2 focus-visible:outline-emerald-400 sm:gap-3 sm:px-5"
      style={{ gridTemplateColumns: "minmax(0, 1fr) auto minmax(0, 1fr) auto" }}
    >
      <div className="flex min-w-0 items-center gap-1.5 sm:gap-3">
        <TeamAvatar team={match.homeTeamId} />
        <TeamName name={match.homeTeamId?.teamName || "Home team"} />
      </div>
      <div className="w-16 text-center sm:w-20">
        {result || live ? (
          <span className="block rounded bg-[#172337] px-1 py-0.5 font-mono text-sm font-bold tabular-nums text-white sm:text-lg">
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
          className={`mt-1 block break-words text-[9px] font-bold uppercase sm:text-[10px] ${
            live || result ? "text-green-400" : "text-white/55"
          }`}
        >
          {status === "half_time" ? "HT" : live
            ? `${status === "paused" ? "PAUSED" : "LIVE"} · ${clock?.timeLabel || tournamentMinute || ""}`
            : status === "scheduled" && match.kickoffAt && secondsUntilKickoff > 0
              ? `Starts in ${countdown}`
              : statusLabel(status)}
        </span>
      </div>
      <div className="flex min-w-0 items-center justify-end gap-1.5 text-right sm:gap-3">
        <TeamName name={match.awayTeamId?.teamName || "Away team"} />
        <TeamAvatar team={match.awayTeamId} />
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

export default function PublicScoreboard({ initialView = "today" }) {
  const [matches, setMatches] = useState([]);
  const [showingUpcoming, setShowingUpcoming] = useState(false);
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
        const result = await loadScoreboardMatches(initialView, { signal: controller.signal });
        if (!active) return;
        const received = Date.now();
        setNow(received);
        setReceivedAt(received);
        setMatches(result.matches);
        setShowingUpcoming(result.showingUpcoming);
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
  const isUpcomingFallback = initialView === "today" && showingUpcoming;
  const matchGroups = isUpcomingFallback || ["previous", "fixtures"].includes(initialView)
    ? groupMatchesByNairobiDay(matches, initialView === "previous").map((group) => ({
        ...group,
        tournaments: groupByTournament(group.matches),
      }))
    : [{ key: "matches", label: "", tournaments: groupByTournament(matches) }];
  const hasMatches = matchGroups.some((group) => group.tournaments.length);

  return (
    <main className="bg-[#070e1b] font-sans text-white">
      <div className="mx-auto grid max-w-[1440px] gap-6 px-3 py-4 sm:px-8 sm:py-6 lg:grid-cols-[210px_minmax(0,1fr)_250px]">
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
          <div className="mb-5 hidden lg:block">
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

          <nav aria-label="Match views" className="mb-4 grid grid-cols-4 gap-1 rounded-xl bg-[#101c2e] p-1 sm:gap-2">
            {VIEWS.map((view) => (
              <Link
                key={view.id}
                href={`/?view=${view.id}`}
                aria-current={initialView === view.id ? "page" : undefined}
                className={`flex min-w-0 items-center justify-center gap-1 rounded-lg px-1 py-2.5 text-center text-[10px] font-bold transition sm:gap-2 sm:px-3 sm:text-sm ${
                  initialView === view.id
                    ? "bg-green-600 text-white"
                    : "text-white/70 hover:bg-white/5 hover:text-white"
                }`}
              >
                <view.icon aria-hidden="true" className="size-3 shrink-0 sm:size-4" />
                <span>{view.id === "previous" ? "Previous" : view.label}</span>
              </Link>
            ))}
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
              {isUpcomingFallback && (
                <div>
                  <p className="text-sm text-white/55">No matches scheduled for today.</p>
                  <h2 className="mt-1 text-lg font-bold">Upcoming fixtures</h2>
                </div>
              )}
              {matchGroups.map((dateGroup) => (
                <section key={dateGroup.key}>
                  {dateGroup.label && (
                    <h2 className="mb-3 text-sm font-bold uppercase tracking-[0.12em] text-emerald-300">
                      {dateGroup.label}
                    </h2>
                  )}
                  <div className="space-y-4">
                    {dateGroup.tournaments.map((group) => (
                      <section key={group.key} className="overflow-hidden rounded-xl border border-white/10 bg-[#101c2e]">
                        <div className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5">
                          <div className="min-w-0">
                            <h2 className="flex items-center gap-2 break-words font-sans text-sm font-bold"><Trophy aria-hidden="true" className="size-5 shrink-0 text-green-400" />{group.name}</h2>
                            {(group.county || group.matches[0]?.stage || group.matches[0]?.groupCode) && <p className="mt-1 text-xs text-white/45">
                              {group.county ? `${group.county} · ` : ""}{group.matches[0]?.stage?.replaceAll("_", " ")}
                              {group.matches[0]?.groupCode ? ` · Group ${group.matches[0].groupCode}` : ""}
                            </p>}
                          </div>
                          <span className="shrink-0 rounded-full bg-white/[0.06] px-2.5 py-1 text-[11px] font-semibold text-white/55">
                            {group.matches.length} {group.matches.length === 1 ? "match" : "matches"}
                          </span>
                        </div>
                        {group.matches.map((match) => {
                          const key = `${match.kind || "tournament"}-${match._id}`;
                          return <MatchRow key={key} match={match} view={isUpcomingFallback ? "fixtures" : initialView} now={now} receivedAt={receivedAt} expanded={expandedMatch === key} onToggle={() => setExpandedMatch((current) => current === key ? "" : key)} panelId={`match-details-${key}`} />;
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
          <section className="rounded-xl border border-green-500/20 bg-gradient-to-r from-[#064326] to-[#092d20] p-5">
            <Megaphone aria-hidden="true" className="mb-2 size-7 text-green-400" />
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-emerald-400">
              For organisers
            </p>
            <h2 className="mt-3 font-sans text-lg font-bold">Bring your tournament to Sokamashinani</h2>
            <p className="mt-2 text-sm leading-6 text-white/55">
              Publish fixtures, manage teams and keep supporters up to date with live scores.
            </p>
            <Link href="/register" className="mt-4 inline-flex rounded-full bg-green-600 px-4 py-2 text-sm font-bold text-white hover:bg-green-500">
              Get started <span aria-hidden="true" className="ml-1">→</span>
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
