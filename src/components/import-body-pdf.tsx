"use client";

import { useActionState } from "react";
import { FileUp } from "lucide-react";
import { importBodyPdfAction, type ImportBodyPdfState } from "@/actions/body";

export function ImportBodyPdf() {
  const [state, action, pending] = useActionState(importBodyPdfAction, undefined as ImportBodyPdfState);
  return (
    <section className="panel p-5 sm:p-7">
      <h2 className="mb-1 font-extrabold text-white">Przywróć z raportu PDF</h2>
      <p className="mb-5 text-sm text-slate-500">
        Wgraj PDF z Raportów → Ciało. Pomiary i zdjęcia (z datą z raportu) zostaną{" "}
        <b className="text-slate-300">dodane</b> — nic nie kasujemy.
      </p>
      <form action={action} className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <input
          className="input file:mr-3 file:rounded-lg file:border-0 file:bg-lime-400/15 file:px-3 file:py-1.5 file:text-xs file:font-bold file:text-lime-300"
          type="file"
          name="pdf"
          accept="application/pdf,.pdf"
          required
        />
        <button type="submit" disabled={pending} className="button-secondary shrink-0">
          <FileUp size={16} /> {pending ? "Wczytuję…" : "Dodaj pomiary i zdjęcia z PDF"}
        </button>
      </form>
      {state?.error ? (
        <p className="mt-3 text-sm text-rose-300">{state.error}</p>
      ) : null}
      {state?.imported != null || state?.photosImported != null ? (
        <p className="mt-3 text-sm text-lime-200">
          Dodano {state.imported ?? 0} {(state.imported ?? 0) === 1 ? "pomiar" : "pomiarów"}
          {(state.photosImported ?? 0) > 0
            ? ` i ${state.photosImported} ${state.photosImported === 1 ? "zdjęcie" : "zdjęć"}`
            : ""}
          {state.skipped || state.photosSkipped
            ? ` · pominięto duplikaty (${state.skipped ?? 0} pomiarów, ${state.photosSkipped ?? 0} zdjęć)`
            : ""}
          .
        </p>
      ) : null}
    </section>
  );
}
