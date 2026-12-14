"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { BarChart3, Dumbbell, Ellipsis, LayoutDashboard, UtensilsCrossed } from "lucide-react";
import { usePathname } from "next/navigation";
import { MoreSheet } from "@/components/more-sheet";
import { TOUR_MORE_EVENT } from "@/components/app-tour";
import { isImmersivePath, isMorePath, isProgressPath, isTrainingPath } from "@/lib/nav";

const items = [
  { href: "/dashboard", label: "Dziś", icon: LayoutDashboard, tour: "nav-dzis", match: (p: string) => p === "/dashboard" },
  { href: "/workouts", label: "Trening", icon: Dumbbell, tour: "nav-trening", match: isTrainingPath },
  { href: "/micha", label: "Micha", icon: UtensilsCrossed, tour: "nav-micha", match: (p: string) => p === "/micha" || p.startsWith("/micha/") },
  { href: "/history", label: "Postępy", icon: BarChart3, tour: "nav-postepy", match: isProgressPath },
] as const;

export function MobileBottomNav() {
  const pathname = usePathname();
  const [more, setMore] = useState(false);

  useEffect(() => {
    const onTour = (event: Event) => {
      const open = Boolean((event as CustomEvent<{ open?: boolean }>).detail?.open);
      setMore(open);
    };
    window.addEventListener(TOUR_MORE_EVENT, onTour);
    return () => window.removeEventListener(TOUR_MORE_EVENT, onTour);
  }, []);

  if (isImmersivePath(pathname)) return null;
  const moreActive = more || isMorePath(pathname);

  return (
    <>
      <nav
        data-tour="nav"
        className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-white/[.08] bg-[#0b0f14]/95 px-1.5 pb-[max(0.4rem,env(safe-area-inset-bottom))] pt-1.5 shadow-[0_-8px_30px_rgba(0,0,0,.25)] backdrop-blur-lg lg:hidden"
        aria-label="Główna nawigacja"
      >
        {items.map(({ href, label, icon: Icon, tour, match }) => {
          const active = match(pathname);
          return (
            <Link
              key={href}
              href={href}
              data-tour={tour}
              className={`flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-bold transition ${
                active ? "bg-lime-400/10 text-lime-300" : "text-slate-500 hover:text-slate-200"
              }`}
            >
              <Icon size={18} strokeWidth={active ? 2.5 : 2} />
              <span>{label}</span>
            </Link>
          );
        })}
        <button
          type="button"
          data-tour="nav-wiecej"
          onClick={() => setMore(true)}
          className={`flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-bold transition ${
            moreActive ? "bg-lime-400/10 text-lime-300" : "text-slate-500 hover:text-slate-200"
          }`}
          aria-label="Więcej"
        >
          <Ellipsis size={18} strokeWidth={moreActive ? 2.5 : 2} />
          <span>Więcej</span>
        </button>
      </nav>
      <MoreSheet open={more} onClose={() => setMore(false)} />
    </>
  );
}
