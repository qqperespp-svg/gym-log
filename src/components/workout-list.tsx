"use client";

import Link from "next/link";
import { useOptimistic, useTransition } from "react";
import { CalendarDays, Clock3, Dumbbell, Edit3, Play, Plus, Trash2 } from "lucide-react";
import { deleteWorkoutAction } from "@/actions/workouts";
import { PlanAgainButton } from "@/components/plan-again-button";

type Item = {
  id: number;
  title: string;
  date: string;
  durationMinutes: number;
  status: string;
  exerciseCount: number;
  totalSets: number;
  volume: number;
};

export function WorkoutList({ workouts }: { workouts: Item[] }) {
  const [optimistic, removeOptimistic] = useOptimistic(workouts, (items, id: number) =>
    items.filter((item) => item.id !== id),
  );
  const [, startTransition] = useTransition();
  function remove(id: number) {
    if (!window.confirm("Usunąć ten trening? Tej operacji nie można cofnąć.")) return;
    startTransition(async () => {
      removeOptimistic(id);
      await deleteWorkoutAction(id);
    });
  }
  if (!optimistic.length)
    return (
      <div className="empty-state" data-tour="workout-list">
        <span className="empty-icon">
          <Dumbbell size={30} />
        </span>
        <h3>Jeszcze bez treningów</h3>
        <p>Dodaj pierwszą sesję i zacznij budować historię progresu.</p>
        <Link href="/workouts/new" className="button-primary">
          <Plus size={17} /> Dodaj trening
        </Link>
      </div>
    );
  return (
    <div className="grid min-w-0 gap-3 xl:grid-cols-2" data-tour="workout-list">
      {optimistic.map((item) => {
        const active = item.status !== "completed";
        return (
          <article key={item.id} className="panel min-w-0 max-w-full overflow-hidden p-4">
            <div className="mb-3 flex min-w-0 items-start gap-2.5">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-lime-400/10 text-lime-400">
                <Dumbbell size={18} />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                  <h3 className="max-w-full truncate text-[15px] font-extrabold text-white">{item.title}</h3>
                  <span
                    className={`status ${
                      item.status === "completed"
                        ? "status-done"
                        : item.status === "in_progress"
                          ? "status-progress"
                          : "status-planned"
                    }`}
                  >
                    {item.status === "completed"
                      ? "Ukończony"
                      : item.status === "in_progress"
                        ? "W trakcie"
                        : "Plan"}
                  </span>
                </div>
                <p className="mt-1 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500">
                  <span className="inline-flex items-center gap-1">
                    <CalendarDays size={12} /> {item.date}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Clock3 size={12} /> {item.durationMinutes} min
                  </span>
                </p>
              </div>
              <div className="flex shrink-0">
                <Link href={`/workouts/${item.id}/edit`} className="icon-button" aria-label="Edytuj">
                  <Edit3 size={16} />
                </Link>
                <button onClick={() => remove(item.id)} className="icon-button hover:!text-rose-300" aria-label="Usuń">
                  <Trash2 size={16} />
                </button>
              </div>
            </div>
            <div className="mb-3 grid grid-cols-3 rounded-xl bg-black/20 py-2.5 text-center">
              <div className="min-w-0 px-1">
                <b className="block text-sm text-white">{item.exerciseCount}</b>
                <span className="text-[9px] font-bold uppercase tracking-wider text-slate-600">ćw.</span>
              </div>
              <div className="min-w-0 border-x border-white/[.06] px-1">
                <b className="block text-sm text-white">{item.totalSets}</b>
                <span className="text-[9px] font-bold uppercase tracking-wider text-slate-600">serii</span>
              </div>
              <div className="min-w-0 px-1">
                <b className="block truncate text-sm text-white">
                  {item.volume.toLocaleString("pl-PL", { maximumFractionDigits: 0 })}
                </b>
                <span className="text-[9px] font-bold uppercase tracking-wider text-slate-600">kg</span>
              </div>
            </div>
            <div className="flex min-w-0 flex-col gap-2">
              {active && (
                <Link href={`/workouts/${item.id}/session`} className="button-primary w-full justify-center text-sm">
                  <Play size={16} /> Otwórz trening
                </Link>
              )}
              <PlanAgainButton
                workoutId={item.id}
                variant={active ? "secondary" : "primary"}
                className="w-full min-w-0 text-sm"
              />
            </div>
          </article>
        );
      })}
    </div>
  );
}
