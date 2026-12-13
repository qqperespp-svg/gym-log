"use client";

import { CalendarDays, Dumbbell, Layers3 } from "lucide-react";
import { SectionTabs } from "@/components/section-tabs";

export function TrainingTabs() {
  return (
    <SectionTabs
      label="Trening"
      tourId="training-tabs"
      items={[
        {
          href: "/workouts",
          label: "Sesje",
          icon: CalendarDays,
          isActive: (path) => path === "/workouts" || path.startsWith("/workouts/"),
        },
        { href: "/programs", label: "Programy", icon: Layers3 },
        { href: "/exercises", label: "Ćwiczenia", icon: Dumbbell },
      ]}
    />
  );
}
