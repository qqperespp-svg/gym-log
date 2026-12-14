"use client";

import { BookOpen } from "lucide-react";
import { startAppTour } from "@/components/app-tour";

export function RestartTourButton() {
  return (
    <button type="button" onClick={startAppTour} className="button-secondary">
      <BookOpen size={17} /> Pokaż samouczek
    </button>
  );
}
