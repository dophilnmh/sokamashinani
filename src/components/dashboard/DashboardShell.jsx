"use client";

import Link from "next/link";
import { signOut } from "next-auth/react";
import { usePathname } from "next/navigation";
import { useState } from "react";
import {
  Building2,
  ClipboardList,
  CreditCard,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Radio,
  ScrollText,
  Settings,
  ShieldCheck,
  Trophy,
  TrendingUp,
  UserRound,
  Users,
  X,
} from "lucide-react";
import { DASHBOARD_PATHS, USER_ROLES } from "@/app/lib/roles";
import Brand from "@/components/Brand";
import { FootballIcon } from "@/components/dashboard/MatchIcons";

const roleNavigation = {
  [USER_ROLES.SYSTEM_OWNER]: [
    ["/owner", "Overview", LayoutDashboard],
    ["/owner/users", "Users", Users],
    ["/owner/permissions", "Permissions", ShieldCheck],
    ["/owner/packages", "Hosting packages", Package],
    ["/owner/payments", "Payments", CreditCard],
    ["/owner/revenue", "Revenue overview", TrendingUp],
    ["/owner/tournaments", "Tournament approvals", Trophy],
    ["/owner/competition", "Competition operations", Building2],
    ["/owner/matches", "Livescore Update", FootballIcon],
    ["/owner/standalone-matches", "Standalone teams & matches", Users],
    ["/owner/live", "Live broadcasts", Radio],
    ["/owner/media-applications", "Broadcaster applications", Radio],
    ["/owner/live-stream-pricing", "Live stream pricing", Radio],
    ["/owner/highlights", "Sports highlights", Radio],
    ["/owner/settings", "Platform settings", Settings],
    ["/owner/audit", "Audit activity", ScrollText],
  ],
  [USER_ROLES.TOURNAMENT_ORGANIZER]: [
    ["/organizer", "Organizations & tournaments", Building2],
    ["/organizer/live", "Live broadcasting", Radio],
    ["/organizer/highlights", "Sports highlights", Radio],
    ["/organizer/broadcasters", "Tournament broadcasters", Radio],
  ],
  [USER_ROLES.TEAM_MANAGER]: [["/team-manager", "My organizations", Building2]],
  [USER_ROLES.MATCH_OFFICIAL]: [["/match-official", "Assigned tournaments", ClipboardList]],
  [USER_ROLES.SPORTS_MEDIA]: [
    ["/sports-media", "Live broadcasts", Radio],
    ["/sports-media/highlights", "Sports highlights", Radio],
  ],
  [USER_ROLES.PUBLIC_VISITOR]: [["/visitor", "My account", UserRound]],
};

const roleNames = {
  [USER_ROLES.SYSTEM_OWNER]: "System Owner",
  [USER_ROLES.TOURNAMENT_ORGANIZER]: "Tournament Organizer",
  [USER_ROLES.TEAM_MANAGER]: "Team Manager",
  [USER_ROLES.MATCH_OFFICIAL]: "Match Official",
  [USER_ROLES.SPORTS_MEDIA]: "Sports Media/Broadcaster",
  [USER_ROLES.PUBLIC_VISITOR]: "Public Visitor",
};

export default function DashboardShell({ role, name, children }) {
  const links = roleNavigation[role] || [];
  const pathname = usePathname();
  const liveWorkspace = role === USER_ROLES.SYSTEM_OWNER && pathname === "/owner/live";
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const dashboardPath = DASHBOARD_PATHS[role] || "/";

  function renderLinks() {
    return links.map(([href, label, Icon]) => {
      const active =
        pathname === href ||
        (href !== dashboardPath && pathname.startsWith(`${href}/`));
      return (
        <Link
          key={href}
          href={href}
          aria-current={active ? "page" : undefined}
          onClick={() => setMobileMenuOpen(false)}
          className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition ${
            active
              ? liveWorkspace
                ? "bg-emerald-700 text-white"
                : role === USER_ROLES.SYSTEM_OWNER
                ? "bg-emerald-600/25 text-emerald-300 ring-1 ring-emerald-500/30"
                : "bg-primary/10 text-primary"
              : liveWorkspace ? "text-slate-400 hover:bg-slate-800 hover:text-white" : "text-muted-foreground hover:bg-secondary hover:text-foreground"
          }`}
        >
          <Icon className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
          <span>{label}</span>
        </Link>
      );
    });
  }

  function handleSignOut() {
    setMobileMenuOpen(false);
    signOut({ callbackUrl: "/" });
  }

  return (
    <div className={`min-h-screen lg:grid ${liveWorkspace ? "bg-[#09152b] lg:grid-cols-[220px_minmax(0,1fr)]" : "lg:grid-cols-[264px_minmax(0,1fr)]"}`}>
      <aside className={`sticky top-0 hidden h-screen flex-col border-r px-4 py-5 lg:flex ${liveWorkspace ? "border-[#182640] bg-[#0d1930]" : "border-border bg-card"}`}>
        <Brand
          href={dashboardPath}
          imageSize={48}
          ariaLabel="Sokamashinani dashboard"
          labelClassName="text-sm font-bold tracking-wide text-primary"
        />
        <div className="mt-7 border-b border-border pb-5">
          <p className="truncate text-sm font-semibold">{name}</p>
          <p className="mt-1 text-xs text-muted-foreground">
            {roleNames[role] || "Account"}
          </p>
        </div>
        <nav aria-label="Dashboard navigation" className="mt-5 min-h-0 flex-1 space-y-1 overflow-y-auto">
          <p className="mb-2 px-3 text-[10px] font-bold uppercase tracking-[0.18em] text-muted-foreground">
            Workspace
          </p>
          {renderLinks()}
        </nav>
        <button
          onClick={handleSignOut}
          className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-muted-foreground transition hover:bg-secondary hover:text-foreground"
        >
          <LogOut className="h-[18px] w-[18px]" aria-hidden="true" />
          Sign out
        </button>
      </aside>

      <div className="min-w-0">
        <header className="border-b border-border bg-card px-4 py-3 lg:hidden">
          <div className="flex items-center justify-between gap-3">
            <Brand
              href={dashboardPath}
              imageSize={40}
              ariaLabel="Sokamashinani dashboard"
              labelClassName="text-sm font-bold tracking-wide text-primary"
            />
            <button
              type="button"
              aria-label={mobileMenuOpen ? "Close dashboard menu" : "Open dashboard menu"}
              aria-expanded={mobileMenuOpen}
              aria-controls="mobile-dashboard-navigation"
              onClick={() => setMobileMenuOpen((open) => !open)}
              className="rounded-lg border border-border p-2 text-foreground hover:bg-secondary"
            >
              {mobileMenuOpen
                ? <X className="h-5 w-5" aria-hidden="true" />
                : <Menu className="h-5 w-5" aria-hidden="true" />}
            </button>
          </div>
          <p className="mt-2 truncate text-xs text-muted-foreground">
            {name} · {roleNames[role] || "Account"}
          </p>
          {mobileMenuOpen && (
            <nav
              id="mobile-dashboard-navigation"
              aria-label="Dashboard navigation"
              className="mt-4 max-h-[60vh] space-y-1 overflow-y-auto border-t border-border pt-3"
            >
              {renderLinks()}
              <button
                onClick={handleSignOut}
                className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-medium text-muted-foreground hover:bg-secondary hover:text-foreground"
              >
                <LogOut className="h-[18px] w-[18px]" aria-hidden="true" />
                Sign out
              </button>
            </nav>
          )}
        </header>

        {!liveWorkspace && <header className="hidden h-[72px] items-center justify-between border-b border-border bg-card px-8 lg:flex">
          <p className="text-sm font-semibold text-muted-foreground">
            {roleNames[role] || "Account"} workspace
          </p>
          <p className="text-sm text-muted-foreground">
            Welcome, <span className="font-semibold text-foreground">{name}</span>
          </p>
        </header>}
        <main className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}
