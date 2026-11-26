"use client";

import {
  BODY_METRICS,
  formatBodyDate,
  formatMetric,
  metricDiff,
  photosForEntry,
  type BodyEntry,
  type BodyPhoto,
} from "@/lib/body-metrics";

export function BodyCompareView({
  left,
  right,
  photos,
  preview,
}: {
  left: BodyEntry;
  right: BodyEntry;
  photos: BodyPhoto[];
  preview?: (src: string, date: string, note: string | null) => void;
}) {
  const leftPhotos = photosForEntry(photos, left);
  const rightPhotos = photosForEntry(photos, right);
  return (
    <div className="break-inside-avoid overflow-hidden rounded-2xl border border-white/[.08] print:border-gray-300">
      <div className="grid grid-cols-[8rem_1fr_1fr] gap-px bg-white/[.06] sm:grid-cols-[10rem_1fr_1fr] print:bg-gray-200">
        <div className="bg-[#0b0f14] px-3 py-3 text-[10px] font-black uppercase tracking-wider text-slate-500 print:bg-white">
          Dane
        </div>
        <div className="bg-[#0b0f14] px-3 py-3 text-sm font-extrabold text-white print:bg-white print:text-black">
          {formatBodyDate(left.date)}
        </div>
        <div className="bg-[#0b0f14] px-3 py-3 text-sm font-extrabold text-white print:bg-white print:text-black">
          {formatBodyDate(right.date)}
        </div>
        {BODY_METRICS.map((metric) => (
          <div key={metric.key} className="contents">
            <div className="bg-[#11161d] px-3 py-3 text-xs font-bold text-slate-400 print:bg-white">{metric.label}</div>
            <div className="bg-[#11161d] px-3 py-3 text-sm font-bold text-white print:bg-white print:text-black">
              {formatMetric(left[metric.key], metric.unit)}
            </div>
            <div className="bg-[#11161d] px-3 py-3 text-sm font-bold text-white print:bg-white print:text-black">
              {formatMetric(right[metric.key], metric.unit)}
              <span className="ml-2 text-xs font-semibold text-slate-500">{metricDiff(left[metric.key], right[metric.key])}</span>
            </div>
          </div>
        ))}
        <div className="bg-[#11161d] px-3 py-3 text-xs font-bold text-slate-400 print:bg-white">Zdjęcia</div>
        <div className="bg-[#11161d] px-3 py-3 print:bg-white">
          <PhotoColumn photos={leftPhotos} preview={preview} />
        </div>
        <div className="bg-[#11161d] px-3 py-3 print:bg-white">
          <PhotoColumn photos={rightPhotos} preview={preview} />
        </div>
      </div>
    </div>
  );
}

function PhotoColumn({
  photos,
  preview,
}: {
  photos: BodyPhoto[];
  preview?: (src: string, date: string, note: string | null) => void;
}) {
  if (!photos.length) return <p className="text-sm text-slate-500">Brak zdjęć z tej daty</p>;
  return (
    <div className="grid gap-2">
      {photos.map((photo) =>
        photo.photo ? (
          preview ? (
            <button
              key={photo.id}
              type="button"
              className="overflow-hidden rounded-xl border border-white/[.08] text-left"
              onClick={() => preview(photo.photo as string, photo.date, photo.note)}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={photo.photo} alt="" className="max-h-64 w-full object-contain bg-black/30" />
            </button>
          ) : (
            <figure key={photo.id} className="overflow-hidden rounded-xl border border-white/[.08]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={photo.photo} alt="" className="max-h-64 w-full object-contain bg-black/30" />
            </figure>
          )
        ) : null,
      )}
    </div>
  );
}
