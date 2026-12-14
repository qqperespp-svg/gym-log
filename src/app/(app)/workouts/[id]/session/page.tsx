import Link from "next/link";
import { and, asc, eq } from "drizzle-orm";
import { ArrowLeft, CalendarDays, Edit3 } from "lucide-react";
import { notFound } from "next/navigation";
import {
  addSessionSetAction,
  removeSessionSetAction,
  addSessionExerciseAction,
  replaceSessionExerciseAction,
  reorderSessionExercisesAction,
  autosaveSessionAction,
  saveWorkoutSessionAction,
} from "@/actions/workouts";
import { WorkoutSession } from "@/components/workout-session";
import { PlanAgainButton } from "@/components/plan-again-button";
import { db } from "@/db";
import { exerciseDefinitions, exercises, exerciseSets, workouts } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { isFlagOn } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function WorkoutSessionPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requireUser();
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const [workout] = await db
    .select()
    .from(workouts)
    .where(and(eq(workouts.id, id), eq(workouts.userId, user.id)))
    .limit(1);
  if (!workout) notFound();
  const rows = await db
    .select({
      exerciseId: exercises.id,
      name: exercises.name,
      restSeconds: exercises.restSeconds,
      grp: exercises.grp,
      notes: exercises.notes,
      position: exercises.position,
      setupPhoto: exerciseDefinitions.setupPhoto,
      setId: exerciseSets.id,
      setNumber: exerciseSets.setNumber,
      reps: exerciseSets.reps,
      weight: exerciseSets.weight,
      rir: exerciseSets.rir,
      note: exerciseSets.note,
      completed: exerciseSets.completed,
      isExtra: exerciseSets.isExtra,
    })
    .from(exercises)
    .leftJoin(exerciseSets, eq(exerciseSets.exerciseId, exercises.id))
    .leftJoin(exerciseDefinitions, eq(exerciseDefinitions.id, exercises.exerciseDefinitionId))
    .where(and(eq(exercises.workoutId, id), eq(exercises.skippedInSession, 0)))
    .orderBy(asc(exercises.position), asc(exerciseSets.setNumber));
  const items = Array.from(
    rows
      .reduce((map, row) => {
        const current = map.get(row.exerciseId) ?? {
          id: row.exerciseId,
          name: row.name,
          restSeconds: row.restSeconds,
          grp: row.grp ?? null,
          notes: row.notes ?? "",
          position: row.position,
          setupPhoto: row.setupPhoto ?? null,
          sets: [] as Array<{
            id: number;
            setNumber: number;
            reps: number;
            weight: number;
            rir: number | null;
            note: string | null;
            completed: boolean;
            isExtra: boolean;
          }>,
        };
        if (row.setId) {
          current.sets.push({
            id: row.setId,
            setNumber: row.setNumber ?? current.sets.length + 1,
            reps: row.reps ?? 0,
            weight: row.weight ?? 0,
            rir: row.rir,
            note: row.note,
            completed: isFlagOn(row.completed),
            isExtra: isFlagOn(row.isExtra),
          });
        }
        map.set(row.exerciseId, current);
        return map;
      }, new Map<number, { id: number; name: string; restSeconds: number; grp: string | null; notes: string; position: number; setupPhoto: string | null; sets: Array<{ id: number; setNumber: number; reps: number; weight: number; rir: number | null; note: string | null; completed: boolean; isExtra: boolean }> }>())
      .values(),
  ).sort((a, b) => a.position - b.position);
  return (
    <div className="space-y-7">
      <header>
        <Link
          href="/dashboard"
          className="mb-5 inline-flex items-center gap-2 text-sm text-slate-500 hover:text-white"
        >
          <ArrowLeft size={16} /> Dashboard
        </Link>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="eyebrow">Tryb treningu</p>
            <h1 className="page-title">{workout.title}</h1>
            <p className="mt-2 flex items-center gap-2 text-sm text-slate-500">
              <CalendarDays size={15} />{" "}
              {workout.date.toLocaleDateString("pl-PL", {
                weekday: "long",
                day: "numeric",
                month: "long",
              })}
            </p>
          </div>
          <div className="flex flex-wrap gap-2 self-start">
            <PlanAgainButton workoutId={id} variant={workout.status === "completed" ? "primary" : "secondary"} />
            <Link href={`/workouts/${id}/edit`} className="button-secondary">
              <Edit3 size={17} /> Edytuj plan
            </Link>
          </div>
        </div>
      </header>
      <WorkoutSession
        key={id}
        action={saveWorkoutSessionAction.bind(null, id)}
        autosave={autosaveSessionAction.bind(null, id)}
        addSet={addSessionSetAction.bind(null, id)}
        removeSet={removeSessionSetAction.bind(null, id)}
        addExercise={addSessionExerciseAction.bind(null, id)}
        replaceExercise={replaceSessionExerciseAction.bind(null, id)}
        reorderExercises={reorderSessionExercisesAction.bind(null, id)}
        workoutId={id}
        initial={items}
        initialWorkoutNotes={workout.notes ?? ""}
      />
    </div>
  );
}
