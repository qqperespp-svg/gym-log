import { asc, eq } from "drizzle-orm";
import { ExerciseLibrary } from "@/components/exercise-library";
import { PageHeader } from "@/components/page-header";
import { TrainingTabs } from "@/components/training-tabs";
import { db } from "@/db";
import { exerciseDefinitions } from "@/db/schema";
import { requireUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function ExercisesPage() {
  const user = await requireUser();
  const items = await db
    .select({
      id: exerciseDefinitions.id,
      name: exerciseDefinitions.name,
      muscleGroup: exerciseDefinitions.muscleGroup,
      equipment: exerciseDefinitions.equipment,
      isCustom: exerciseDefinitions.isCustom,
    })
    .from(exerciseDefinitions)
    .where(eq(exerciseDefinitions.userId, user.id))
    .orderBy(asc(exerciseDefinitions.name));
  return (
    <div className="space-y-7">
      <PageHeader
        title="Trening"
        description="Przeszukuj katalog albo dodawaj własne ruchy. Zdjęcie ustawienia sprzętu jest przy każdym ćwiczeniu."
      />
      <TrainingTabs />
      <ExerciseLibrary exercises={items} />
    </div>
  );
}
