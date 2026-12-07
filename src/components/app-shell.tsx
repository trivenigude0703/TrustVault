"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  FileKey2,
  Files,
  FolderUp,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  Share2,
  Shield,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import { BrandMark } from "@/components/brand-mark";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { AuthenticatedUser } from "@/lib/types";
import { cn } from "@/lib/utils";

interface AppShellProps {
  user: AuthenticatedUser;
  title: string;
  description?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}

export function AppShell({ user, title, description, actions, children }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [navigatingTo, setNavigatingTo] = useState<string | null>(null);

  React.useEffect(() => {
    setNavigatingTo(null);
  }, [pathname]);

  const navItems = [
    { href: "/dashboard", label: "Overview", icon: LayoutDashboard },
    { href: "/uploads", label: "My Uploads", icon: Files },
    { href: "/shared", label: "Shared With Me", icon: Users },
    { href: "/upload", label: "Upload", icon: FolderUp },
    { href: "/share", label: "Share", icon: Share2 },
    { href: "/manage-access", label: "Manage Access", icon: FileKey2 },
    { href: "/audit", label: "Audit Trail", icon: History },
    { href: "/settings", label: "Settings", icon: Settings },
  ];

  const adminItems = [
    { href: "/admin", label: "Admin Console", icon: Shield },
    { href: "/admin/audit", label: "Platform Audit", icon: ShieldCheck },
  ];

  const allNav = user.role === "ADMIN" ? [...navItems, ...adminItems] : navItems;

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } finally {
      router.push("/login");
      router.refresh();
    }
  }

  return (
    <div className="vault-dark flex min-h-screen flex-col bg-[#060B18] text-slate-100">
      {/* Instant top navigation progress bar */}
      {navigatingTo && (
        <div className="fixed inset-x-0 top-0 z-50 h-0.5 overflow-hidden bg-blue-950">
          <div className="h-full w-1/2 animate-pulse bg-gradient-to-r from-blue-500 via-sky-400 to-blue-500" />
        </div>
      )}

      {/* Tier 1: Midnight Navy Command Bar */}
      <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-[#060B18]/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen((v) => !v)}
              className="rounded-md border border-slate-800 bg-slate-900 p-2 text-slate-200 hover:bg-slate-800 lg:hidden"
              aria-label="Open navigation"
            >
              {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>

            <Link
              href="/dashboard"
              prefetch={false}
              onClick={() => pathname !== "/dashboard" && setNavigatingTo("/dashboard")}
              className="flex items-center gap-3"
            >
              <BrandMark className="h-8 w-8" />
              <div className="leading-none">
                <span className="block text-sm font-bold tracking-wider text-white">
                  TRUSTVAULT
                </span>
                <span className="hidden font-mono text-[10px] uppercase tracking-widest text-blue-400 sm:block">
                  Security Operations Vault
                </span>
              </div>
            </Link>

            <div className="ml-3 hidden items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wider text-emerald-300 md:inline-flex">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              Vault Enforced
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="hidden items-center gap-2.5 rounded-lg border border-slate-800 bg-[#0A1124] px-3 py-1.5 sm:flex">
              <div className="text-right leading-tight">
                <p className="text-xs font-medium text-white">{user.fullName}</p>
                <p className="text-[11px] text-slate-400">{user.email}</p>
              </div>
              <Badge
                variant={user.role === "ADMIN" ? "blue" : "slate"}
                className="font-mono text-[10px]"
              >
                {user.role}
              </Badge>
            </div>

            <Button
              variant="outline"
              size="sm"
              onClick={handleLogout}
              disabled={loggingOut}
              className="border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800 hover:text-white"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{loggingOut ? "Signing out..." : "Sign out"}</span>
            </Button>
          </div>
        </div>

        {/* Tier 2: Dark Obsidian Horizontal Security Navigation Rail (Desktop) */}
        <nav className="hidden border-t border-slate-800/80 bg-[#091021] lg:block">
          <div className="mx-auto flex max-w-7xl items-center gap-1 overflow-x-auto px-4 sm:px-6 lg:px-8">
            {allNav.map((item) => {
              const Icon = item.icon;
              const active =
                pathname === item.href ||
                (item.href !== "/admin" && pathname.startsWith(`${item.href}/`));
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  prefetch={false}
                  onClick={() => pathname !== item.href && setNavigatingTo(item.href)}
                  className={cn(
                    "relative inline-flex items-center gap-2 whitespace-nowrap border-b-2 px-3.5 py-3 text-xs font-semibold tracking-wide transition-colors",
                    active
                      ? "border-blue-500 text-blue-400"
                      : navigatingTo === item.href
                        ? "border-blue-400/60 text-blue-300"
                        : "border-transparent text-slate-400 hover:border-slate-700 hover:text-slate-100"
                  )}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </div>
        </nav>

        {/* Mobile Navigation Dropdown */}
        {mobileOpen && (
          <div className="border-t border-slate-800 bg-[#0A1124] px-4 py-3 lg:hidden">
            <div className="mb-3 flex items-center justify-between rounded-lg border border-slate-800 bg-slate-900 px-3 py-2">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-white">{user.fullName}</p>
                <p className="truncate text-xs text-slate-400">{user.email}</p>
              </div>
              <Badge variant={user.role === "ADMIN" ? "blue" : "slate"}>{user.role}</Badge>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {allNav.map((item) => {
                const Icon = item.icon;
                const active = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    prefetch={false}
                    onClick={() => {
                      setMobileOpen(false);
                      if (pathname !== item.href) setNavigatingTo(item.href);
                    }}
                    className={cn(
                      "flex items-center gap-2 rounded-md px-3 py-2 text-xs font-medium",
                      active
                        ? "bg-blue-600 text-white"
                        : "bg-slate-900/70 text-slate-300 hover:bg-slate-800 hover:text-white"
                    )}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </Link>
                );
              })}
            </div>
          </div>
        )}
      </header>

      {/* Page Title Subheader */}
      <div className="border-b border-slate-800/80 bg-[#080E1E]">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-5 sm:px-6 lg:px-8">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-white sm:text-2xl">{title}</h1>
            {description && <p className="mt-0.5 text-sm text-slate-400">{description}</p>}
          </div>
          {actions && <div className="flex items-center gap-2">{actions}</div>}
        </div>
      </div>

      {/* Main Content Canvas */}
      <main className="bg-vault-grid mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
        {children}
      </main>
    </div>
  );
}
