"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { FileDown } from "lucide-react";
import { BodyCompareView } from "@/components/body-compare-view";
import { PhotoLightbox } from "@/components/photo-lightbox";
import { formatBodyDate, type BodyEntry, type BodyPhoto } from "@/lib/body-metrics";

export function BodyCompare({ entries, photos }: { entries: BodyEntry[]; photos: BodyPhoto[] }) {
  const sorted = useMemo(
    () => [...entries].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()),
    [entries],
  );
  const [leftId, setLeftId] = useState(sorted[0]?.id ?? 0);
  const [rightId, setRightId] = useState(sorted[sorted.length - 1]?.id ?? 0);
  const [preview, setPreview] = useState<{ src: string; date: string; note: string | null } | null>(null);
  const left = sorted.find((row) => row.id === leftId) ?? null;
  const right = sorted.find((row) => row.id === rightId) ?? null;

  if (sorted.length < 2) {
    return (
      <p className="text-sm text-slate-500">
        Potrzebujesz co najmniej dwóch wpisów pomiarów, żeby zestawić je obok siebie.
      </p>
    );
  }

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="field-label">
          Wpis po lewej
          <select className="input" value={leftId} onChange={(event) => setLeftId(Number(event.target.value))}>
            {sorted.map((row) => (
              <option key={row.id} value={row.id}>
                {formatBodyDate(row.date)}
                {row.weightKg != null ? ` · ${row.weightKg.toFixed(1)} kg` : ""}
              </option>
            ))}
          </select>
        </label>
        <label className="field-label">
          Wpis po prawej
          <select className="input" value={rightId} onChange={(event) => setRightId(Number(event.target.value))}>
            {sorted.map((row) => (
              <option key={row.id} value={row.id}>
                {formatBodyDate(row.date)}
                {row.weightKg != null ? ` · ${row.weightKg.toFixed(1)} kg` : ""}
              </option>
            ))}
          </select>
        </label>
      </div>

      {left && right && left.id === right.id ? (
        <p className="text-sm text-amber-200">Wybierz dwa różne wpisy.</p>
      ) : left && right ? (
        <>
          <BodyCompareView
            left={left}
            right={right}
            photos={photos}
            preview={(src, date, note) => setPreview({ src, date, note })}
          />
          <Link href={`/body/porownanie/print?a=${left.id}&b=${right.id}`} className="button-primary">
            <FileDown size={16} /> Pobierz raport porównania
          </Link>
        </>
      ) : null}

      {preview ? (
        <PhotoLightbox src={preview.src} date={preview.date} note={preview.note} onClose={() => setPreview(null)} />
      ) : null}
    </div>
  );
}
