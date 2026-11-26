import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { listBodyMeasurements, listProgressPhotos } from "@/lib/body-guard";
import { PrintButton } from "@/components/print-button";
import { BodyCompareView } from "@/components/body-compare-view";
import { formatBodyDate, toBodyEntry, toBodyPhoto } from "@/lib/body-metrics";

export const dynamic = "force-dynamic";

export default async function BodyComparePrintPage({
  searchParams,
}: {
  searchParams: Promise<{ a?: string; b?: string }>;
}) {
  const user = await requireUser();
  const q = await searchParams;
  const leftId = Number(q.a);
  const rightId = Number(q.b);
  if (!Number.isInteger(leftId) || !Number.isInteger(rightId) || leftId === rightId) notFound();

  const [rows, photos] = await Promise.all([
    listBodyMeasurements(user.id, "asc"),
    listProgressPhotos(user.id, "asc"),
  ]);
  const leftRow = rows.find((row) => row.id === leftId);
  const rightRow = rows.find((row) => row.id === rightId);
  if (!leftRow || !rightRow) notFound();
  const left = toBodyEntry(leftRow);
  const right = toBodyEntry(rightRow);

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="print-hide flex items-center justify-between">
        <Link href="/body/porownanie" className="inline-flex items-center gap-2 text-sm text-slate-500 hover:text-white">
          <ArrowLeft size={16} /> Wróć do porównania
        </Link>
        <PrintButton label="Drukuj / Zapisz PDF" />
      </div>

      <div className="panel p-6">
        <p className="eyebrow">Raport porównania</p>
        <h1 className="text-2xl font-black text-white">Ciało — dwa wpisy obok siebie</h1>
        <p className="mt-2 text-xs text-slate-500">
          {formatBodyDate(left.date)} (lewa) vs {formatBodyDate(right.date)} (prawa) · GYMRAT
        </p>
      </div>

      <BodyCompareView left={left} right={right} photos={photos.map(toBodyPhoto)} />
    </div>
  );
}
