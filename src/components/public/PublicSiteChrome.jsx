"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession } from "next-auth/react";
import { useState } from "react";
import { Menu, X } from "lucide-react";
import Brand from "@/components/Brand";

const PRIVATE_ROUTE_PREFIXES = [
  "/dashboard",
  "/owner",
  "/organizer",
  "/sports-media",
  "/visitor",
  "/team-manager",
  "/match-official",
  "/competition",
];

const PUBLIC_LINKS = [
  { href: "/", label: "Live scores" },
  { href: "/?view=fixtures", label: "Fixtures" },
  { href: "/?view=previous", label: "Results" },
  { href: "/live", label: "Live streams" },
  { href: "/highlights", label: "Highlights" },
  { href: "/tournaments", label: "Tournaments" },
  { href: "/services", label: "Services" },
  { href: "/player-lookup", label: "Player lookup" },
];

function isPrivateWorkspace(pathname) {
  if (
    PRIVATE_ROUTE_PREFIXES.some(
      (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
    )
  ) {
    return true;
  }
  return /^\/matches\/[^/]+\/(control|lineups)$/.test(pathname);
}

export default function PublicSiteChrome({ children }) {
  const pathname = usePathname();
  const { status } = useSession();
  const [menuOpen, setMenuOpen] = useState(false);
  if (isPrivateWorkspace(pathname)) return children;

  const dark = pathname === "/";
  const headerClass = dark
    ? "border-white/10 bg-background text-white"
    : "border-border bg-card text-foreground";
  const linkClass = dark
    ? "text-white/75 hover:bg-white/10 hover:text-white"
    : "text-muted-foreground hover:bg-secondary hover:text-foreground";
  const footerClass = dark
    ? "border-white/10 bg-background text-white/65"
    : "border-border bg-card text-muted-foreground";

  return (
    <div className="flex min-h-screen flex-col">
      <a
        href="#public-page-content"
        className="sr-only z-50 rounded bg-background p-3 text-foreground focus:not-sr-only focus:fixed focus:left-3 focus:top-3"
      >
        Skip to content
      </a>
      <header className={`border-b ${dark ? "border-emerald-500/30 bg-[#091525] text-white" : headerClass}`}>
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-3 sm:px-6 lg:px-8">
          <Brand
            imageSize={44}
            labelClassName={`text-sm font-black tracking-wide ${dark ? "text-white" : "text-primary"}`}
          />
          {dark && (
            <button
              type="button"
              aria-label={menuOpen ? "Close navigation" : "Open navigation"}
              aria-expanded={menuOpen}
              aria-controls="public-main-navigation"
              onClick={() => setMenuOpen(!menuOpen)}
              className="rounded-lg bg-green-600 p-2 text-white hover:bg-green-500 lg:hidden"
            >
              {menuOpen ? <X className="size-5" /> : <Menu className="size-5" />}
            </button>
          )}
          <nav
            id="public-main-navigation"
            aria-label="Main navigation"
            className={`${dark ? `${menuOpen ? "flex" : "hidden"} w-full lg:flex lg:w-auto` : "flex"} flex-wrap items-center gap-1 text-sm`}
            onClick={dark ? () => setMenuOpen(false) : undefined}
          >
            {PUBLIC_LINKS.map(({ href, label }) => (
              <Link
                key={label}
                href={href}
                className={`rounded-lg px-3 py-2 transition ${linkClass}`}
              >
                {label}
              </Link>
            ))}
            {status === "authenticated" ? (
              <Link
                href="/login"
                className="rounded-lg bg-primary px-3 py-2 font-semibold text-primary-foreground transition hover:opacity-90"
              >
                Login
              </Link>
            ) : (
              <>
                <Link
                  href="/login"
                  className={`rounded-lg px-3 py-2 transition ${linkClass}`}
                >
                  Sign in
                </Link>
                <Link
                  href="/register"
                  className="rounded-lg bg-primary px-3 py-2 font-semibold text-primary-foreground transition hover:opacity-90"
                >
                  Register
                </Link>
              </>
            )}
          </nav>
        </div>
      </header>
      <div id="public-page-content" className="flex-1">
        {children}
      </div>
      <footer className={`border-t ${footerClass}`}>
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-6 text-sm sm:px-6 lg:px-8">
          <Brand
            imageSize={32}
            labelClassName={`text-xs font-bold tracking-wide ${dark ? "text-white" : "text-foreground"}`}
          />
          <nav aria-label="Footer navigation" className="flex flex-wrap gap-x-4 gap-y-2">
            {PUBLIC_LINKS.map(({ href, label }) => (
              <Link key={label} href={href} className="transition hover:text-primary">
                {label}
              </Link>
            ))}
            <Link
              href={status === "authenticated" ? "/login" : "/register"}
              className="transition hover:text-primary"
            >
              {status === "authenticated" ? "Login" : "Join Sokamashinani"}
            </Link>
          </nav>
          <span>© {new Date().getFullYear()} Sokamashinani</span>
        </div>
      </footer>
    </div>
  );
}
