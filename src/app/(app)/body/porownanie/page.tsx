import { requireUser } from "@/lib/auth";
import { listBodyMeasurements, listProgressPhotos } from "@/lib/body-guard";
import { BodyTabs } from "@/components/body-tabs";
import { BodyCompare } from "@/components/body-compare";
import { toBodyEntry, toBodyPhoto } from "@/lib/body-metrics";

export const dynamic = "force-dynamic";

export default async function BodyComparePage() {
  const user = await requireUser();
  const [rows, photos] = await Promise.all([
    listBodyMeasurements(user.id, "asc"),
    listProgressPhotos(user.id, "asc"),
  ]);

  return (
    <div className="space-y-7">
      <header className="space-y-4">
        <div>
          <p className="eyebrow">Pomiar ciała</p>
          <h1 className="page-title">Porównanie</h1>
          <p className="mt-2 text-sm text-slate-500">
            Wybierz dwa wpisy — te same dane z lewego i prawego pomiaru obok siebie.
          </p>
        </div>
        <BodyTabs />
      </header>

      <section className="panel p-5 sm:p-7">
        <BodyCompare entries={rows.map(toBodyEntry)} photos={photos.map(toBodyPhoto)} />
      </section>
    </div>
  );
}
