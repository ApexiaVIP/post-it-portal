"use client";

/**
 * Global sticky navigation bar. Rendered once in the root layout so it
 * persists across every authenticated page. Hidden on /login.
 *
 * Adapts to the signed-in user's role (fetched from /api/me):
 *   - "admin"      -> shows all four sections
 *   - "data-entry" -> shows only POST IT Portal (and Sign out)
 */
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

type Role = "admin" | "data-entry" | "unknown";

const ADMIN_LINKS = [
  { href: "/reci",            label: "RECI Boards" },
  { href: "/reci/analytics",  label: "RECI Analytics" },
  { href: "/reci/tracker",    label: "Business Tracker" },
  { href: "/reci/weekly",     label: "Weekly Deals" },
  { href: "/dashboard",       label: "Call-Centre Dashboard" },
];

// Shown only when /api/me reports canClawback (Poz + Jimmy).
const CLAWBACK_LINK = { href: "/reci/clawback", label: "Clawback" };
// Shown when /api/me reports canAdviceCheck (the sellers, Guy, Poz, Jimmy).
const ADVICE_LINK = { href: "/advice-check", label: "Advice check" };
// Shown when /api/me reports canNotesCheck (every seller, Guy, Poz, Jimmy). Jimmy and Poz, 11 Dec 2026.
const NOTES_LINK = { href: "/notes-check", label: "Notes check" };
// Shown when /api/me reports canClientEmails (Guy, Poz, Jimmy, and the sellers once it's opened to them). Guy, 22 Dec 2026.
const CLIENT_EMAILS_LINK = { href: "/client-emails", label: "Client emails" };
// Shown when /api/me reports canRecon (Tan, Hayder, Guy, admins).
const RECON_LINK = { href: "/reci/reconciliation", label: "Sales Reconciliation" };

function isActive(pathname: string, href: string): boolean {
  if (href === "/reci/analytics") return pathname === "/reci/analytics";
  if (href === "/reci/tracker")   return pathname === "/reci/tracker";
  if (href === "/reci/weekly")    return pathname === "/reci/weekly";
  if (href === "/reci/clawback")  return pathname === "/reci/clawback" || pathname.startsWith("/reci/clawback/");
  if (href === "/reci") {
    // Any /reci/* board page (but not the standalone analytics / tracker /
    // weekly / clawback pages) counts as Boards.
    if (pathname === "/reci") return true;
    if (!pathname.startsWith("/reci/")) return false;
    return pathname !== "/reci/analytics"
        && pathname !== "/reci/tracker"
        && pathname !== "/reci/weekly"
        && pathname !== "/reci/reconciliation"
        && !pathname.startsWith("/reci/clawback");
  }
  return pathname === href || pathname.startsWith(href + "/");
}

export default function AppNav() {
  const pathname = usePathname();
  const [role, setRole] = useState<Role>("unknown");
  const [canClawback, setCanClawback] = useState(false);
  const [canAdvice, setCanAdvice] = useState(false);
  const [canNotes, setCanNotes] = useState(false);
  const [canRecon, setCanRecon] = useState(false);
  const [canClientEmails, setCanClientEmails] = useState(false);

  useEffect(() => {
    // Don't bother fetching on the login page.
    if (pathname === "/login" || pathname.startsWith("/login/")) return;
    let alive = true;
    fetch("/api/me", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { role?: Role; canClawback?: boolean; canAdviceCheck?: boolean; canNotesCheck?: boolean; canRecon?: boolean; canClientEmails?: boolean } | null) => {
        if (!alive || !j) return;
        if (j.role) setRole(j.role);
        if (j.canClawback) setCanClawback(true);
        if (j.canAdviceCheck) setCanAdvice(true);
        if (j.canNotesCheck) setCanNotes(true);
        if (j.canRecon) setCanRecon(true);
        if (j.canClientEmails) setCanClientEmails(true);
      })
      .catch(() => { /* ignore */ });
    return () => { alive = false; };
  }, [pathname]);

  // No chrome on the login screen.
  if (pathname === "/login" || pathname.startsWith("/login/")) return null;

  async function signOut() {
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } catch {
      /* ignore — still redirect */
    }
    window.location.href = "/login";
  }

  const showAdminLinks = role === "admin";

  return (
    <nav className="sticky top-0 z-50 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-[1800px] flex-wrap items-center gap-1 px-4 py-2">
        <Link
          href="/"
          className={`mr-3 text-sm font-semibold transition-colors ${
            pathname === "/" ? "text-slate-900" : "text-slate-700 hover:text-slate-900"
          }`}
        >
          POST IT Portal
        </Link>
        {showAdminLinks && ADMIN_LINKS.map((l) => {
          const active = isActive(pathname, l.href);
          return (
            <Link
              key={l.href}
              href={l.href}
              aria-current={active ? "page" : undefined}
              className={`rounded px-3 py-1.5 text-sm font-medium transition-colors ${
                active
                  ? "bg-slate-900 text-white"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              {l.label}
            </Link>
          );
        })}
        {canRecon && (() => {
          const active = isActive(pathname, RECON_LINK.href);
          return (
            <Link
              href={RECON_LINK.href}
              aria-current={active ? "page" : undefined}
              className={`rounded px-3 py-1.5 text-sm font-medium transition-colors ${
                active
                  ? "bg-emerald-700 text-white"
                  : "text-emerald-800 hover:bg-emerald-50"
              }`}
            >
              {RECON_LINK.label}
            </Link>
          );
        })()}
        {/* Clawback link is independent of admin role: sellers + Guy
            (canClawback=true but role!=='admin') also see it. */}
        {canClawback && (() => {
          const active = isActive(pathname, CLAWBACK_LINK.href);
          return (
            <Link
              href={CLAWBACK_LINK.href}
              aria-current={active ? "page" : undefined}
              className={`rounded px-3 py-1.5 text-sm font-medium transition-colors ${
                active
                  ? "bg-amber-600 text-white"
                  : "text-amber-700 hover:bg-amber-50"
              }`}
            >
              {CLAWBACK_LINK.label}
            </Link>
          );
        })()}
        {canAdvice && (() => {
          const active = isActive(pathname, ADVICE_LINK.href);
          return (
            <Link
              href={ADVICE_LINK.href}
              aria-current={active ? "page" : undefined}
              className={`rounded px-3 py-1.5 text-sm font-medium transition-colors ${
                active
                  ? "bg-teal-700 text-white"
                  : "text-teal-800 hover:bg-teal-50"
              }`}
            >
              {ADVICE_LINK.label}
            </Link>
          );
        })()}
        {canNotes && (() => {
          const active = isActive(pathname, NOTES_LINK.href);
          return (
            <Link
              href={NOTES_LINK.href}
              aria-current={active ? "page" : undefined}
              className={`rounded px-3 py-1.5 text-sm font-medium transition-colors ${
                active
                  ? "bg-teal-700 text-white"
                  : "text-teal-800 hover:bg-teal-50"
              }`}
            >
              {NOTES_LINK.label}
            </Link>
          );
        })()}
        {canClientEmails && (() => {
          const active = isActive(pathname, CLIENT_EMAILS_LINK.href);
          return (
            <Link
              href={CLIENT_EMAILS_LINK.href}
              aria-current={active ? "page" : undefined}
              className={`rounded px-3 py-1.5 text-sm font-medium transition-colors ${
                active
                  ? "bg-teal-700 text-white"
                  : "text-teal-800 hover:bg-teal-50"
              }`}
            >
              {CLIENT_EMAILS_LINK.label}
            </Link>
          );
        })()}
        <button
          type="button"
          onClick={signOut}
          className="ml-auto rounded px-3 py-1.5 text-sm text-slate-500 hover:bg-slate-100 hover:text-slate-700"
        >
          Sign out
        </button>
      </div>
    </nav>
  );
}
