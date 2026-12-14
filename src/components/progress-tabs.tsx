"use client";

import { BarChart3, FileText, Ruler, Sparkles } from "lucide-react";
import { SectionTabs } from "@/components/section-tabs";

export function ProgressTabs() {
  return (
    <SectionTabs
      label="Postępy"
      tourId="progress-tabs"
      items={[
        { href: "/history", label: "Siła", icon: BarChart3 },
        { href: "/body", label: "Ciało", icon: Ruler },
        { href: "/raporty", label: "Raporty", icon: FileText },
        { href: "/analiza", label: "EjAj", icon: Sparkles },
      ]}
    />
  );
}
