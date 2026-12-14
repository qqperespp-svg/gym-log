"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Columns2, Ruler } from "lucide-react";

const tabs = [
  { href: "/body", label: "Pomiary", icon: Ruler },
  { href: "/body/porownanie", label: "Porównanie", icon: Columns2 },
];

export function BodyTabs() {
  const pathname = usePathname();
  return (
    <nav data-tour="body-tabs" className="flex flex-wrap gap-2" aria-label="Ciało">
      {tabs.map(({ href, label, icon: Icon }) => {
        const active = href === "/body" ? pathname === "/body" : pathname.startsWith(href);
        return (
          <Link
            key={href}
            href={href}
            className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-bold ring-1 transition ${
              active
                ? "bg-lime-400/15 text-lime-300 ring-lime-400/40"
                : "bg-white/[.04] text-slate-400 ring-white/10 hover:text-white"
            }`}
          >
            <Icon size={16} /> {label}
          </Link>
        );
      })}
    </nav>
  );
}
