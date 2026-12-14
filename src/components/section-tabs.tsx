"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { LucideIcon } from "lucide-react";

export type SectionTab = {
  href: string;
  label: string;
  icon?: LucideIcon;
  isActive?: (pathname: string) => boolean;
};

export function SectionTabs({
  items,
  label = "Sekcja",
  tourId,
}: {
  items: SectionTab[];
  label?: string;
  tourId?: string;
}) {
  const pathname = usePathname();
  return (
    <nav
      data-tour={tourId}
      className="flex max-w-full gap-1 overflow-x-auto rounded-xl bg-white/[.04] p-1 ring-1 ring-white/10"
      aria-label={label}
    >
      {items.map((item) => {
        const active = item.isActive
          ? item.isActive(pathname)
          : pathname === item.href || pathname.startsWith(`${item.href}/`);
        const Icon = item.icon;
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={`inline-flex min-h-11 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-lg px-2.5 text-xs font-bold sm:flex-none sm:px-3.5 sm:text-sm ${
              active ? "bg-lime-400/15 text-lime-300" : "text-slate-400 hover:bg-white/[.04] hover:text-white"
            }`}
          >
            {Icon ? <Icon size={16} /> : null}
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

export function SegmentedControl<T extends string>({
  value,
  onChange,
  items,
  label,
  tourId,
}: {
  value: T;
  onChange: (id: T) => void;
  items: Array<{ id: T; label: string; icon?: LucideIcon }>;
  label?: string;
  tourId?: string;
}) {
  return (
    <div
      data-tour={tourId}
      className="flex max-w-full gap-1 overflow-x-auto rounded-xl bg-white/[.04] p-1 ring-1 ring-white/10"
      role="tablist"
      aria-label={label}
    >
      {items.map((item) => {
        const active = value === item.id;
        const Icon = item.icon;
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(item.id)}
            className={`inline-flex min-h-11 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-bold sm:px-3.5 sm:text-sm ${
              active ? "bg-lime-400/15 text-lime-300" : "text-slate-400 hover:bg-white/[.04] hover:text-white"
            }`}
          >
            {Icon ? <Icon size={16} /> : null}
            {item.label}
          </button>
        );
      })}
    </div>
  );
}
