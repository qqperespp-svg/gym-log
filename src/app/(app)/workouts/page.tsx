import Link from "next/link";
import { asc, desc, eq } from "drizzle-orm";
import { Plus } from "lucide-react";
import { WorkoutList } from "@/components/workout-list";
import { PageHeader } from "@/components/page-header";
import { TrainingTabs } from "@/components/training-tabs";
import { db } from "@/db";
import { exercises, exerciseSets, workouts } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { isFlagOn } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function WorkoutsPage() {
  const user = await requireUser();
  const rows = await db
    .select({
      id: workouts.id,
      title: workouts.title,
      date: workouts.date,
      durationMinutes: workouts.durationMinutes,
      status: workouts.status,
      exerciseId: exercises.id,
      plannedSets: exercises.sets,
      setId: exerciseSets.id,
      reps: exerciseSets.reps,
      weight: exerciseSets.weight,
      completed: exerciseSets.completed,
    })
    .from(workouts)
    .leftJoin(exercises, eq(exercises.workoutId, workouts.id))
    .leftJoin(exerciseSets, eq(exerciseSets.exerciseId, exercises.id))
    .where(eq(workouts.userId, user.id))
    .orderBy(desc(workouts.date), asc(exercises.position), asc(exerciseSets.setNumber));
  const grouped = new Map<
    number,
    {
      id: number;
      title: string;
      date: string;
      durationMinutes: number;
      status: string;
      exerciseIds: Set<number>;
      plannedFallback: Map<number, number>;
      totalSets: number;
      volume: number;
    }
  >();
  for (const row of rows) {
    const item = grouped.get(row.id) ?? {
      id: row.id,
      title: row.title,
      date: row.date.toLocaleDateString("pl-PL", { day: "numeric", month: "short", year: "numeric" }),
      durationMinutes: row.durationMinutes,
      status: row.status,
      exerciseIds: new Set<number>(),
      plannedFallback: new Map<number, number>(),
      totalSets: 0,
      volume: 0,
    };
    if (row.exerciseId) {
      item.exerciseIds.add(row.exerciseId);
      if (!item.plannedFallback.has(row.exerciseId)) {
        item.plannedFallback.set(row.exerciseId, row.plannedSets ?? 0);
      }
    }
    if (row.setId) {
      item.totalSets += 1;
      if (isFlagOn(row.completed) || item.status === "completed") {
        item.volume += (row.reps ?? 0) * (row.weight ?? 0);
      }
    }
    grouped.set(row.id, item);
  }
  const items = Array.from(grouped.values()).map(({ exerciseIds, plannedFallback, totalSets, ...item }) => ({
    ...item,
    exerciseCount: exerciseIds.size,
    totalSets: totalSets || Array.from(plannedFallback.values()).reduce((sum, n) => sum + n, 0),
  }));

  return (
    <div className="space-y-7">
      <PageHeader
        title="Trening"
        description="Sesje, programy i biblioteka ćwiczeń w jednym miejscu."
        action={
          <Link href="/workouts/new" className="button-primary">
            <Plus size={18} /> Nowy trening
          </Link>
        }
      />
      <TrainingTabs />
      <WorkoutList workouts={items} />

    </div>
  );
}
