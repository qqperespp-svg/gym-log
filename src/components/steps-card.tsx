"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Footprints,
  LoaderCircle,
  Lock,
  Pencil,
  RefreshCw,
  Unlock,
  XCircle,
} from "lucide-react";
import {
  listGoogleFitStepSourcesAction,
  saveStepsOverrideAction,
  saveStepsSourceAction,
  syncGoogleFitNowAction,
  unlockStepsAction,
  type StepSourceOption,
} from "@/actions/integrations";
import type { FitnessLog } from "@/db/schema";

const DAY_MS = 86400000;
const STEP_GOAL = 10000;
const SYNC_KEY = "gymrat:steps-last-sync";
const AUTO_SYNC_MIN = 15;

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function localKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function fmtDay(d: Date): string {
  return d.toLocaleDateString("pl-PL", { weekday: "long", day: "numeric", month: "long" });
}

function tzOffset() {
  return -new Date().getTimezoneOffset();
}

function lastSyncAt(): number {
  try {
    const v = Number(localStorage.getItem(SYNC_KEY) ?? 0);
    return Number.isFinite(v) ? v : 0;
  } catch {
    return 0;
  }
}

function isLocked(log: FitnessLog) {
  return Number(log.locked) === 1;
}

export function StepsCard({ logs }: { logs: FitnessLog[] }) {
  const [day, setDay] = useState<Date>(() => startOfDay(new Date()));
  const [syncing, startSync] = useTransition();
  const [saving, startSave] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [sourceOpen, setSourceOpen] = useState(false);
  const [sources, setSources] = useState<StepSourceOption[] | null>(null);
  const [selectedSource, setSelectedSource] = useState<string | null>(null);
  const router = useRouter();
  const msgTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const hasSyncHistory = logs.length > 0;

  function flash(ok: boolean, text: string) {
    setMsg({ ok, text });
    if (msgTimer.current) clearTimeout(msgTimer.current);
    msgTimer.current = setTimeout(() => setMsg(null), 8000);
  }

  function doSync(auto = false) {
    if (syncing) return;
    if (!auto) setMsg(null);
    startSync(async () => {
      const res = await syncGoogleFitNowAction(tzOffset());
      if (res.ok) {
        try {
          localStorage.setItem(SYNC_KEY, String(Date.now()));
        } catch {
          /* ignore */
        }
        if (!auto) flash(true, res.message);
        router.refresh();
      } else if (!auto) {
        flash(false, res.message);
      }
    });
  }

  useEffect(() => {
    if (!hasSyncHistory) return;
    const maybeAutoSync = () => {
      if (document.visibilityState !== "visible") return;
      if (Date.now() - lastSyncAt() > AUTO_SYNC_MIN * 60000) doSync(true);
    };
    maybeAutoSync();
    document.addEventListener("visibilitychange", maybeAutoSync);
    window.addEventListener("focus", maybeAutoSync);
    return () => {
      document.removeEventListener("visibilitychange", maybeAutoSync);
      window.removeEventListener("focus", maybeAutoSync);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasSyncHistory]);

  const byDate = useMemo(() => {
    const map = new Map<string, { steps: number; locked: boolean; source: string }>();
    for (const l of logs) {
      const key = localKey(startOfDay(new Date(l.date)));
      const prev = map.get(key);
      const next = { steps: l.steps ?? 0, locked: isLocked(l), source: l.source ?? "google_fit" };
      if (!prev || next.locked || next.steps >= prev.steps) map.set(key, next);
    }
    return map;
  }, [logs]);

  const key = localKey(day);
  const entry = byDate.get(key);
  const steps = entry?.steps ?? 0;
  const locked = entry?.locked ?? false;
  const pct = Math.min(100, Math.round((steps / STEP_GOAL) * 100));
  const remaining = Math.max(0, STEP_GOAL - steps);
  const isToday = key === localKey(new Date());

  const week = useMemo(
    () =>
      Array.from({ length: 7 }, (_, i) => {
        const d = new Date(day.getTime() - (6 - i) * DAY_MS);
        const k = localKey(d);
        return { date: d, key: k, steps: byDate.get(k)?.steps ?? 0, locked: byDate.get(k)?.locked ?? false };
      }),
    [day, byDate],
  );

  function openEdit() {
    setDraft(String(steps || ""));
    setEditing(true);
  }

  function saveManual() {
    const value = Number(String(draft).replace(",", "."));
    startSave(async () => {
      const res = await saveStepsOverrideAction(key, value, tzOffset());
      flash(res.ok, res.message);
      if (res.ok) {
        setEditing(false);
        router.refresh();
      }
    });
  }

  function unlock() {
    startSave(async () => {
      const res = await unlockStepsAction(key, tzOffset());
      flash(res.ok, res.message);
      if (res.ok) router.refresh();
    });
  }

  async function openSources() {
    const next = !sourceOpen;
    setSourceOpen(next);
    if (!next) return;
    setSources(null);
    const res = await listGoogleFitStepSourcesAction(tzOffset());
    if (res.error) {
      flash(false, res.error);
      setSourceOpen(false);
      return;
    }
    setSources(res.sources ?? []);
    setSelectedSource(res.selected ?? null);
  }

  function pickSource(id: string) {
    setSelectedSource(id);
    startSave(async () => {
      const res = await saveStepsSourceAction(id, tzOffset());
      flash(res.ok, res.message);
      if (res.ok) {
        setSourceOpen(false);
        router.refresh();
      }
    });
  }

  const selectedLabel = sources?.find((s) => s.id === selectedSource)?.label;

  return (
    <div className="panel p-5 sm:p-6">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="flex items-center gap-2 font-extrabold text-white">
          <Footprints size={19} className="text-lime-400" /> Kroki
        </h2>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => doSync()}
            disabled={syncing}
            className="icon-button text-lime-400 hover:bg-lime-400/10 disabled:opacity-40"
            title="Synchronizuj kroki"
            aria-label="Synchronizuj kroki"
          >
            {syncing ? <LoaderCircle size={16} className="animate-spin" /> : <RefreshCw size={16} />}
          </button>
          <span
            className={`rounded-full px-2.5 py-1 text-[10px] font-black uppercase tracking-wider ${isToday ? "bg-lime-400/15 text-lime-300" : "bg-white/[.04] text-slate-500"}`}
          >
            {isToday ? "Dzisiaj" : "Historia"}
          </span>
        </div>
      </div>

      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => {
            setEditing(false);
            setDay((d) => new Date(d.getTime() - DAY_MS));
          }}
          className="icon-button"
          aria-label="Poprzedni dzień"
        >
          <ChevronLeft size={18} />
        </button>
        <div className="min-w-0 flex-1 text-center">
          <p className="truncate text-xs font-bold text-slate-500">{fmtDay(day)}</p>
          {editing ? (
            <div className="mt-2 flex items-center justify-center gap-2">
              <input
                className="input h-11 max-w-[9rem] text-center text-lg font-black"
                inputMode="numeric"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                aria-label="Liczba kroków"
              />
              <button type="button" className="button-primary px-3" disabled={saving} onClick={saveManual}>
                {saving ? <LoaderCircle size={16} className="animate-spin" /> : "Zapisz"}
              </button>
            </div>
          ) : (
            <p className="mt-1 text-3xl font-black tracking-tight text-white">
              {steps.toLocaleString("pl-PL")}
              <span className="ml-1 text-sm font-bold text-slate-500">kroków</span>
            </p>
          )}
          <p className="mt-1 text-[11px] text-slate-600">
            {locked
              ? "Wpis ręczny — synchronizacja go nie nadpisze"
              : steps >= STEP_GOAL
                ? "Cel osiągnięty 🎉"
                : `do celu ${remaining.toLocaleString("pl-PL")}`}
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setEditing(false);
            setDay((d) => new Date(d.getTime() + DAY_MS));
          }}
          disabled={isToday}
          className="icon-button disabled:opacity-20"
          aria-label="Następny dzień"
        >
          <ChevronRight size={18} />
        </button>
      </div>

      <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-white/[.05]">
        <div
          className={`h-full rounded-full transition-all ${pct >= 100 ? "bg-gradient-to-r from-lime-500 to-lime-300" : "bg-gradient-to-r from-sky-500 to-sky-300"}`}
          style={{ width: `${pct}%` }}
        />
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
        {!editing ? (
          <button type="button" className="button-secondary px-3 py-1.5 text-xs" onClick={openEdit}>
            <Pencil size={13} /> Wpisz ręcznie
          </button>
        ) : (
          <button type="button" className="button-secondary px-3 py-1.5 text-xs" onClick={() => setEditing(false)}>
            Anuluj
          </button>
        )}
        {locked ? (
          <button type="button" className="button-secondary px-3 py-1.5 text-xs" disabled={saving} onClick={unlock}>
            <Unlock size={13} /> Odblokuj dzień
          </button>
        ) : null}
        <button type="button" className="button-secondary px-3 py-1.5 text-xs" onClick={() => void openSources()}>
          Źródło
        </button>
      </div>

      {sourceOpen ? (
        <div className="mt-3 max-h-56 space-y-1 overflow-y-auto rounded-xl border border-white/10 bg-black/20 p-2">
          <p className="px-2 pb-1 text-[11px] leading-4 text-slate-500">
            Liczba po prawej to to, co Google Fit ma dziś z danego źródła. Mi Fitness bywa wyższe, bo nie wszystkie kroki z opaski lądują w Fit.
          </p>
          {sources == null ? (
            <p className="px-2 py-3 text-center text-xs text-slate-500">Wczytywanie źródeł…</p>
          ) : sources.length === 0 ? (
            <p className="px-2 py-3 text-center text-xs text-slate-500">Brak źródeł kroków w Google Fit.</p>
          ) : (
            sources.map((s) => (
              <button
                key={s.id}
                type="button"
                disabled={saving}
                onClick={() => pickSource(s.id)}
                className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-bold ${
                  s.id === selectedSource
                    ? "bg-lime-400/15 text-lime-200"
                    : s.today > 0
                      ? "text-slate-300 hover:bg-white/[.06]"
                      : "text-slate-600 hover:bg-white/[.04]"
                }`}
              >
                {s.id === selectedSource ? <Lock size={12} className="shrink-0" /> : null}
                <span className="min-w-0 flex-1 leading-4">{s.label}</span>
                <span className="shrink-0 tabular-nums text-[11px]">{s.today.toLocaleString("pl-PL")}</span>
              </button>
            ))
          )}
        </div>
      ) : selectedLabel ? (
        <p className="mt-2 text-center text-[11px] text-slate-500">Źródło: {selectedLabel}</p>
      ) : null}

      {msg && (
        <p
          className={`mt-3 flex items-start gap-2 rounded-xl px-3 py-2 text-xs font-bold ${
            msg.ok
              ? "border border-lime-400/20 bg-lime-400/[.07] text-lime-300"
              : "border border-rose-400/20 bg-rose-400/10 text-rose-300"
          }`}
        >
          {msg.ok ? <CheckCircle2 size={14} className="mt-0.5 shrink-0" /> : <XCircle size={14} className="mt-0.5 shrink-0" />}
          <span>{msg.text}</span>
        </p>
      )}

      <div className="mt-4 grid grid-cols-7 gap-1.5">
        {week.map((w) => {
          const active = w.key === key;
          const p = Math.min(100, Math.round((w.steps / STEP_GOAL) * 100));
          return (
            <button
              key={w.key}
              type="button"
              onClick={() => {
                setEditing(false);
                setDay(w.date);
              }}
              className={`rounded-lg px-1 py-1.5 text-center transition ${
                active ? "bg-lime-400/15 ring-1 ring-lime-400/40" : "bg-white/[.03] hover:bg-white/[.07]"
              }`}
              title={`${w.date.toLocaleDateString("pl-PL")}: ${w.steps.toLocaleString("pl-PL")} kroków`}
            >
              <span className={`block text-[9px] font-black uppercase tracking-wide ${active ? "text-lime-300" : "text-slate-500"}`}>
                {w.date.toLocaleDateString("pl-PL", { weekday: "short" })}
              </span>
              <span className={`block text-xs font-bold ${active ? "text-white" : "text-slate-400"}`}>
                {(w.steps / 1000).toLocaleString("pl-PL", { maximumFractionDigits: 1 })}k
              </span>
              <span className="mt-1 block h-1 overflow-hidden rounded-full bg-white/[.06]">
                <span className={`block h-full rounded-full ${p >= 100 ? "bg-lime-400" : "bg-sky-400"}`} style={{ width: `${Math.max(3, p)}%` }} />
              </span>
            </button>
          );
        })}
      </div>

      {hasSyncHistory && (
        <p className="mt-4 border-t border-white/[.05] pt-3 text-[11px] leading-4 text-slate-500">
          Bierzemy strumień Xiaomi z Google Fit, nie estymatę ani telefon. Mi Fitness często trzyma więcej kroków u siebie — otwórz Mi Fitness (żeby dosłało dane) i zsynchronizuj tu ponownie, albo wpisz liczbę ręcznie (z kłódką).
        </p>
      )}
    </div>
  );
}
