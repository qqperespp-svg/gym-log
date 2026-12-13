import Link from "next/link";
import { asc, eq } from "drizzle-orm";
import { Plus } from "lucide-react";
import { ProgramList } from "@/components/program-list";
import { PageHeader } from "@/components/page-header";
import { TrainingTabs } from "@/components/training-tabs";
import { db } from "@/db";
import { programExercises, workoutPrograms } from "@/db/schema";
import { requireUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function ProgramsPage() {
  const user = await requireUser();
  const rows = await db
    .select({
      id: workoutPrograms.id,
      name: workoutPrograms.name,
      description: workoutPrograms.description,
      exerciseId: programExercises.id,
      targetSets: programExercises.targetSets,
    })
    .from(workoutPrograms)
    .leftJoin(programExercises, eq(programExercises.programId, workoutPrograms.id))
    .where(eq(workoutPrograms.userId, user.id))
    .orderBy(asc(workoutPrograms.name), asc(programExercises.position));
  const programs = Array.from(
    rows
      .reduce((map, row) => {
        const current = map.get(row.id) ?? {
          id: row.id,
          name: row.name,
          description: row.description ?? "",
          exerciseCount: 0,
          totalSets: 0,
        };
        if (row.exerciseId) {
          current.exerciseCount += 1;
          current.totalSets += row.targetSets ?? 0;
        }
        map.set(row.id, current);
        return map;
      }, new Map<number, { id: number; name: string; description: string; exerciseCount: number; totalSets: number }>())
      .values(),
  );

  return (
    <div className="space-y-7">
      <PageHeader
        title="Trening"
        description="Gotowe zestawy ćwiczeń — wystawiasz z nich sesję w kilka sekund."
        action={
          <Link href="/programs/new" className="button-primary">
            <Plus size={18} /> Nowy program
          </Link>
        }
      />
      <TrainingTabs />
      <ProgramList programs={programs} />
    </div>
  );
}
