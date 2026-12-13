"use client";

import { useMemo, useState } from "react";
import { Search, Trophy } from "lucide-react";

type ExerciseProgressProps = {
  exercises: Array<{ id: number; name: string; totalSets: number }>;
  workouts: Array<{
    id: number;
    date: Date;
    volume: number;
    maxWeight: number;
    exerciseIds: number[];
    exercises: Array<{ exerciseId: number; name: string; volume: number; maxWeight: number }>;
  }>;
};

function fmtKg(n: number): string {
  const v = Math.round((n + Number.EPSILON) * 10) / 10;
  return v.toLocaleString("pl-PL", { maximumFractionDigits: 1, minimumFractionDigits: 0 });
}

export function ExerciseProgressTile({ exercises, workouts }: ExerciseProgressProps) {
  const [selected, setSelected] = useState<number | null>(exercises[0]?.id ?? null);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<"frequent" | "recent" | "az">("frequent");
  const selectedName = exercises.find((e) => e.id === selected)?.name ?? "—";

  const lastPerformed = useMemo(() => {
    const map = new Map<string, number>();
    for (const workout of workouts) {
      const at = new Date(workout.date).getTime() || 0;
      for (const item of workout.exercises) {
        const key = item.name.trim().toLocaleLowerCase("pl-PL");
        map.set(key, Math.max(map.get(key) ?? 0, at));
      }
    }
    return map;
  }, [workouts]);

  const filtered = useMemo(() => {
    const q = query.trim().toLocaleLowerCase("pl-PL");
    const rows = exercises.filter((e) => !q || e.name.toLocaleLowerCase("pl-PL").includes(q));
    const keyOf = (name: string) => name.trim().toLocaleLowerCase("pl-PL");
    return [...rows].sort((a, b) => {
      if (sort === "az") return a.name.localeCompare(b.name, "pl");
      if (sort === "recent") {
        return (lastPerformed.get(keyOf(b.name)) ?? 0) - (lastPerformed.get(keyOf(a.name)) ?? 0) || a.name.localeCompare(b.name, "pl");
      }
      return b.totalSets - a.totalSets || a.name.localeCompare(b.name, "pl");
    });
  }, [exercises, query, sort, lastPerformed]);

  const points = workouts
    .flatMap((w) => {
      if (selected === null) return [];
      const selectedExercise = exercises.find((item) => item.id === selected);
      const exercise = w.exercises.find((item) => item.name === selectedExercise?.name);
      return exercise ? [{ ...w, volume: exercise.volume, maxWeight: exercise.maxWeight }] : [];
    })
    .sort((a, b) => a.date.getTime() - b.date.getTime())
    .slice(-8);
  const maxVolume = Math.max(...points.map((p) => p.volume), 1);
  const maxWeight = Math.max(...points.map((p) => p.maxWeight), 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-extrabold text-white">Historia ćwiczeń — objętość i ciężar</h2>
        <span className="rounded-full bg-white/[.04] px-3 py-1 text-xs font-bold text-slate-400 ring-1 ring-white/10">
          {exercises.length} ćwiczeń z historią
        </span>
      </div>

      <div className="rounded-2xl border border-white/[.06] bg-black/15 p-4" data-tour="strength-picker">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-black uppercase tracking-wider text-slate-500">Wybierz ćwiczenie</p>
          <div className="flex gap-1">
            {(
              [
                ["frequent", "Częste"],
                ["recent", "Ostatnie"],
                ["az", "A–Z"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setSort(id)}
                className={`min-h-9 rounded-full px-3 py-1.5 text-[11px] font-black uppercase tracking-wider ring-1 ${
                  sort === id ? "bg-white/10 text-white ring-white/20" : "text-slate-500 ring-transparent hover:text-slate-300"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <label className="relative mb-3 block">
          <Search size={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
          <input
            className="input pl-11"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Szukaj, np. smith, przysiad…"
            aria-label="Szukaj ćwiczenia"
          />
        </label>
        <div className="max-h-56 space-y-1 overflow-y-auto overscroll-contain pr-1">
          {filtered.length ? (
            filtered.map((e) => (
              <button
                key={e.id}
                type="button"
                onClick={() => setSelected(e.id)}
                className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left text-sm font-bold transition ${
                  selected === e.id
                    ? "bg-lime-400 text-slate-950"
                    : "text-slate-300 hover:bg-white/[.06] hover:text-white"
                }`}
              >
                <span className="min-w-0 truncate">{e.name}</span>
                <span className={`shrink-0 text-[10px] font-black ${selected === e.id ? "text-slate-700" : "text-slate-500"}`}>
                  {e.totalSets} serii
                </span>
              </button>
            ))
          ) : (
            <p className="px-2 py-6 text-center text-sm text-slate-500">Brak ćwiczeń dla „{query}”.</p>
          )}
        </div>
      </div>

      <div className="panel p-5 sm:p-7">
        <div className="mb-4 flex items-center justify-between gap-2">
          <div>
            <h3 className="font-extrabold text-white">{selectedName}</h3>
            <p className="mt-0.5 text-xs text-slate-500">Objętość (kg) i maksymalny ciężar (kg) z treningu na trening</p>
          </div>
          <span className="text-xs text-slate-500">Ostatnie {points.length} treningów</span>
        </div>

        {points.length < 2 ? (
          <p className="rounded-xl border border-white/[.06] bg-black/15 p-6 text-center text-sm text-slate-500">
            Potrzebne co najmniej 2 treningi z tym ćwiczeniem, aby pokazać wykres.
          </p>
        ) : (
          <>
            <div className="overflow-x-auto">
              <div className="flex h-64 min-w-[20rem] items-end gap-2 sm:gap-3">
                {points.map((p) => {
                  const volH = Math.max(10, Math.round((p.volume / maxVolume) * 100));
                  const weightH = Math.max(8, Math.round((p.maxWeight / Math.max(maxWeight, 1)) * 100));
                  return (
                    <div key={p.id} className="flex h-full min-w-[3.5rem] flex-1 flex-col items-center">
                      <span className="mb-1 text-center text-[10px] font-extrabold leading-tight text-lime-300">
                        {fmtKg(p.volume)}
                      </span>
                      <div className="relative flex w-full max-w-14 flex-1 items-end justify-center">
                        <div
                          className="w-[70%] rounded-t-lg bg-gradient-to-t from-lime-600 to-lime-300"
                          style={{ height: `${volH}%` }}
                        />
                        <span
                          className="absolute left-1/2 size-2.5 -translate-x-1/2 rounded-full bg-[#f472b6] ring-2 ring-[#0b0f14]"
                          style={{ bottom: `calc(${weightH}% - 5px)` }}
                          title={`Max ${fmtKg(p.maxWeight)} kg`}
                        />
                      </div>
                      <span className="mt-1.5 text-center text-[10px] font-extrabold text-pink-300">{fmtKg(p.maxWeight)}</span>
                      <span className="mt-0.5 text-center text-[10px] text-slate-500">
                        {p.date.toLocaleDateString("pl-PL", { day: "numeric", month: "short" })}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
            <div className="mt-4 flex flex-wrap gap-4 text-[11px] text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block h-2 w-2 rounded-full bg-[#a3e635]" /> Objętość (góra, kg)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block h-2 w-2 rounded-full bg-[#f472b6]" /> Max ciężar (dół, kg)
              </span>
              <span className="ml-auto inline-flex items-center gap-1.5">
                <Trophy size={13} className="text-amber-300" /> Max: {fmtKg(maxWeight)} kg
              </span>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
