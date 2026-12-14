"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  BarChart3,
  BookOpen,
  CalendarDays,
  Droplets,
  Dumbbell,
  FileText,
  Layers3,
  LayoutDashboard,
  LogOut,
  Moon,
  Plus,
  Ruler,
  Settings,
  Sparkles,
  Sun,
  UtensilsCrossed,
} from "lucide-react";
import { logoutAction } from "@/actions/auth";
import { t, type Lang } from "@/lib/i18n";
import { applyTheme, type Accent, type Theme } from "@/components/theme-provider";
import { startAppTour } from "@/components/app-tour";

type NavLink = { href: string; label: string; icon: typeof LayoutDashboard; match?: (path: string) => boolean };

export function SidebarNav({
  user,
  lang,
  theme,
  accent,
}: {
  user: { name: string; email: string };
  lang: Lang;
  theme: Theme;
  accent: Accent;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [curTheme, setCurTheme] = useState<Theme>(theme);
  useEffect(() => {
    const timer = setTimeout(() => {
      const next = document.documentElement.getAttribute("data-theme") as Theme | null;
      if (next) setCurTheme(next);
    }, 0);
    return () => clearTimeout(timer);
  }, []);
  function changeTheme() {
    const next: Theme = curTheme === "dark" ? "light" : "dark";
    const currentAccent = (document.documentElement.getAttribute("data-accent") as Accent | null) ?? accent;
    applyTheme(next, currentAccent);
    setCurTheme(next);
  }
  const initials = user.name
    .split(" ")
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const groups: Array<{ title: string; links: NavLink[] }> = [
    {
      title: lang === "en" ? "Training" : "Trening",
      links: [
        {
          href: "/workouts",
          label: t(lang, "nav.sessions"),
          icon: CalendarDays,
          match: (path) => path === "/workouts" || path.startsWith("/workouts/"),
        },
        { href: "/programs", label: t(lang, "nav.programs"), icon: Layers3 },
        { href: "/exercises", label: t(lang, "nav.exercises"), icon: Dumbbell },
      ],
    },
    {
      title: lang === "en" ? "Nutrition" : "Odżywianie",
      links: [
        { href: "/micha", label: t(lang, "nav.micha"), icon: UtensilsCrossed },
        { href: "/nawodnienie", label: t(lang, "nav.hydration"), icon: Droplets },
      ],
    },
    {
      title: lang === "en" ? "Progress" : "Postępy",
      links: [
        { href: "/history", label: t(lang, "nav.strength"), icon: BarChart3 },
        { href: "/body", label: t(lang, "nav.body"), icon: Ruler },
        { href: "/raporty", label: t(lang, "nav.reports"), icon: FileText },
        { href: "/analiza", label: t(lang, "nav.analysis"), icon: Sparkles },
      ],
    },
    {
      title: lang === "en" ? "Recovery" : "Regeneracja",
      links: [{ href: "/sen", label: t(lang, "nav.sleep"), icon: Moon }],
    },
  ];

  function isActive(link: NavLink) {
    if (link.match) return link.match(pathname);
    return pathname === link.href || pathname.startsWith(`${link.href}/`);
  }

  return (
    <aside data-tour="sidebar" className="fixed inset-y-0 left-0 z-30 hidden w-72 flex-col border-r border-white/[.06] bg-[#090d12] lg:flex">
      <div className="flex h-20 items-center px-6">
        <Link href="/dashboard" className="flex items-center gap-3 text-white">
          <span className="grid size-10 place-items-center rounded-xl bg-lime-400 text-slate-950">
            <Dumbbell size={21} />
          </span>
          <span className="text-xl font-black tracking-[-0.04em]">
            GYM<span className="text-lime-400">RAT</span>
          </span>
        </Link>
      </div>
      <div className="mx-5 mt-1 rounded-2xl border border-white/8 bg-white/[.035] p-3">
        <div className="mb-3 flex items-center gap-3 px-1">
          <span className="grid size-10 place-items-center rounded-xl bg-gradient-to-br from-lime-300 to-emerald-500 text-xs font-black text-slate-950">
            {initials}
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-white">{user.name}</p>
            <p className="truncate text-xs text-slate-500">{user.email}</p>
          </div>
        </div>
        <Link href="/workouts/new" className="button-primary w-full justify-center py-2.5 text-sm">
          <Plus size={17} /> {t(lang, "nav.newWorkout")}
        </Link>
        <Link href="/micha?scan=1" className="button-secondary mt-2 w-full justify-center py-2.5 text-sm">
          <UtensilsCrossed size={17} /> {lang === "en" ? "Log meal" : "Dodaj posiłek"}
        </Link>
      </div>
      <nav className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-5 py-6">
        <Link
          href="/dashboard"
          onMouseEnter={() => router.prefetch("/dashboard")}
          className={`nav-link ${pathname === "/dashboard" ? "nav-link-active" : ""}`}
        >
          <LayoutDashboard size={19} />
          <span>{t(lang, "nav.dashboard")}</span>
          {pathname === "/dashboard" && <span className="ml-auto size-1.5 rounded-full bg-current" />}
        </Link>
        {groups.map((group) => (
          <div key={group.title}>
            <p className="mb-1.5 px-3 text-[10px] font-extrabold uppercase tracking-[.2em] text-slate-600">{group.title}</p>
            <div className="space-y-0.5">
              {group.links.map((link) => {
                const Icon = link.icon;
                const active = isActive(link);
                return (
                  <Link
                    key={link.href}
                    href={link.href}
                    onMouseEnter={() => router.prefetch(link.href)}
                    onFocus={() => router.prefetch(link.href)}
                    className={`nav-link ${active ? "nav-link-active" : ""}`}
                  >
                    <Icon size={18} />
                    <span>{link.label}</span>
                    {active && <span className="ml-auto size-1.5 rounded-full bg-current" />}
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>
      <div className="border-t border-white/5 p-5">
        <div className="mb-2 flex items-center gap-2">
          <button
            type="button"
            onClick={changeTheme}
            className="nav-link flex-1"
            title={curTheme === "dark" ? "Włącz jasny motyw" : "Włącz ciemny motyw"}
            aria-label="Przełącz motyw jasny/ciemny"
          >
            {curTheme === "dark" ? <Sun size={18} /> : <Moon size={18} />}
            {curTheme === "dark" ? (lang === "en" ? "Light" : "Jasny") : lang === "en" ? "Dark" : "Ciemny"}
          </button>
          <button
            type="button"
            onClick={startAppTour}
            className="nav-link flex-1"
            aria-label="Samouczek"
          >
            <BookOpen size={18} /> {lang === "en" ? "Tour" : "Przewodnik"}
          </button>
        </div>
        <Link href="/settings" className={`nav-link ${pathname === "/settings" ? "nav-link-active" : ""}`}>
          <Settings size={18} /> {t(lang, "nav.settings")}
        </Link>
        <form action={logoutAction}>
          <button className="nav-link w-full">
            <LogOut size={18} /> {t(lang, "nav.logout")}
          </button>
        </form>
      </div>
    </aside>
  );
}
