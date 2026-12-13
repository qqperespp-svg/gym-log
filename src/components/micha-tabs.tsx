"use client";

import { useState } from "react";
import { Calculator, NotebookPen, Wrench } from "lucide-react";
import { SegmentedControl } from "@/components/section-tabs";

type Section = "dziennik" | "cele" | "narzedzia";

function normalizeTab(tab?: string): Section {
  if (tab === "cele" || tab === "planowanie") return "cele";
  if (tab === "narzedzia" || tab === "wprowadzanie" || tab === "liczenie") return "narzedzia";
  return "dziennik";
}

export function MichaTabs({
  dziennik,
  cele,
  narzedzia,
  defaultTab,
}: {
  dziennik: React.ReactNode;
  cele: React.ReactNode;
  narzedzia: React.ReactNode;
  defaultTab?: string;
}) {
  const [active, setActive] = useState<Section>(normalizeTab(defaultTab));

  return (
    <div className="space-y-6">
      <SegmentedControl
        label="Micha"
        value={active}
        onChange={setActive}
        items={[
          { id: "dziennik", label: "Dziennik", icon: NotebookPen },
          { id: "cele", label: "Cele", icon: Calculator },
          { id: "narzedzia", label: "Narzędzia", icon: Wrench },
        ]}
      />
      <div hidden={active !== "dziennik"}>{dziennik}</div>
      <div hidden={active !== "cele"}>{cele}</div>
      <div hidden={active !== "narzedzia"}>{narzedzia}</div>
    </div>
  );
}
