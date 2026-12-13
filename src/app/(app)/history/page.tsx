import Link from "next/link";
import { asc, desc, eq } from "drizzle-orm";
import { ArrowUpRight, BarChart3, CalendarDays, Dumbbell, Medal } from "lucide-react";
import { db } from "@/db";
import { exercises, exerciseSets, workouts } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { ExerciseProgressTile } from "@/components/exercise-progress-tile";
import { PlanAgainButton } from "@/components/plan-again-button";
import { isFlagOn } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function HistoryPage() {
  const user = await requireUser();
  const rows = await db
    .select({
      id: workouts.id,
      title: workouts.title,
      date: workouts.date,
      duration: workouts.durationMinutes,
      status: workouts.status,
      exerciseId: exercises.id,
      exerciseName: exercises.name,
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
      date: Date;
      duration: number;
      status: string;
      exerciseIds: Set<number>;
      sets: number;
      volume: number;
      best: number;
    }
  >();
  for (const row of rows) {
    const item = grouped.get(row.id) ?? {
      id: row.id,
      title: row.title,
      date: row.date,
      duration: row.duration,
      status: row.status,
      exerciseIds: new Set<number>(),
      sets: 0,
      volume: 0,
      best: 0,
    };
    if (row.exerciseId) item.exerciseIds.add(row.exerciseId);
    if (row.setId) {
      const done = isFlagOn(row.completed);
      item.sets += 1;
      if (done || item.status === "completed") {
        item.volume += (row.reps ?? 0) * (row.weight ?? 0);
        item.best = Math.max(item.best, row.weight ?? 0);
      }
    }
    grouped.set(row.id, item);
  }
  const sessions = Array.from(grouped.values()).filter((item) => item.status === "completed");
  const completedRows = rows.filter((row) => row.status === "completed");
  const chartData = sessions.slice(0, 8).reverse();
  const maxVolume = Math.max(...chartData.map((item) => item.volume), 1);
  const totalVolume = sessions.reduce((sum, item) => sum + item.volume, 0);
  const totalMinutes = sessions.reduce((sum, item) => sum + item.duration, 0);
  // Progres per-ćwiczenie: liczba serii + objętość/maksymalny ciężar w każdym treningu.
  const totalSetsMap = new Map<string, { id: number; name: string; totalSets: number }>();
  const exerciseNames = new Map<number, string>();
  for (const row of completedRows) {
    if (row.exerciseId) {
      const name = row.exerciseName ?? "Brak nazwy";
      exerciseNames.set(row.exerciseId, name);
      const key = name.trim().toLocaleLowerCase("pl-PL");
      const current = totalSetsMap.get(key) ?? { id: totalSetsMap.size + 1, name, totalSets: 0 };
      current.totalSets += row.setId ? 1 : 0;
      totalSetsMap.set(key, current);
    }
  }
  const exercisesData = Array.from(totalSetsMap.values());
  const workoutsData = new Map<number, Map<number, { volume: number; maxWeight: number }>>();
  for (const row of completedRows) {
    if (!row.exerciseId || !row.setId) continue;
    const wMap = workoutsData.get(row.id) ?? new Map<number, { volume: number; maxWeight: number }>();
    const eData = wMap.get(row.exerciseId) ?? { volume: 0, maxWeight: 0 };
    if (isFlagOn(row.completed) || row.status === "completed") {
      eData.volume += (row.reps ?? 0) * (row.weight ?? 0);
      eData.maxWeight = Math.max(eData.maxWeight, row.weight ?? 0);
    }
    wMap.set(row.exerciseId, eData);
    workoutsData.set(row.id, wMap);
  }
  const workoutsProgress = Array.from(workoutsData.entries()).map(([workoutId, eMap]) => {
    const session = grouped.get(workoutId);
    return {
      id: workoutId,
      date: session ? session.date : new Date(),
      exerciseIds: Array.from(eMap.keys()),
      exercises: Array.from(eMap.entries()).map(([exerciseId, data]) => ({
        exerciseId,
        name: exerciseNames.get(exerciseId) ?? "Brak nazwy",
        volume: data.volume,
        maxWeight: data.maxWeight,
      })),
    };
  });
  return (
    <div className="space-y-7">
      <header>
        <p className="eyebrow">Liczby nie kłamią</p>
        <h1 className="page-title">Historia i progres</h1>
        <p className="mt-2 text-sm text-slate-500">Wyniki liczone z każdej wykonanej serii.</p>
      </header>
      <section className="grid gap-4 sm:grid-cols-3">
        {[
          { icon: Dumbbell, label: "Ukończone sesje", value: sessions.length.toString() },
          { icon: BarChart3, label: "Łączna objętość", value: `${totalVolume.toLocaleString("pl-PL")} kg` },
          { icon: Medal, label: "Czas pod sztangą", value: `${Math.round(totalMinutes / 60)} godz.` },
        ].map(({ icon: Icon, label, value }) => (
          <article key={label} className="stat-card">
            <span className="stat-icon stat-lime">
              <Icon size={21} />
            </span>
            <div>
              <p className="text-xs font-semibold text-slate-500">{label}</p>
              <strong className="mt-1 block text-xl font-black text-white">{value}</strong>
            </div>
          </article>
        ))}
      </section>
      <section className="panel p-5 sm:p-7">
        <div className="mb-7">
          <h2 className="font-extrabold text-white">Objętość ostatnich sesji</h2>
          <p className="mt-1 text-xs text-slate-500">
            Suma: powtórzenia × ciężar w wykonanych seriach
          </p>
        </div>
        {chartData.length ? (
          <div className="flex h-52 items-end gap-2 sm:gap-4">
            {chartData.map((item) => (
              <div key={item.id} className="group flex h-full min-w-0 flex-1 flex-col justify-end">
                <div
                  className="relative mx-auto w-full max-w-16 rounded-t-lg bg-gradient-to-t from-lime-600 to-lime-300"
                  style={{ height: `${Math.max(8, Math.round((item.volume / maxVolume) * 100))}%` }}
                >
                  <span className="absolute -top-7 left-1/2 hidden -translate-x-1/2 whitespace-nowrap text-[10px] font-bold text-white group-hover:block">
                    {item.volume.toLocaleString("pl-PL", { maximumFractionDigits: 1 })} kg
                  </span>
                </div>
                <p className="mt-3 truncate text-center text-[10px] text-slate-600">
                  {item.date.toLocaleDateString("pl-PL", { day: "2-digit", month: "2-digit" })}
                </p>
              </div>
            ))}
          </div>
        ) : (
          <div className="empty-state border-0">
            <h3>Brak danych</h3>
            <p>Ukończ pierwszy trening.</p>
          </div>
        )}
      </section>
      {exercisesData.length > 0 && (
        <section className="panel p-5 sm:p-7">
          <h2 className="mb-3 font-extrabold text-white">Historia ćwiczeń — progres</h2>
          <ExerciseProgressTile
            exercises={exercisesData}
            workouts={workoutsProgress.map((w) => {
              const session = grouped.get(w.id);
              return {
                id: w.id,
                date: new Date(w.date),
                volume: session?.volume ?? 0,
                maxWeight: session?.best ?? 0,
                exerciseIds: w.exerciseIds,
                exercises: w.exercises,
              };
            })}
          />
        </section>
      )}
      <section className="panel overflow-hidden">
        <div className="border-b border-white/[.06] p-5 sm:px-6">
          <h2 className="font-extrabold text-white">Dziennik sesji</h2>
        </div>
        {sessions.length ? (
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Trening</th>
                  <th>Data</th>
                  <th>Ćwiczenia</th>
                  <th>Serie</th>
                  <th>Objętość</th>
                  <th>Top ciężar</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {sessions.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <b className="text-white">{item.title}</b>
                    </td>
                    <td>
                      <span className="inline-flex items-center gap-2">
                        <CalendarDays size={14} />
                        {item.date.toLocaleDateString("pl-PL")}
                      </span>
                    </td>
                    <td>{item.exerciseIds.size}</td>
                    <td>{item.sets}</td>
                    <td>
                      <b className="text-slate-300">
                        {item.volume.toLocaleString("pl-PL", { maximumFractionDigits: 1 })} kg
                      </b>
                    </td>
                    <td>{item.best.toLocaleString("pl-PL", { maximumFractionDigits: 1 })} kg</td>
                    <td>
                      <div className="flex items-center justify-end gap-2">
                        <PlanAgainButton workoutId={item.id} variant="compact" />
                        <Link href={`/workouts/${item.id}/session`} className="icon-button" aria-label="Otwórz trening">
                          <ArrowUpRight size={16} />
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty-state border-0">
            <h3>Historia jest pusta</h3>
            <p>Ukończone treningi pojawią się tutaj.</p>
          </div>
        )}
      </section>
    </div>
  );
}
