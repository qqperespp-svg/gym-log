"use client";

import Link from "next/link";
import { useActionState, useCallback, useMemo, useRef, useState } from "react";
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronUp,
  Circle,
  CloudUpload,
  Dumbbell,
  LoaderCircle,
  MessageSquare,
  Plus,
  Save,
  Trash2,
  Trophy,
} from "lucide-react";
import { useFormStatus } from "react-dom";
import { ExerciseSetupPhoto } from "@/components/exercise-setup-photo";
import type {
  AddSetResult,
  AutosaveResult,
  RemoveSetResult,
  SessionFormState,
  SessionNotesPayload,
} from "@/actions/workouts";

type SetRow = {
  id: number;
  setNumber: number;
  reps: number;
  weight: number;
  rir: number | null;
  note: string | null;
  completed: boolean;
  isExtra: boolean;
};
type ExerciseRow = {
  id: number;
  name: string;
  restSeconds: number;
  grp: string | null;
  notes: string;
  setupPhoto: string | null;
  sets: SetRow[];
};
type SaveStatus =
  | { status: "idle" }
  | { status: "dirty" }
  | { status: "saving" }
  | { status: "saved"; at: number }
  | { status: "error"; message: string };

function SessionButtons() {
  const { pending } = useFormStatus();
  return (
    <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
      <button name="intent" value="save" disabled={pending} className="button-secondary justify-center">
        {pending ? <LoaderCircle className="animate-spin" size={17} /> : <Save size={17} />} Zapisz postęp
      </button>
      <button name="intent" value="finish" disabled={pending} className="button-primary justify-center">
        {pending ? <LoaderCircle className="animate-spin" size={17} /> : <Trophy size={17} />} Zakończ trening
      </button>
    </div>
  );
}

function AutosaveBadge({ state }: { state: SaveStatus }) {
  if (state.status === "idle") return null;
  const base = "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold";
  if (state.status === "saving")
    return (
      <span className={`${base} bg-white/[.06] text-slate-300`}>
        <LoaderCircle className="animate-spin" size={13} /> Autozapis…
      </span>
    );
  if (state.status === "saved")
    return (
      <span className={`${base} bg-lime-400/10 text-lime-300`}>
        <CloudUpload size={13} /> Zapisano{" "}
        {new Date(state.at).toLocaleTimeString("pl-PL", { hour: "2-digit", minute: "2-digit" })}
      </span>
    );
  if (state.status === "dirty")
    return <span className={`${base} bg-amber-400/10 text-amber-300`}>Niezapisane zmiany</span>;
  return <span className={`${base} bg-rose-400/10 text-rose-300`}>{state.message}</span>;
}

export function WorkoutSession({
  action,
  autosave,
  addSet,
  removeSet,
  addExercise,
  replaceExercise,
  reorderExercises,
  workoutId,
  initial,
  initialWorkoutNotes,
}: {
  action: (state: SessionFormState, formData: FormData) => Promise<SessionFormState>;
  autosave: (
    rows: Array<{
      id: number;
      reps: number;
      weight: number;
      rir: number | null;
      note: string | null;
      completed: boolean;
    }>,
    extra?: SessionNotesPayload,
  ) => Promise<AutosaveResult>;
  addSet: (exerciseId: number) => Promise<AddSetResult>;
  removeSet: (setId: number) => Promise<RemoveSetResult>;
  addExercise?: (input: {
    name: string;
    sets?: number;
    reps?: number;
    weight?: number;
    restSeconds?: number;
  }) => Promise<{ error: string } | { exercise: ExerciseRow }>;
  replaceExercise?: (
    exerciseId: number,
    input: { name: string; sets?: number; reps?: number; weight?: number; restSeconds?: number },
  ) => Promise<{ error: string } | { exercise: ExerciseRow }>;
  reorderExercises?: (orderedIds: number[]) => Promise<{ error: string } | { ok: true }>;
  workoutId: number;
  initial: ExerciseRow[];
  initialWorkoutNotes?: string;
}) {
  const [state, formAction] = useActionState(action, undefined);
  const [items, setItems] = useState(initial);
  const [workoutNotes, setWorkoutNotes] = useState(initialWorkoutNotes ?? "");
  const [saveState, setSaveState] = useState<SaveStatus>({ status: "idle" });
  const [busyExerciseId, setBusyExerciseId] = useState<number | null>(null);
  const [busySetId, setBusySetId] = useState<number | null>(null);
  const [exerciseDialog, setExerciseDialog] = useState<{
    mode: "add" | "replace";
    id?: number;
    currentName?: string;
  } | null>(null);
  const [exerciseDraft, setExerciseDraft] = useState({ name: "", sets: "3", reps: "", weight: "" });
  const [reorderBusy, setReorderBusy] = useState(false);
  const saveSeq = useRef(0);
  const notesTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const allSets = items.flatMap((item) => item.sets);
  const completed = allSets.filter((set) => set.completed).length;
  const progress = allSets.length ? Math.round((completed / allSets.length) * 100) : 0;
  const volume = useMemo(
    () =>
      allSets
        .filter((set) => set.completed)
        .reduce((sum, set) => sum + set.reps * set.weight, 0),
    [allSets],
  );

  /** Autozapis — wysyła aktualny stan wszystkich serii i komentarzy na serwer. */
  const runAutosave = useCallback(
    async (rows: SetRow[], notes: string, exercisesState: ExerciseRow[]) => {
      const seq = ++saveSeq.current;
      setSaveState({ status: "saving" });
      try {
        const result = await autosave(
          rows.map(({ id, reps, weight, rir, note, completed: done }) => ({
            id,
            reps,
            weight,
            rir,
            note,
            completed: done,
          })),
          {
            workoutNotes: notes,
            exerciseNotes: exercisesState.map((ex) => ({ id: ex.id, notes: ex.notes })),
          },
        );
        if (seq !== saveSeq.current) return;
        if ("error" in result) setSaveState({ status: "error", message: result.error });
        else setSaveState({ status: "saved", at: result.savedAt });
      } catch {
        if (seq === saveSeq.current)
          setSaveState({ status: "error", message: "Autozapis nieudany — zapisz ręcznie." });
      }
    },
    [autosave],
  );

  const scheduleNotesSave = (nextNotes: string, nextItems: ExerciseRow[]) => {
    setSaveState((current) => (current.status === "saving" ? current : { status: "dirty" }));
    if (notesTimer.current) clearTimeout(notesTimer.current);
    notesTimer.current = setTimeout(() => {
      void runAutosave(
        nextItems.flatMap((exercise) => exercise.sets),
        nextNotes,
        nextItems,
      );
    }, 700);
  };

  const updateSet = (exerciseId: number, setId: number, patch: Partial<SetRow>) => {
    setItems((current) =>
      current.map((exercise) =>
        exercise.id === exerciseId
          ? {
              ...exercise,
              sets: exercise.sets.map((set) => (set.id === setId ? { ...set, ...patch } : set)),
            }
          : exercise,
      ),
    );
    setSaveState((current) => (current.status === "saving" ? current : { status: "dirty" }));
  };

  /** Oznaczenie serii jako wykonanej/niewykonanej + natychmiastowy autozapis. */
  const toggleCompleted = (exerciseId: number, setId: number) => {
    const next = items.map((exercise) =>
      exercise.id === exerciseId
        ? {
            ...exercise,
            sets: exercise.sets.map((set) =>
              set.id === setId ? { ...set, completed: !set.completed } : set,
            ),
          }
        : exercise,
    );
    setItems(next);
    void runAutosave(next.flatMap((exercise) => exercise.sets), workoutNotes, next);
  };

  const openExerciseDialog = (mode: "add" | "replace", id?: number, currentName?: string) => {
    setExerciseDraft({ name: "", sets: "3", reps: "", weight: "" });
    setExerciseDialog({ mode, id, currentName });
  };
  const submitExerciseDialog = async () => {
    const name = exerciseDraft.name.trim();
    if (!name) return;
    const input = {
      name,
      sets: Number(exerciseDraft.sets) || 3,
      reps: Number(exerciseDraft.reps) || 0,
      weight: Number(exerciseDraft.weight) || 0,
    };
    const result =
      exerciseDialog?.mode === "replace" && replaceExercise && exerciseDialog.id
        ? await replaceExercise(exerciseDialog.id, input)
        : addExercise
          ? await addExercise(input)
          : { error: "Funkcja jest niedostępna." };
    if ("error" in result) setSaveState({ status: "error", message: result.error });
    else {
      setItems((current) =>
        exerciseDialog?.mode === "replace" && exerciseDialog.id
          ? [...current.filter((item) => item.id !== exerciseDialog.id), result.exercise]
          : [...current, result.exercise],
      );
    }
    setExerciseDialog(null);
  };

  /** Dodanie serii w trakcie treningu — plan treningowy pozostaje bez zmian. */
  const handleAddSet = async (exerciseId: number) => {
    setBusyExerciseId(exerciseId);
    try {
      const result = await addSet(exerciseId);
      if ("error" in result) {
        setSaveState({ status: "error", message: result.error });
        return;
      }
      const created = result.set;
      const savedAt = result.savedAt;
      setItems((current) =>
        current.map((exercise) =>
          exercise.id === exerciseId
            ? { ...exercise, sets: [...exercise.sets, created] }
            : exercise,
        ),
      );
      setSaveState({ status: "saved", at: savedAt });
    } catch {
      setSaveState({ status: "error", message: "Nie udało się dodać serii." });
    } finally {
      setBusyExerciseId(null);
    }
  };

  /** Usunięcie dodatkowej serii (serie z planu są nieusuwalne w tym trybie). */
  const handleRemoveSet = async (exerciseId: number, setId: number) => {
    setBusySetId(setId);
    try {
      const result = await removeSet(setId);
      if ("error" in result) {
        setSaveState({ status: "error", message: result.error });
        return;
      }
      setItems((current) =>
        current.map((exercise) =>
          exercise.id === exerciseId
            ? {
                ...exercise,
                sets: exercise.sets
                  .filter((set) => set.id !== setId)
                  .map((set, index) => ({ ...set, setNumber: index + 1 })),
              }
            : exercise,
        ),
      );
      setSaveState({ status: "saved", at: result.savedAt });
    } catch {
      setSaveState({ status: "error", message: "Nie udało się usunąć serii." });
    } finally {
      setBusySetId(null);
    }
  };

  const moveExercise = async (index: number, dir: -1 | 1) => {
    if (!reorderExercises || reorderBusy) return;
    const next = index + dir;
    if (next < 0 || next >= items.length) return;
    const copy = [...items];
    const a = copy[index]!;
    const b = copy[next]!;
    copy[index] = b;
    copy[next] = a;
    const previous = items;
    setItems(copy);
    setReorderBusy(true);
    try {
      const result = await reorderExercises(copy.map((item) => item.id));
      if ("error" in result) {
        setItems(previous);
        setSaveState({ status: "error", message: result.error });
      }
    } catch {
      setItems(previous);
      setSaveState({ status: "error", message: "Nie udało się zmienić kolejności." });
    } finally {
      setReorderBusy(false);
    }
  };

  return (
    <form action={formAction} className="space-y-5">
      <input type="hidden" name="sessionData" value={JSON.stringify(allSets)} />
      <input type="hidden" name="workoutNotes" value={workoutNotes} />
      <input
        type="hidden"
        name="exerciseNotes"
        value={JSON.stringify(items.map((ex) => ({ id: ex.id, notes: ex.notes })))}
      />
      <section className="panel p-5 sm:p-6">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex-1">
            <div className="mb-2 flex items-center justify-between text-xs">
              <span className="font-bold text-white">Postęp treningu</span>
              <span className="text-lime-400">
                {completed}/{allSets.length} serii
              </span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-white/[.06]">
              <div className="h-full rounded-full bg-lime-400 transition-all" style={{ width: `${progress}%` }} />
            </div>
            <div className="mt-3 min-h-6">
              <AutosaveBadge state={saveState} />
            </div>
          </div>
          <div className="flex shrink-0 gap-6 text-center">
            <div>
              <b className="block text-lg text-white">{progress}%</b>
              <span className="text-[10px] uppercase tracking-wider text-slate-600">wykonano</span>
            </div>
            <div>
              <b className="block text-lg text-white">{volume.toLocaleString("pl-PL")} kg</b>
              <span className="text-[10px] uppercase tracking-wider text-slate-600">objętość</span>
            </div>
          </div>
        </div>
      </section>

      <section className="panel p-5 sm:p-6">
        <label className="field-label">
          <span className="flex items-center gap-2">
            <MessageSquare size={14} className="text-lime-400" /> Komentarz do treningu
          </span>
          <textarea
            className="input min-h-24 resize-y"
            maxLength={1000}
            placeholder="Samopoczucie, sen, energia, co poszło dobrze…"
            value={workoutNotes}
            onChange={(event) => {
              const next = event.target.value;
              setWorkoutNotes(next);
              scheduleNotesSave(next, items);
            }}
          />
        </label>
      </section>

      {exerciseDialog && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#111820] p-5 shadow-2xl">
            <div className="mb-5 flex items-start justify-between">
              <div>
                <p className="eyebrow">Bieżąca sesja</p>
                <h2 className="text-xl font-black text-white">
                  {exerciseDialog.mode === "replace" ? `Podmień: ${exerciseDialog.currentName}` : "Dodaj ćwiczenie"}
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  Ćwiczenia spoza katalogu trafią do bazy automatycznie. Plan tygodnia zostaje bez zmian.
                </p>
              </div>
              <button type="button" onClick={() => setExerciseDialog(null)} className="text-2xl text-slate-500 hover:text-white">
                ×
              </button>
            </div>
            <div className="grid gap-3">
              <label className="field-label">
                Nazwa ćwiczenia
                <input
                  autoFocus
                  className="input"
                  value={exerciseDraft.name}
                  onChange={(e) => setExerciseDraft((d) => ({ ...d, name: e.target.value }))}
                  placeholder="np. Wyciskanie hantli"
                />
              </label>
              <div className="grid grid-cols-3 gap-2">
                <label className="field-label">
                  Serie
                  <input
                    className="input"
                    type="number"
                    min="1"
                    max="20"
                    value={exerciseDraft.sets}
                    onChange={(e) => setExerciseDraft((d) => ({ ...d, sets: e.target.value }))}
                  />
                </label>
                <label className="field-label">
                  Powtórzenia
                  <input
                    className="input"
                    type="number"
                    min="0"
                    value={exerciseDraft.reps}
                    onChange={(e) => setExerciseDraft((d) => ({ ...d, reps: e.target.value }))}
                  />
                </label>
                <label className="field-label">
                  Ciężar
                  <input
                    className="input"
                    type="number"
                    min="0"
                    step="0.1"
                    value={exerciseDraft.weight}
                    onChange={(e) => setExerciseDraft((d) => ({ ...d, weight: e.target.value }))}
                  />
                </label>
              </div>
              <div className="mt-2 flex justify-end gap-2">
                <button type="button" className="button-secondary" onClick={() => setExerciseDialog(null)}>
                  Anuluj
                </button>
                <button
                  type="button"
                  className="button-primary"
                  disabled={!exerciseDraft.name.trim()}
                  onClick={() => void submitExerciseDialog()}
                >
                  {exerciseDialog.mode === "replace" ? "Podmień ćwiczenie" : "Dodaj ćwiczenie"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {addExercise && (
        <button type="button" onClick={() => openExerciseDialog("add")} className="button-primary">
          <Plus size={17} /> Dodaj ćwiczenie do tej sesji
        </button>
      )}

      {items.map((exercise, exerciseIndex) => (
        <section key={exercise.id} className="panel overflow-hidden">
          <div className="flex items-center gap-3 border-b border-white/[.06] p-4 sm:gap-4 sm:p-5 sm:px-6">
            {reorderExercises && items.length > 1 ? (
              <div className="flex shrink-0 flex-col">
                <button
                  type="button"
                  onClick={() => void moveExercise(exerciseIndex, -1)}
                  disabled={reorderBusy || exerciseIndex === 0}
                  className="icon-button size-8 disabled:opacity-25"
                  aria-label="Przesuń ćwiczenie wyżej"
                >
                  <ChevronUp size={16} />
                </button>
                <button
                  type="button"
                  onClick={() => void moveExercise(exerciseIndex, 1)}
                  disabled={reorderBusy || exerciseIndex === items.length - 1}
                  className="icon-button size-8 disabled:opacity-25"
                  aria-label="Przesuń ćwiczenie niżej"
                >
                  <ChevronDown size={16} />
                </button>
              </div>
            ) : null}
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-lime-400/10 text-lime-400">
              <Dumbbell size={19} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[10px] font-black uppercase tracking-[.18em] text-slate-600">
                Ćwiczenie {exerciseIndex + 1}
              </p>
              <h2 className="flex items-center gap-2 font-extrabold text-white">
                {exercise.name}
                {exercise.grp && (
                  <span className="rounded-full bg-sky-400/15 px-2 py-0.5 text-[10px] font-black text-sky-300 ring-1 ring-sky-400/30">
                    Superseria {exercise.grp}
                  </span>
                )}
              </h2>
            </div>
            <div className="flex items-center gap-3">
              <ExerciseSetupPhoto
                workoutId={workoutId}
                exerciseId={exercise.id}
                exerciseName={exercise.name}
                photo={exercise.setupPhoto}
                onChange={(setupPhoto) =>
                  setItems((current) =>
                    current.map((item) => (item.id === exercise.id ? { ...item, setupPhoto } : item)),
                  )
                }
              />
              <span className="hidden text-xs text-slate-500 sm:block">Przerwa {exercise.restSeconds}s</span>
              {replaceExercise && (
                <button
                  type="button"
                  onClick={() => openExerciseDialog("replace", exercise.id, exercise.name)}
                  className="button-secondary px-3 py-1.5 text-xs"
                >
                  Podmień
                </button>
              )}
            </div>
          </div>
          <div className="border-b border-white/[.06] px-5 py-3 sm:px-6">
            <label className="field-label">
              Komentarz do ćwiczenia
              <textarea
                className="input min-h-16 resize-y text-sm"
                maxLength={500}
                placeholder="Technika, zakres ruchu, ból, uwagi do całego ćwiczenia…"
                value={exercise.notes}
                onChange={(event) => {
                  const nextNotes = event.target.value;
                  const next = items.map((ex) =>
                    ex.id === exercise.id ? { ...ex, notes: nextNotes } : ex,
                  );
                  setItems(next);
                  scheduleNotesSave(workoutNotes, next);
                }}
              />
            </label>
          </div>
          <div className="overflow-x-auto">
            <table className="set-table">
              <thead>
                <tr>
                  <th>Seria</th>
                  <th>Powtórzenia</th>
                  <th>Ciężar (kg)</th>
                  <th>RIR</th>
                  <th>Notatka</th>
                  <th>Wykonana</th>
                  <th aria-label="Akcje" />
                </tr>
              </thead>
              <tbody>
                {exercise.sets.map((set) => (
                  <tr key={set.id} className={set.completed ? "set-completed" : ""}>
                    <td>
                      <span className="inline-flex items-center gap-2">
                        <span className="set-number">{set.setNumber}</span>
                        {set.isExtra && (
                          <span className="rounded-full bg-amber-400/15 px-2 py-0.5 text-[9px] font-black uppercase tracking-wider text-amber-300 ring-1 ring-amber-400/30">
                            Extra
                          </span>
                        )}
                      </span>
                    </td>
                    <td>
                      <input
                        aria-label={`Powtórzenia seria ${set.setNumber}`}
                        type="number"
                        min="0"
                        value={set.reps}
                        onChange={(event) =>
                          updateSet(exercise.id, set.id, { reps: Number(event.target.value) })
                        } onFocus={(event) => event.target.select()} />
                    </td>
                    <td>
                      <input
                        aria-label={`Ciężar seria ${set.setNumber}`}
                        type="number"
                        min="0"
                        step="0.1"
                        value={set.weight}
                        onChange={(event) =>
                          updateSet(exercise.id, set.id, { weight: Number(event.target.value) })
                        } onFocus={(event) => event.target.select()} />
                    </td>
                    <td>
                      <input
                        aria-label={`RIR seria ${set.setNumber}`}
                        type="number"
                        min="0"
                        max="10"
                        placeholder="—"
                        value={set.rir ?? ""}
                        onChange={(event) =>
                          updateSet(exercise.id, set.id, {
                            rir: event.target.value === "" ? null : Number(event.target.value),
                          })
                        } onFocus={(event) => event.target.select()} />
                    </td>
                    <td>
                      <input
                        aria-label={`Notatka seria ${set.setNumber}`}
                        type="text"
                        maxLength={200}
                        placeholder="Notatka…"
                        className="note-input"
                        value={set.note ?? ""}
                        onChange={(event) =>
                          updateSet(exercise.id, set.id, { note: event.target.value })
                        }
                      />
                    </td>
                    <td>
                      <button
                        type="button"
                        onClick={() => toggleCompleted(exercise.id, set.id)}
                        disabled={saveState.status === "saving"}
                        className={`complete-toggle ${set.completed ? "complete-toggle-on" : ""}`}
                        aria-label="Oznacz serię jako wykonaną"
                        aria-pressed={set.completed}
                      >
                        {set.completed ? <Check size={18} /> : <Circle size={18} />}
                      </button>
                    </td>
                    <td>
                      {set.isExtra ? (
                        <button
                          type="button"
                          onClick={() => handleRemoveSet(exercise.id, set.id)}
                          disabled={busySetId === set.id}
                          className="mx-auto grid size-9 place-items-center rounded-xl border border-white/10 text-slate-600 hover:border-rose-400/30 hover:text-rose-400 disabled:opacity-50"
                          aria-label={`Usuń dodatkową serię ${set.setNumber}`}
                          title="Usuń dodatkową serię"
                        >
                          {busySetId === set.id ? (
                            <LoaderCircle className="animate-spin" size={16} />
                          ) : (
                            <Trash2 size={16} />
                          )}
                        </button>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-col gap-2 border-t border-white/[.06] px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <p className="text-[11px] text-slate-600">
              Dodatkowe serie zapisują się tylko w tym treningu — plan pozostaje bez zmian.
            </p>
            <button
              type="button"
              onClick={() => handleAddSet(exercise.id)}
              disabled={busyExerciseId === exercise.id}
              className="button-secondary justify-center self-start px-4 py-2 text-xs disabled:opacity-50 sm:self-auto"
            >
              {busyExerciseId === exercise.id ? (
                <LoaderCircle className="animate-spin" size={15} />
              ) : (
                <Plus size={15} />
              )}
              Dodaj serię
            </button>
          </div>
        </section>
      ))}

      {state?.error && (
        <p className="rounded-xl bg-rose-400/10 p-4 text-sm text-rose-300">{state.error}</p>
      )}
      {state?.success && (
        <p className="flex items-center gap-2 rounded-xl bg-lime-400/10 p-4 text-sm text-lime-200">
          <CheckCircle2 size={17} /> {state.success}
        </p>
      )}

      <div className="flex flex-col gap-4 border-t border-white/[.06] pt-5 sm:flex-row sm:items-center sm:justify-between">
        <Link href="/workouts" className="inline-flex items-center gap-2 text-sm font-bold text-slate-500 hover:text-white">
          <ChevronLeft size={17} /> Wróć do sesji
        </Link>
        <SessionButtons />
      </div>
    </form>
  );
}
