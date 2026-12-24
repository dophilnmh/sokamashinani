"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Activity, BarChart3, CalendarDays, CheckCircle2, ChevronDown, CirclePlay, Clock3, Eye, MapPin, Radio, Settings, Tv, Users, Video } from "lucide-react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import LiveBroadcastDashboard from "@/components/live/LiveBroadcastDashboard";
import YouTubeBroadcastDashboard from "@/components/live/YouTubeBroadcastDashboard";
import { matchBroadcast, ownerLiveMatches } from "@/app/lib/owner-live-matches.mjs";

async function getJson(path) {
  const response = await fetch(path, { cache: "no-store" });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Live dashboard could not be loaded.");
  return data;
}

function Team({ team }) {
  return <span className="inline-flex items-center gap-2 font-semibold">
    {team?.logoUrl ? <Image unoptimized src={team.logoUrl} alt="" width={32} height={32} className="h-8 w-8 object-contain" /> : <span aria-hidden="true" className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-500 text-xs text-slate-300">{(team?.teamName || "?").slice(0, 1)}</span>}
    {team?.teamName || "TBD"}
  </span>;
}

function dateParts(value) {
  if (!value) return ["Date to be announced", ""];
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return ["Date to be announced", ""];
  return [
    date.toLocaleDateString("en-KE", { timeZone: "Africa/Nairobi", weekday: "short", day: "numeric", month: "short", year: "numeric" }),
    `${date.toLocaleTimeString("en-KE", { timeZone: "Africa/Nairobi", hour: "numeric", minute: "2-digit" })} EAT`,
  ];
}

function broadcastLabel(broadcast) {
  if (!broadcast) return "Not ready";
  if (broadcast.source === "mux") return broadcast.status === "live" ? "Live on Mux" : "Mux scheduled";
  if (broadcast.approvalStatus === "submitted") return "Pending approval";
  if (broadcast.approvalStatus === "rejected") return "Rejected";
  if (!broadcast.published) return "Unpublished";
  if (broadcast.availability === "unavailable") return "Unavailable";
  return `${broadcast.availability === "live" ? "Live" : broadcast.availability === "ended" ? "Replay" : "Upcoming"}${broadcast.source === "facebook" ? " (unverified)" : ""}`;
}

function Metric({ icon: Icon, label, value, note, color }) {
  return <div className="flex min-h-[86px] items-center gap-3 rounded-lg border border-[#263454] bg-[#192641] p-4">
    <Icon className={`h-8 w-8 shrink-0 ${color}`} aria-hidden="true" />
    <div><p className="font-sans text-2xl font-bold text-white">{value ?? "—"}</p><p className="text-xs text-slate-300">{label}</p>{note && <p className="text-[11px] text-slate-400">{note}</p>}</div>
  </div>;
}

function MatchTable({ matches, broadcasts, onSetup, onManage }) {
  const [expanded, setExpanded] = useState("");
  return <div className="overflow-x-auto">
    <table className="w-full min-w-[880px] text-left text-sm">
      <thead className="bg-[#1a2741] text-xs text-slate-300"><tr>{["Date & time", "Match", "Tournament", "Broadcast status", "Can go live?", "Actions"].map((heading) => <th key={heading} className="px-4 py-3 font-semibold">{heading}</th>)}</tr></thead>
      <tbody className="divide-y divide-[#273550]">
        {matches.map((match) => {
          const broadcast = matchBroadcast(match, broadcasts);
          const ready = Boolean(broadcast && match.publicMatch && (broadcast.source === "mux"
            ? ["scheduled", "preparing", "live"].includes(broadcast.status)
            : broadcast.approvalStatus === "approved" && broadcast.published && ["live", "upcoming"].includes(broadcast.availability)));
          const id = `${match.kind}:${match._id}`;
          const [date, time] = dateParts(match.kickoffAt);
          const href = match.kind === "standalone" ? `/matches/standalone/${match._id}` : `/matches/${match._id}`;
          return <tr key={id} className="align-top even:bg-[#12203a]">
            <td className="whitespace-nowrap px-4 py-4"><span>{date}</span><br /><strong>{time}</strong></td>
            <td className="px-4 py-4"><div className="flex min-w-[240px] flex-wrap items-center gap-2"><Team team={match.homeTeamId} /><span className="font-bold text-emerald-400">VS</span><Team team={match.awayTeamId} /></div><p className="mt-2 flex items-center gap-1 text-xs text-slate-400"><MapPin className="h-3 w-3" />{match.venue || "Venue to be announced"}</p></td>
            <td className="px-4 py-4 text-slate-200">{match.tournamentName}</td>
            <td className="px-4 py-4"><span className="inline-flex items-center gap-1 rounded-lg bg-[#283954] px-3 py-2 text-xs font-semibold"><Clock3 className="h-4 w-4 text-blue-300" />{broadcastLabel(broadcast)}</span></td>
            <td className="px-4 py-4"><span className={`inline-flex rounded-lg px-3 py-2 text-xs font-semibold ${ready ? "bg-emerald-800/80 text-emerald-100" : "bg-rose-900/60 text-rose-100"}`}>{ready ? "Yes · Stream linked" : !match.publicMatch ? "No · Match private" : broadcast ? "No · Check broadcast" : "No · Add stream link"}</span></td>
            <td className="min-w-[150px] px-4 py-3">
              <button type="button" onClick={() => match.category === "completed" || !broadcast ? onSetup(match) : onManage(match, broadcast)} className="flex w-full items-center justify-center gap-2 rounded bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-500">{broadcast ? <Video className="h-4 w-4" /> : <Settings className="h-4 w-4" />}{match.category === "completed" ? "Add replay" : broadcast ? "Manage broadcast" : "Setup broadcast"}</button>
              <button type="button" aria-expanded={expanded === id} onClick={() => setExpanded(expanded === id ? "" : id)} className="mt-1 flex w-full items-center justify-center gap-2 rounded border border-slate-500 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-700"><Eye className="h-3.5 w-3.5" />View details<ChevronDown className="h-3.5 w-3.5" /></button>
              {expanded === id && <div className="mt-2 space-y-1 text-xs text-slate-300"><p>Match: {match.category}</p><p>{match.publicMatch ? "Public match" : "Match or tournament not public"}</p>{broadcast && <p>Source: {broadcast.source}{broadcast.checkedAt ? ` · checked ${new Date(broadcast.checkedAt).toLocaleString()}` : ""}</p>}{match.publicMatch && <Link className="inline-block text-emerald-300 underline" href={href}>Open match centre</Link>}</div>}
            </td>
          </tr>;
        })}
      </tbody>
    </table>
    {!matches.length && <p className="p-8 text-center text-sm text-slate-400">No matches in this category.</p>}
  </div>;
}

export default function OwnerLiveDashboard() {
  const [options, setOptions] = useState(null);
  const [analytics, setAnalytics] = useState(null);
  const [error, setError] = useState("");
  const [analyticsError, setAnalyticsError] = useState("");
  const [tab, setTab] = useState("upcoming");
  const [selectedMatch, setSelectedMatch] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const reload = useCallback(() => setRefreshKey((value) => value + 1), []);

  useEffect(() => {
    let active = true;
    let timer;
    async function load() {
      if (!document.hidden) {
        const [matchResult, analyticsResult] = await Promise.allSettled([
          getJson("/api/youtube-broadcasts/options"),
          getJson("/api/owner/broadcast-analytics"),
        ]);
        if (active) {
          if (matchResult.status === "fulfilled") { setOptions(matchResult.value); setError(""); }
          else setError(matchResult.reason.message);
          if (analyticsResult.status === "fulfilled") { setAnalytics(analyticsResult.value); setAnalyticsError(""); }
          else setAnalyticsError(analyticsResult.reason.message);
        }
      }
      if (active) timer = setTimeout(load, 60_000);
    }
    load();
    return () => { active = false; clearTimeout(timer); };
  }, [refreshKey]);

  const matches = ownerLiveMatches(options || {});
  const broadcasts = options?.matchBroadcasts || [];
  const upcoming = matches.filter((match) => match.category === "upcoming");
  const live = matches.filter((match) => match.category === "live");
  const completed = matches.filter((match) => match.category === "completed");
  const recent = [...broadcasts].sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0)).slice(0, 4);
  function setup(match) { setSelectedMatch(match); setTab("broadcasts"); }
  function manage(match, broadcast) { setSelectedMatch(match || null); setTab(broadcast?.source === "mux" ? "mux" : "broadcasts"); }

  return <div className="-mx-4 -my-6 min-h-screen bg-[#09152b] px-4 py-6 font-sans text-white sm:-mx-6 sm:px-6 lg:-mx-8 lg:-my-8 lg:px-7 lg:py-7">
    <header className="mb-5 flex flex-wrap items-center justify-between gap-4">
      <div><h1 className="font-sans text-2xl font-bold">Live Broadcasting</h1><p className="mt-1 text-sm text-slate-400">Manage live matches, monitor streams and view analytics</p></div>
      <div className="flex items-center gap-2"><button type="button" onClick={reload} className="rounded-full border border-slate-600 px-4 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800">Refresh</button><Link href="/live" className="inline-flex items-center gap-2 rounded-full bg-emerald-700 px-4 py-2 text-xs font-semibold hover:bg-emerald-600"><CirclePlay className="h-4 w-4" />Soka Mashinani TV</Link></div>
    </header>
    {error && <p role="alert" className="mb-4 rounded border border-red-500/50 p-3 text-sm text-red-200">{error}</p>}
    {analyticsError && <p role="alert" className="mb-4 rounded border border-red-500/50 p-3 text-sm text-red-200">Analytics unavailable: {analyticsError}</p>}
    <div className="mb-4 grid grid-cols-2 gap-2 xl:grid-cols-5">
      <Metric icon={Radio} label="Live broadcasts" value={analytics?.counts.live} color="text-rose-500" />
      <Metric icon={CalendarDays} label="Upcoming broadcasts" value={analytics?.counts.upcoming} color="text-blue-400" />
      <Metric icon={Users} label="Website sessions" value={analytics?.websiteSessions?.toLocaleString()} note="Last 30 days" color="text-cyan-400" />
      <Metric icon={Video} label="YouTube viewers" value="—" note="Not available" color="text-red-500" />
      <Metric icon={Tv} label="Facebook viewers" value="—" note="Not available" color="text-blue-400" />
    </div>
    <Tabs value={tab} onValueChange={setTab} className="gap-0">
      <TabsList aria-label="Live broadcasting sections" className="h-auto w-full justify-start gap-1 overflow-x-auto rounded-t-lg rounded-b-none border border-[#263454] bg-[#14213a] p-1">
        {[["upcoming", "Upcoming Matches", CalendarDays], ["live", "Live Now", Radio], ["completed", "Completed", CheckCircle2], ["broadcasts", "Broadcasts", Video], ["analytics", "Analytics", BarChart3], ["mux", "Mux streams", Tv]].map(([value, label, Icon]) => <TabsTrigger key={value} value={value} className="h-10 flex-none rounded-md px-4 text-xs text-slate-300 data-[state=active]:bg-emerald-700 data-[state=active]:text-white"><Icon className="h-4 w-4" />{label}</TabsTrigger>)}
      </TabsList>
      {["upcoming", "live", "completed"].map((value) => <TabsContent key={value} value={value} className="m-0 rounded-b-lg border border-t-0 border-[#263454] bg-[#101d35]">
        {!options && !error ? <p role="status" className="p-8 text-center text-slate-400">Loading matches…</p> : options && <MatchTable matches={value === "upcoming" ? upcoming : value === "live" ? live : completed} broadcasts={broadcasts} onSetup={setup} onManage={manage} />}
      </TabsContent>)}
      <TabsContent value="broadcasts" className="m-0 rounded-b-lg border border-[#263454] bg-[#101d35] p-4"><YouTubeBroadcastDashboard key={selectedMatch ? `${selectedMatch.kind}:${selectedMatch._id}` : "all"} selectedMatch={selectedMatch} onClearMatch={() => setSelectedMatch(null)} onChanged={reload} compact /></TabsContent>
      <TabsContent value="mux" className="m-0 rounded-b-lg border border-[#263454] bg-[#101d35] p-4"><LiveBroadcastDashboard matchFirst /></TabsContent>
      <TabsContent value="analytics" className="m-0 rounded-b-lg border border-[#263454] bg-[#101d35] p-4">
        <h2 className="font-sans text-lg font-semibold">Broadcast analytics</h2>
        <p className="mt-2 text-sm text-slate-300">Website sessions (30 days): {analytics?.websiteSessions?.toLocaleString() ?? "—"} · Active in the last 10 minutes: {analytics?.activeWebsiteSessions?.toLocaleString() ?? "—"}</p>
        <p className="mt-2 text-sm text-slate-400">YouTube and Facebook viewer counts and watch time are unavailable. Facebook live status is broadcaster-reported.</p>
        <div className="mt-4 space-y-2 text-sm">{analytics?.tournaments?.map((item, index) => <p key={`${item.name}-${index}`}>{item.name}: {item.total} broadcasts · {item.live} live · {item.pending} pending</p>)}</div>
        <Link href="/owner/audit" className="mt-4 inline-block text-sm text-emerald-300 underline">View broadcast activity history</Link>
      </TabsContent>
    </Tabs>
    <div className="mt-4 grid gap-3 xl:grid-cols-[1.4fr_1fr]">
      <section className="overflow-hidden rounded-lg border border-emerald-700 bg-[#101d35]"><div className="flex items-center justify-between bg-emerald-900/80 px-4 py-3"><h2 className="flex items-center gap-2 font-sans text-sm font-bold"><Activity className="h-4 w-4" />Live Broadcast Analytics</h2><span className="text-xs text-emerald-100">Last 7 days</span></div>
        <div className="grid grid-cols-3 gap-3 p-4 text-xs text-slate-300"><p>Website sessions<br /><strong className="text-lg text-white">{analytics?.websiteSessions?.toLocaleString() ?? "—"}</strong><br />Last 30 days</p><p>YouTube viewers<br /><strong className="text-lg text-white">—</strong><br />Unavailable</p><p>Facebook viewers<br /><strong className="text-lg text-white">—</strong><br />Unavailable</p></div>
        {analytics?.dailySessions?.length ? <div className="h-36 pr-4" aria-label="New website sessions in the last seven days"><ResponsiveContainer width="100%" height="100%"><LineChart data={analytics.dailySessions}><CartesianGrid stroke="#283751" vertical={false} /><XAxis dataKey="_id" tick={{ fill: "#a9b8d5", fontSize: 10 }} tickFormatter={(value) => value.slice(5)} /><YAxis allowDecimals={false} tick={{ fill: "#a9b8d5", fontSize: 10 }} width={28} /><Tooltip contentStyle={{ background: "#14213a", borderColor: "#344565" }} /><Line type="monotone" dataKey="sessions" name="New website sessions" stroke="#1b9bff" strokeWidth={2} /></LineChart></ResponsiveContainer></div> : <p className="px-4 pb-5 text-xs text-slate-400">{analytics ? "No website sessions recorded in the last seven days." : "Analytics not available."}</p>}
      </section>
      <section className="overflow-hidden rounded-lg border border-indigo-800 bg-[#101d35]"><div className="flex items-center justify-between bg-indigo-950 px-4 py-3"><h2 className="flex items-center gap-2 font-sans text-sm font-bold"><Radio className="h-4 w-4" />Recent Broadcasts</h2><button onClick={() => manage()} className="text-xs text-slate-200 underline">View all →</button></div>
        <ul className="divide-y divide-slate-700">{recent.map((item) => {
          const match = matches.find((entry) => String(entry._id) === String(entry.kind === "standalone" ? item.standaloneMatchId : item.matchId));
          return <li key={`${item.source}-${item._id}`} className="flex items-center justify-between gap-3 p-3"><div className="min-w-0"><p className="truncate text-sm font-semibold">{item.title || "Broadcast"}</p><p className="text-xs text-slate-400">{match ? `${match.homeTeamId?.teamName || "Home"} vs ${match.awayTeamId?.teamName || "Away"}` : "Match unavailable"} · {item.source}</p></div><span className="rounded-full bg-blue-800 px-2 py-1 text-[10px] font-semibold">{broadcastLabel(item)}</span></li>;
        })}</ul>
        {!recent.length && <p className="p-5 text-sm text-slate-400">No recent broadcasts.</p>}
      </section>
    </div>
  </div>;
}
