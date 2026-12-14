import Link from "next/link";
import { asc, eq } from "drizzle-orm";
import { ArrowLeft } from "lucide-react";
import { db } from "@/db";
import { dietGoals, dietLogs, dietVacations, exercises, exerciseSets, workouts } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { listBodyMeasurements, listProgressPhotos } from "@/lib/body-guard";
import { BODY_METRICS, dayKey, formatMetric } from "@/lib/body-metrics";
import {
  formatMacro,
  isVacationDay,
  kcalFromGoal,
  parseMealNames,
  vacationsOverlapping,
  weekdayOf,
} from "@/lib/diet";
import { PrintButton } from "@/components/print-button";
import { PrintVacationSection } from "@/components/print-vacation";

export const dynamic = "force-dynamic";

type SetView = { setNumber: number; reps: number; weight: number; note: string | null };
type ExerciseView = { id: number; name: string; notes: string | null; sets: SetView[] };
type WorkoutView = {
  id: number;
  title: string;
  notes: string | null;
  durationMinutes: number;
  exercises: ExerciseView[];
};
type MealView = {
  id: number;
  mealNumber: number | null;
  kcal: number;
  protein: number;
  fat: number;
  carbs: number;
  note: string | null;
};
type MeasureView = {
  id: number;
  weightKg: number | null;
  heightCm: number | null;
  chestCm: number | null;
  waistCm: number | null;
  hipCm: number | null;
  thighCm: number | null;
  bicepsCm: number | null;
  calfCm: number | null;
};
type PhotoView = { id: number; photo: string; note: string | null };
type DayBundle = {
  key: string;
  date: Date;
  vacation: boolean;
  workouts: WorkoutView[];
  meals: MealView[];
  measurements: MeasureView[];
  photos: PhotoView[];
};

function formatDayHeading(date: Date): string {
  return date.toLocaleDateString("pl-PL", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
}

export default async function CombinedReportPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string }>;
}) {
  const user = await requireUser();
  const q = await searchParams;
  const from = q.from ? new Date(`${q.from}T00:00:00`) : null;
  const to = q.to ? new Date(`${q.to}T23:59:59`) : null;
  const inPeriod = (date: Date) => (!from || date >= from) && (!to || date <= to);

  const [workoutRows, goals, logs, measurements, photos, vacationRows] = await Promise.all([
    db
      .select({
        id: workouts.id,
        title: workouts.title,
        date: workouts.date,
        status: workouts.status,
        notes: workouts.notes,
        durationMinutes: workouts.durationMinutes,
        exerciseId: exercises.id,
        exercise: exercises.name,
        exerciseNotes: exercises.notes,
        exercisePosition: exercises.position,
        setNumber: exerciseSets.setNumber,
        reps: exerciseSets.reps,
        weight: exerciseSets.weight,
        setNote: exerciseSets.note,
      })
      .from(workouts)
      .leftJoin(exercises, eq(exercises.workoutId, workouts.id))
      .leftJoin(exerciseSets, eq(exerciseSets.exerciseId, exercises.id))
      .where(eq(workouts.userId, user.id))
      .orderBy(asc(workouts.date), asc(exercises.position), asc(exerciseSets.setNumber)),
    db.select().from(dietGoals).where(eq(dietGoals.userId, user.id)),
    db.select().from(dietLogs).where(eq(dietLogs.userId, user.id)).orderBy(asc(dietLogs.date), asc(dietLogs.id)),
    listBodyMeasurements(user.id, "asc"),
    listProgressPhotos(user.id, "asc"),
    db.select().from(dietVacations).where(eq(dietVacations.userId, user.id)),
  ]);

  const goalByWeekday = new Map(goals.map((g) => [g.weekday, g]));
  const days = new Map<string, DayBundle>();

  function day(date: Date): DayBundle {
    const key = dayKey(date);
    const current = days.get(key);
    if (current) return current;
    const next: DayBundle = {
      key,
      date: new Date(date.getFullYear(), date.getMonth(), date.getDate()),
      vacation: isVacationDay(date, vacationRows),
      workouts: [],
      meals: [],
      measurements: [],
      photos: [],
    };
    days.set(key, next);
    return next;
  }

  for (const row of workoutRows) {
    if (row.status !== "completed" || !inPeriod(row.date)) continue;
    const bundle = day(row.date);
    let workout = bundle.workouts.find((item) => item.id === row.id);
    if (!workout) {
      workout = {
        id: row.id,
        title: row.title,
        notes: row.notes,
        durationMinutes: row.durationMinutes,
        exercises: [],
      };
      bundle.workouts.push(workout);
    }
    if (row.exerciseId == null || !row.exercise) continue;
    let exercise = workout.exercises.find((item) => item.id === row.exerciseId);
    if (!exercise) {
      exercise = { id: row.exerciseId, name: row.exercise, notes: row.exerciseNotes, sets: [] };
      workout.exercises.push(exercise);
    }
    if (row.setNumber == null) continue;
    if (exercise.sets.some((set) => set.setNumber === row.setNumber)) continue;
    exercise.sets.push({
      setNumber: row.setNumber,
      reps: row.reps ?? 0,
      weight: row.weight ?? 0,
      note: row.setNote,
    });
  }

  for (const log of logs) {
    if (!inPeriod(log.date)) continue;
    day(log.date).meals.push({
      id: log.id,
      mealNumber: log.mealNumber,
      kcal: log.kcal,
      protein: log.protein,
      fat: log.fat,
      carbs: log.carbs,
      note: log.note,
    });
  }

  for (const row of measurements) {
    if (!inPeriod(row.date)) continue;
    day(row.date).measurements.push({
      id: row.id,
      weightKg: row.weightKg,
      heightCm: row.heightCm,
      chestCm: row.chestCm,
      waistCm: row.waistCm,
      hipCm: row.hipCm,
      thighCm: row.thighCm,
      bicepsCm: row.bicepsCm,
      calfCm: row.calfCm,
    });
  }

  for (const row of photos) {
    if (!inPeriod(row.date) || !row.photo) continue;
    day(row.date).photos.push({ id: row.id, photo: row.photo, note: row.note });
  }

  const entries = Array.from(days.values()).sort((a, b) => a.date.getTime() - b.date.getTime());
  const reportFrom = from;
  const reportTo = to ?? new Date();
  const reportVacations = vacationsOverlapping(vacationRows, reportFrom, reportTo);

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="print-hide flex items-center justify-between">
        <Link href="/raporty" className="inline-flex items-center gap-2 text-sm text-slate-500 hover:text-white">
          <ArrowLeft size={16} /> Wróć do raportów
        </Link>
        <PrintButton label="Drukuj / Zapisz PDF" />
      </div>

      <div className="panel p-6">
        <p className="eyebrow">Raport zbiorczy</p>
        <h1 className="text-2xl font-black text-white">Dzień po dniu</h1>
        <p className="mt-2 text-xs text-slate-500">
          {from ? from.toLocaleDateString("pl-PL") : "Początek"} – {to ? to.toLocaleDateString("pl-PL") : "Dzisiaj"} ·
          trening, Micha i ciało z tej samej daty · GYMRAT
        </p>
        <form className="print-hide mt-4 flex flex-wrap gap-2">
          <input className="input" type="date" name="from" defaultValue={q.from} />
          <input className="input" type="date" name="to" defaultValue={q.to} />
          <button className="button-secondary" type="submit">
            Filtruj okres
          </button>
        </form>
      </div>

      <div className="grid gap-3 sm:grid-cols-4">
        <SummaryTile label="Dni z danymi" value={String(entries.length)} />
        <SummaryTile label="Treningi" value={String(entries.reduce((n, d) => n + d.workouts.length, 0))} />
        <SummaryTile label="Wpisy posiłków" value={String(entries.reduce((n, d) => n + d.meals.length, 0))} />
        <SummaryTile label="Pomiary" value={String(entries.reduce((n, d) => n + d.measurements.length, 0))} />
      </div>

      <PrintVacationSection vacations={reportVacations} />

      {entries.length ? (
        entries.map((entry) => (
          <DaySection key={entry.key} entry={entry} goalByWeekday={goalByWeekday} />
        ))
      ) : (
        <section className="panel p-6">
          <p className="text-sm text-slate-500">Brak treningów, posiłków, pomiarów i zdjęć w wybranym okresie.</p>
        </section>
      )}
    </div>
  );
}

function SummaryTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="panel p-4">
      <p className="text-[10px] font-black uppercase tracking-wider text-slate-500">{label}</p>
      <p className="mt-1 text-xl font-black text-white">{value}</p>
    </div>
  );
}

function DaySection({
  entry,
  goalByWeekday,
}: {
  entry: DayBundle;
  goalByWeekday: Map<number, { mealNames: string | null; meals: number; protein: number; fat: number; carbs: number }>;
}) {
  const goal = goalByWeekday.get(weekdayOf(entry.date));
  const names = parseMealNames(goal?.mealNames ?? null, goal?.meals ?? 10);
  const mealSum = entry.meals.reduce(
    (acc, meal) => ({
      kcal: acc.kcal + (meal.kcal ?? 0),
      protein: acc.protein + (meal.protein ?? 0),
      fat: acc.fat + (meal.fat ?? 0),
      carbs: acc.carbs + (meal.carbs ?? 0),
    }),
    { kcal: 0, protein: 0, fat: 0, carbs: 0 },
  );
  const bits = [
    entry.workouts.length ? `${entry.workouts.length} trening` : null,
    entry.meals.length ? `${entry.meals.length} ${entry.meals.length === 1 ? "posiłek" : "wpisów posiłków"}` : null,
    entry.meals.length ? `${mealSum.kcal.toLocaleString("pl-PL")} kcal` : null,
    entry.measurements.length ? "pomiar" : null,
    entry.photos.length ? `${entry.photos.length} ${entry.photos.length === 1 ? "zdjęcie" : "zdjęcia"}` : null,
  ].filter(Boolean);

  return (
    <section className="panel break-inside-avoid space-y-5 p-6">
      <header>
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-lg font-black capitalize text-white">{formatDayHeading(entry.date)}</h2>
          {entry.vacation ? (
            <span className="rounded-full bg-amber-400/15 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-amber-200">
              Urlop
            </span>
          ) : null}
        </div>
        {bits.length ? <p className="mt-1 text-xs text-slate-500">{bits.join(" · ")}</p> : null}
      </header>

      {entry.workouts.length ? (
        <div className="space-y-3">
          <h3 className="text-[10px] font-black uppercase tracking-wider text-slate-500">Trening</h3>
          {entry.workouts.map((workout) => (
            <div key={workout.id} className="rounded-xl border border-white/[.08] bg-black/15 p-4">
              <p className="font-extrabold text-white">{workout.title}</p>
              <p className="mt-0.5 text-xs text-slate-500">
                {workout.durationMinutes} min
                {workout.notes ? ` · ${workout.notes}` : ""}
              </p>
              {workout.exercises.length ? (
                <table className="mt-3 w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-white/[.08] text-[10px] uppercase tracking-wider text-slate-500">
                      <th className="py-1.5">Ćwiczenie</th>
                      <th className="py-1.5">Seria</th>
                      <th className="py-1.5">Powt.</th>
                      <th className="py-1.5">Ciężar</th>
                      <th className="py-1.5">Notatka</th>
                    </tr>
                  </thead>
                  <tbody>
                    {workout.exercises.flatMap((exercise) =>
                      (exercise.sets.length ? exercise.sets : [{ setNumber: 0, reps: 0, weight: 0, note: null }]).map(
                        (set, index) => (
                          <tr key={`${exercise.id}-${set.setNumber}-${index}`} className="border-b border-white/[.04]">
                            <td className="py-1.5 font-semibold text-white">
                              {index === 0 ? (
                                <>
                                  {exercise.name}
                                  {exercise.notes ? (
                                    <span className="mt-0.5 block text-[11px] font-normal text-slate-500">{exercise.notes}</span>
                                  ) : null}
                                </>
                              ) : (
                                ""
                              )}
                            </td>
                            <td className="py-1.5">{set.setNumber || "—"}</td>
                            <td className="py-1.5">{set.reps || "—"}</td>
                            <td className="py-1.5">{set.weight ? `${set.weight} kg` : "—"}</td>
                            <td className="py-1.5 text-slate-500">{set.note ?? "—"}</td>
                          </tr>
                        ),
                      ),
                    )}
                  </tbody>
                </table>
              ) : (
                <p className="mt-2 text-sm text-slate-500">Brak ćwiczeń w tym treningu.</p>
              )}
            </div>
          ))}
        </div>
      ) : null}

      {entry.meals.length ? (
        <div>
          <h3 className="text-[10px] font-black uppercase tracking-wider text-slate-500">Micha</h3>
          <table className="mt-2 w-full text-left text-sm">
            <thead>
              <tr className="border-b border-white/[.08] text-[10px] uppercase tracking-wider text-slate-500">
                <th className="py-1.5">Posiłek</th>
                <th className="py-1.5">kcal</th>
                <th className="py-1.5">T / W / B</th>
                <th className="py-1.5">Notatka</th>
              </tr>
            </thead>
            <tbody>
              {entry.meals.map((meal) => {
                const label = meal.mealNumber
                  ? `${meal.mealNumber}. ${names[meal.mealNumber - 1] ?? ""}`.trim()
                  : "—";
                return (
                  <tr key={meal.id} className="border-b border-white/[.04]">
                    <td className="py-1.5 font-semibold text-white">{label}</td>
                    <td className="py-1.5">{meal.kcal.toLocaleString("pl-PL")}</td>
                    <td className="py-1.5">
                      {formatMacro(meal.fat)} / {formatMacro(meal.carbs)} / {formatMacro(meal.protein)}
                    </td>
                    <td className="py-1.5 text-slate-500">{meal.note ?? "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="mt-2 text-xs text-slate-400">
            Suma dnia: {mealSum.kcal.toLocaleString("pl-PL")} kcal
            {goal ? ` / ${kcalFromGoal(goal).toLocaleString("pl-PL")} kcal celu` : ""}
            {" · "}T {formatMacro(mealSum.fat)} / W {formatMacro(mealSum.carbs)} / B {formatMacro(mealSum.protein)} g
            {entry.vacation ? " · poza podsumowaniem urlopu" : ""}
          </p>
        </div>
      ) : null}

      {entry.measurements.length ? (
        <div>
          <h3 className="text-[10px] font-black uppercase tracking-wider text-slate-500">Ciało</h3>
          <div className="mt-2 space-y-3">
            {entry.measurements.map((row) => (
              <div key={row.id} className="grid gap-2 sm:grid-cols-4">
                {BODY_METRICS.map((metric) => (
                  <p key={metric.key} className="text-sm text-slate-300">
                    <span className="text-[10px] font-black uppercase tracking-wider text-slate-500">{metric.label}</span>
                    <br />
                    <b className="text-white">{formatMetric(row[metric.key], metric.unit)}</b>
                  </p>
                ))}
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {entry.photos.length ? (
        <div>
          <h3 className="text-[10px] font-black uppercase tracking-wider text-slate-500">Zdjęcia</h3>
          <div className="mt-2 grid gap-3 sm:grid-cols-2">
            {entry.photos.map((photo) => (
              <figure key={photo.id} className="overflow-hidden rounded-xl border border-white/[.08]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={photo.photo} alt={`Zdjęcie z ${formatDayHeading(entry.date)}`} className="max-h-80 w-full object-contain bg-black/20" />
                {photo.note ? <figcaption className="px-3 py-2 text-[11px] text-slate-500">{photo.note}</figcaption> : null}
              </figure>
            ))}
          </div>
        </div>
      ) : null}
    </section>
  );
}
