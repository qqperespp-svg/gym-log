import { requireUser } from "@/lib/auth";
import { listBodyMeasurements, listProgressPhotos } from "@/lib/body-guard";
import { BodyTabs } from "@/components/body-tabs";
import { BodyCompare } from "@/components/body-compare";
import { PageHeader } from "@/components/page-header";
import { ProgressTabs } from "@/components/progress-tabs";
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
      <PageHeader title="Postępy" description="Dwa pomiary obok siebie — waga, obwody i zdjęcia." />
      <ProgressTabs />
      <BodyTabs />

      <section className="panel p-5 sm:p-7">
        <BodyCompare entries={rows.map(toBodyEntry)} photos={photos.map(toBodyPhoto)} />
      </section>
    </div>
  );
}
