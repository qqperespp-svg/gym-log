"use client";

import { useEffect } from "react";
import { X } from "lucide-react";
import { formatBodyDate } from "@/lib/body-metrics";

export function PhotoLightbox({
  src,
  date,
  note,
  alt,
  onClose,
}: {
  src: string;
  date?: string | Date | null;
  note?: string | null;
  alt?: string;
  onClose: () => void;
}) {
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div
      className="fixed inset-0 z-[80] grid place-items-center bg-black/85 p-4 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Podgląd zdjęcia"
    >
      <button
        type="button"
        onClick={onClose}
        className="absolute right-4 top-4 grid size-11 place-items-center rounded-xl bg-white/10 text-white hover:bg-white/20"
        aria-label="Zamknij podgląd"
      >
        <X size={20} />
      </button>
      <figure className="max-h-full max-w-5xl" onClick={(event) => event.stopPropagation()}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt={alt ?? "Podgląd zdjęcia"} className="max-h-[80vh] w-full rounded-2xl object-contain" />
        <figcaption className="mt-3 text-center text-sm text-slate-300">
          {date ? formatBodyDate(date) : "Zdjęcie"}
          {note ? ` · ${note}` : ""}
        </figcaption>
      </figure>
    </div>
  );
}
