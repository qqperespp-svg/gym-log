"use client";

import Link from "next/link";
import {
  BookOpen,
  Droplets,
  LogOut,
  Moon,
  Settings,
  X,
} from "lucide-react";
import { logoutAction } from "@/actions/auth";
import { startAppTour } from "@/components/app-tour";

const links = [
  { href: "/sen", label: "Sen", hint: "Ostatnia noc i fazy", icon: Moon },
  { href: "/nawodnienie", label: "Nawodnienie", hint: "Cel i szybki wpis", icon: Droplets },
  { href: "/settings", label: "Ustawienia", hint: "Język, motyw, integracje", icon: Settings },
];

export function MoreSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Więcej">
      <button type="button" className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} aria-label="Zamknij" />
      <div
        data-tour="more-sheet"
        className="absolute inset-x-0 bottom-0 rounded-t-3xl border-t border-white/10 bg-[#0d1218] px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-3 shadow-[0_-16px_60px_rgba(0,0,0,.45)]"
      >
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/15" />
        <div className="mb-3 flex items-center justify-between px-1">
          <p className="text-sm font-black text-white">Więcej</p>
          <button type="button" onClick={onClose} className="icon-button" aria-label="Zamknij">
            <X size={18} />
          </button>
        </div>
        <div className="space-y-1">
          {links.map(({ href, label, hint, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              onClick={onClose}
              className="flex min-h-14 items-center gap-3 rounded-2xl px-3 py-2 hover:bg-white/[.04]"
            >
              <span className="grid size-10 place-items-center rounded-xl bg-white/[.05] text-lime-300">
                <Icon size={18} />
              </span>
              <span className="min-w-0 flex-1">
                <b className="block text-sm font-bold text-white">{label}</b>
                <span className="block text-xs text-slate-500">{hint}</span>
              </span>
            </Link>
          ))}
          <button
            type="button"
            onClick={() => {
              onClose();
              startAppTour();
            }}
            className="flex min-h-14 w-full items-center gap-3 rounded-2xl px-3 py-2 text-left hover:bg-white/[.04]"
          >
            <span className="grid size-10 place-items-center rounded-xl bg-white/[.05] text-lime-300">
              <BookOpen size={18} />
            </span>
            <span className="min-w-0 flex-1">
              <b className="block text-sm font-bold text-white">Samouczek</b>
              <span className="block text-xs text-slate-500">Przejdź ponownie przez aplikację</span>
            </span>
          </button>
        </div>
        <form action={logoutAction} className="mt-3">
          <button type="submit" className="nav-link w-full">
            <LogOut size={18} /> Wyloguj się
          </button>
        </form>
      </div>
    </div>
  );
}
