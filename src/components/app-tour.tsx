"use client";

import { useEffect, useId, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  BarChart3,
  BookOpen,
  Check,
  CheckCircle2,
  Droplets,
  Dumbbell,
  LayoutDashboard,
  Moon,
  Sparkles,
  UtensilsCrossed,
  Ruler,
  Settings,
} from "lucide-react";

const STORAGE_KEY = "gymrat:tour-v1";
const EVENT = "gymrat:start-tour";
export const TOUR_MORE_EVENT = "gymrat:tour-more";
export const TOUR_MICHA_TAB_EVENT = "gymrat:tour-micha-tab";

export function startAppTour() {
  window.dispatchEvent(new Event(EVENT));
}

function openMoreSheet(open: boolean) {
  window.dispatchEvent(new CustomEvent(TOUR_MORE_EVENT, { detail: { open } }));
}

function setMichaTab(tab: "dziennik" | "cele" | "narzedzia") {
  window.dispatchEvent(new CustomEvent(TOUR_MICHA_TAB_EVENT, { detail: { tab } }));
}

type DemoKind =
  | "nav"
  | "today"
  | "training"
  | "session"
  | "micha"
  | "progress"
  | "body"
  | "ejej"
  | "theme"
  | "done";

type Step = {
  icon: typeof BookOpen;
  title: string;
  body: string;
  href?: string;
  targets: string[];
  more?: boolean;
  demo: DemoKind;
};

const STEPS: Step[] = [
  {
    icon: BookOpen,
    title: "Witaj w GYMRAT",
    body: "To krótki przewodnik po aplikacji. Pięć zakładek na dole to cała mapa: Dziś, Trening, Micha, Postępy i Więcej. Samouczek włączysz ponownie z menu Więcej.",
    href: "/dashboard",
    targets: ["nav", "sidebar"],
    demo: "nav",
  },
  {
    icon: LayoutDashboard,
    title: "Dziś — centrum dnia",
    body: "Tu zaczynasz dzień. Na górze trening do otwarcia, makro z Michy, woda, sen i waga. Zrób najpierw jedną rzecz: otwórz sesję albo dodaj posiłek. Pozostałe kafelki są niżej — możesz je poukładać.",
    href: "/dashboard",
    targets: ["today-hero"],
    demo: "today",
  },
  {
    icon: Dumbbell,
    title: "Trening: Sesje, Programy, Ćwiczenia",
    body: "Zakładka Trening ma trzy widoki. Sesje to kalendarz i start. Programy to gotowe zestawy — jednym tapnięciem odpalasz cały plan. Ćwiczenia to biblioteka; przy każdym zrobisz zdjęcie ustawienia sprzętu.",
    href: "/workouts",
    targets: ["training-tabs"],
    demo: "training",
  },
  {
    icon: Dumbbell,
    title: "Jak zapisać serię",
    body: "Otwórz sesję, wpisz ciężar i powtórzenia, odhacz serię. Aplikacja zapisuje na bieżąco. Na dole ekranu sesji chowa się nawigacja, żeby nic nie zasłaniało pola kilogramów. Po ostatniej serii zakończ trening.",
    href: "/workouts",
    targets: ["workout-list"],
    demo: "session",
  },
  {
    icon: UtensilsCrossed,
    title: "Micha — jedzenie",
    body: "Dziennik pokazuje, ile zjadłeś względem celu. Produkt dodasz z katalogu, skanera kodu, zdjęcia talerza albo przepisu. Cele tygodnia i TDEE są w zakładce Cele. Mieszanki (garnek → ile zjadłeś) znajdziesz w Narzędziach.",
    href: "/micha",
    targets: ["micha-tabs"],
    demo: "micha",
  },
  {
    icon: BarChart3,
    title: "Postępy: siła i ciało",
    body: "Siła to wykres objętości i rekordu na ćwiczenie — szukaj i sortuj: Częste, Ostatnie, A–Z. Ciało to waga, obwody i zdjęcia sylwetki. Raporty zapiszesz do PDF. EjAj czyta Twoje dane i odpowiada pod kątem Twojego celu.",
    href: "/history",
    targets: ["strength-picker", "progress-tabs"],
    demo: "progress",
  },
  {
    icon: Ruler,
    title: "Ciało, sen i woda",
    body: "Pomiary zapisujesz w Postępy → Ciało. Sen i nawodnienie są w menu Więcej, a skrót widać już na Dziś. Woda ma dzienny cel. Sen zsynchronizujesz z Google Fit po połączeniu integracji w Ustawieniach.",
    href: "/body",
    targets: ["body-tabs"],
    demo: "body",
  },
  {
    icon: Sparkles,
    title: "EjAj — analiza",
    body: "W Postępy → EjAj zapisz cel, na przykład siłę albo redukcję. Agent patrzy na treningi, Michę, ciało, sen i wodę — nie zgaduje. Pytaj konkretnie: „czy biorę za mało białka w dni treningowe?”",
    href: "/analiza",
    targets: ["analiza", "progress-tabs"],
    demo: "ejej",
  },
  {
    icon: Settings,
    title: "Ustawienia i kopia danych",
    body: "Menu Więcej to lista: sen, nawodnienie i ustawienia — nie skrót prosto do ustawień. W Ustawieniach zmienisz język, motyw, przypomnienia, Google Fit i wyeksportujesz JSON. Kolor motywu zapisujesz właśnie tam.",
    href: "/settings",
    targets: ["more-sheet", "theme"],
    more: true,
    demo: "theme",
  },
  {
    icon: CheckCircle2,
    title: "Gotowe. Czas na pierwszy ruch",
    body: "Zaplanuj trening albo dodaj pierwszy wpis w Miche. Samouczek uruchomisz ponownie z menu Więcej. Wykresy pokazują kilogramy z jednym miejscem po przecinku.",
    href: "/dashboard",
    targets: ["today-hero"],
    demo: "done",
  },
];

type Hole = { x: number; y: number; w: number; h: number; r: number };

function isVisible(el: Element) {
  const style = window.getComputedStyle(el);
  if (style.display === "none" || style.visibility === "hidden" || style.opacity === "0") return false;
  const r = el.getBoundingClientRect();
  return r.width >= 8 && r.height >= 8;
}

function isStickyChrome(el: Element) {
  let node: Element | null = el;
  while (node && node !== document.body) {
    const pos = window.getComputedStyle(node).position;
    if (pos === "fixed" || pos === "sticky") return true;
    node = node.parentElement;
  }
  return false;
}

function readHoles(ids: string[]): Hole[] {
  const pad = 8;
  const maxH = Math.round(window.innerHeight * 0.44);
  const holes: Hole[] = [];
  for (const id of ids) {
    const el = document.querySelector(`[data-tour="${id}"]`);
    if (!el || !isVisible(el)) continue;
    const box = el.getBoundingClientRect();
    const x = Math.max(6, Math.round(box.left - pad));
    const y = Math.max(6, Math.round(box.top - pad));
    let w = Math.round(Math.min(window.innerWidth - x - 6, box.width + pad * 2));
    let h = Math.round(Math.min(window.innerHeight - y - 6, box.height + pad * 2));
    if (h > maxH) h = maxH;
    if (w < 24 || h < 24) continue;
    const r = Math.min(20, Math.round(Math.min(w, h) / 5) + 8);
    holes.push({ x, y, w, h, r });
    if (id === "more-sheet" || id === "nav") return holes;
  }
  return holes;
}

function useTick(ms: number, mod: number, enabled: boolean) {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    const id = window.setInterval(() => setTick((n) => (n + 1) % mod), ms);
    return () => window.clearInterval(id);
  }, [ms, mod, enabled]);
  return tick;
}

function Pill({ active, children }: { active: boolean; children: ReactNode }) {
  return (
    <span
      className={`inline-flex min-h-8 min-w-0 flex-1 items-center justify-center gap-1 rounded-lg px-1.5 text-[10px] font-black transition ${
        active ? "bg-lime-400 text-slate-950 shadow-[0_0_18px_rgba(163,230,53,.35)]" : "bg-white/[.06] text-slate-500"
      }`}
    >
      {children}
    </span>
  );
}

function TourPreview({ kind, playing }: { kind: DemoKind; playing: boolean }) {
  const tick = useTick(kind === "session" ? 700 : 1100, 6, playing);

  if (kind === "nav") {
    const items = [
      { label: "Dziś", Icon: LayoutDashboard },
      { label: "Trening", Icon: Dumbbell },
      { label: "Micha", Icon: UtensilsCrossed },
      { label: "Postępy", Icon: BarChart3 },
      { label: "Więcej", Icon: Settings },
    ];
    const on = tick % items.length;
    return (
      <div className="grid grid-cols-5 gap-1 rounded-2xl bg-black/25 p-1.5 ring-1 ring-white/10">
        {items.map(({ label, Icon }, i) => (
          <Pill key={label} active={i === on}>
            <Icon size={12} />
            {label}
          </Pill>
        ))}
      </div>
    );
  }

  if (kind === "today") {
    const tiles = [
      { label: "Trening", value: "Push A", Icon: Dumbbell },
      { label: "Micha", value: "1 840 kcal", Icon: UtensilsCrossed },
      { label: "Woda", value: "1,6 l", Icon: Droplets },
      { label: "Sen", value: "7 h 12", Icon: Moon },
    ];
    const on = tick % tiles.length;
    return (
      <div className="grid grid-cols-4 gap-1.5">
        {tiles.map(({ label, value, Icon }, i) => (
          <div
            key={label}
            className={`rounded-xl px-2 py-2 ring-1 transition ${
              i === on ? "bg-lime-400/15 ring-lime-400/40" : "bg-black/20 ring-white/10"
            }`}
          >
            <Icon size={13} className={i === on ? "text-lime-300" : "text-slate-500"} />
            <p className="mt-1 text-[9px] font-bold text-slate-500">{label}</p>
            <p className="truncate text-[11px] font-black text-white">{value}</p>
          </div>
        ))}
      </div>
    );
  }

  if (kind === "training") {
    const tabs = ["Sesje", "Programy", "Ćwiczenia"];
    const on = tick % tabs.length;
    return (
      <div className="flex gap-1 rounded-xl bg-black/25 p-1 ring-1 ring-white/10">
        {tabs.map((label, i) => (
          <Pill key={label} active={i === on}>
            {label}
          </Pill>
        ))}
      </div>
    );
  }

  if (kind === "session") {
    const weight = tick >= 1 ? "80" : "";
    const reps = tick >= 2 ? "8" : "";
    const done = tick >= 3;
    const saved = tick >= 4;
    return (
      <div className="rounded-2xl bg-black/25 p-3 ring-1 ring-white/10">
        <div className="mb-2 flex items-center justify-between">
          <p className="text-[11px] font-black text-white">Wyciskanie leżąc</p>
          {saved ? (
            <span className="rounded-full bg-lime-400/15 px-2 py-0.5 text-[9px] font-bold text-lime-300">Zapisano</span>
          ) : (
            <span className="text-[9px] font-bold text-slate-500">Autozapis…</span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <span className="grid size-7 place-items-center rounded-lg bg-white/[.06] text-[10px] font-black text-slate-400">
            1
          </span>
          <span
            className={`flex-1 rounded-lg border px-2 py-1.5 text-center text-xs font-bold ${
              tick === 1 ? "border-lime-400/60 text-white" : "border-white/10 text-slate-300"
            }`}
          >
            {weight || "kg"}
          </span>
          <span
            className={`flex-1 rounded-lg border px-2 py-1.5 text-center text-xs font-bold ${
              tick === 2 ? "border-lime-400/60 text-white" : "border-white/10 text-slate-300"
            }`}
          >
            {reps || "powt."}
          </span>
          <span
            className={`grid size-8 place-items-center rounded-xl border ${
              done ? "border-lime-400/40 bg-lime-400/15 text-lime-300" : "border-white/10 text-slate-600"
            }`}
          >
            {done ? <Check size={15} /> : null}
          </span>
        </div>
      </div>
    );
  }

  if (kind === "micha") {
    const tabs = ["Dziennik", "Cele", "Narzędzia"];
    const on = tick % 3;
    const fill = [36, 62, 48][on] ?? 40;
    return (
      <div className="space-y-2">
        <div className="flex gap-1 rounded-xl bg-black/25 p-1 ring-1 ring-white/10">
          {tabs.map((label, i) => (
            <Pill key={label} active={i === on}>
              {label}
            </Pill>
          ))}
        </div>
        <div className="rounded-xl bg-black/20 px-3 py-2 ring-1 ring-white/10">
          <div className="mb-1 flex items-center justify-between text-[10px] font-bold">
            <span className="text-slate-400">Kalorie dziś</span>
            <span className="text-lime-300">{on === 0 ? "kurczak 180 g" : on === 1 ? "TDEE 2 640" : "garnek 1/4"}</span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
            <div className="h-full rounded-full bg-lime-400 transition-all duration-500" style={{ width: `${fill}%` }} />
          </div>
        </div>
      </div>
    );
  }

  if (kind === "progress") {
    const sorts = ["Częste", "Ostatnie", "A–Z"];
    const on = tick % 3;
    const bars = [46, 70, 38, 88, 60, 52];
    return (
      <div className="space-y-2">
        <div className="flex gap-1">
          {sorts.map((label, i) => (
            <span
              key={label}
              className={`rounded-full px-2.5 py-1 text-[10px] font-black ${
                i === on ? "bg-lime-400 text-slate-950" : "bg-white/[.06] text-slate-500"
              }`}
            >
              {label}
            </span>
          ))}
        </div>
        <div className="flex h-12 items-end gap-1">
          {bars.map((h, i) => (
            <span
              key={i}
              className="flex-1 rounded-t-md bg-gradient-to-t from-lime-600 to-lime-300 transition-all duration-500"
              style={{ height: `${Math.max(18, (h + (on * 7 + i) * 3) % 100)}%` }}
            />
          ))}
        </div>
      </div>
    );
  }

  if (kind === "body") {
    const on = tick % 3;
    return (
      <div className="grid grid-cols-3 gap-1.5">
        {[
          { label: "Waga", value: "82,4 kg", Icon: Ruler, active: on === 0 },
          { label: "Woda", value: "2,1 / 2,5 l", Icon: Droplets, active: on === 1 },
          { label: "Sen", value: "Google Fit", Icon: Moon, active: on === 2 },
        ].map(({ label, value, Icon, active }) => (
          <div
            key={label}
            className={`rounded-xl px-2 py-2 ring-1 ${active ? "bg-lime-400/15 ring-lime-400/40" : "bg-black/20 ring-white/10"}`}
          >
            <Icon size={13} className={active ? "text-lime-300" : "text-slate-500"} />
            <p className="mt-1 text-[9px] font-bold text-slate-500">{label}</p>
            <p className="truncate text-[11px] font-black text-white">{value}</p>
          </div>
        ))}
      </div>
    );
  }

  if (kind === "ejej") {
    const showAnswer = tick >= 2;
    return (
      <div className="space-y-1.5">
        <div className="ml-8 rounded-2xl bg-lime-400/10 px-3 py-1.5 text-[11px] text-lime-50">
          czy biorę za mało białka w dni treningowe?
        </div>
        {showAnswer ? (
          <div className="mr-4 rounded-2xl bg-white/[.05] px-3 py-1.5 text-[11px] text-slate-300">
            WERDYKT: białko 1,6 g/kg — dołóż porcję w dniu treningu.
          </div>
        ) : (
          <p className="text-[11px] text-slate-500">EjAj czyta Twoje dane…</p>
        )}
      </div>
    );
  }

  if (kind === "theme") {
    const on = tick % 4;
    const colors = ["#a3e635", "#38bdf8", "#a78bfa", "#fb7185"];
    return (
      <div className="flex items-center gap-3 rounded-2xl bg-black/25 px-3 py-2.5 ring-1 ring-white/10">
        <span className={`rounded-lg px-2.5 py-1 text-[10px] font-black ${on < 2 ? "bg-white text-slate-950" : "bg-white/10 text-slate-400"}`}>
          Jasny
        </span>
        <span className={`rounded-lg px-2.5 py-1 text-[10px] font-black ${on >= 2 ? "bg-white/10 text-white" : "bg-white/10 text-slate-400"}`}>
          Ciemny
        </span>
        <span className="ml-auto flex gap-1.5">
          {colors.map((c, i) => (
            <span
              key={c}
              className="size-5 rounded-full ring-2 ring-offset-1 ring-offset-[#11171f] transition"
              style={{ background: c, boxShadow: on === i ? `0 0 0 2px ${c}` : "none" }}
            />
          ))}
        </span>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-3 rounded-2xl bg-lime-400/10 px-3 py-2.5 ring-1 ring-lime-400/25">
      <span className="grid size-9 place-items-center rounded-xl bg-lime-400 text-slate-950">
        <CheckCircle2 size={18} />
      </span>
      <p className="text-[12px] font-bold leading-5 text-lime-100">Możesz zacząć — otwórz sesję albo dodaj posiłek w Miche.</p>
    </div>
  );
}

export function AppTour() {
  const router = useRouter();
  const pathname = usePathname();
  const maskRaw = useId().replace(/:/g, "");
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(0);
  const [holes, setHoles] = useState<Hole[]>([]);

  useEffect(() => {
    let show = false;
    try {
      show = !localStorage.getItem(STORAGE_KEY);
    } catch {
      show = true;
    }
    const boot = show
      ? window.setTimeout(() => setOpen(true), 0)
      : undefined;
    const start = () => {
      setStep(0);
      setOpen(true);
    };
    window.addEventListener(EVENT, start);
    return () => {
      if (boot) window.clearTimeout(boot);
      window.removeEventListener(EVENT, start);
    };
  }, []);

  const current = STEPS[step]!;

  useEffect(() => {
    if (!open) return;
    const href = current.href;
    if (href && pathname !== href) router.push(href);
    openMoreSheet(Boolean(current.more));
    if (current.demo === "micha") setMichaTab("dziennik");
    for (const item of STEPS) {
      if (item.href) router.prefetch(item.href);
    }
  }, [open, step, current.href, current.more, current.demo, pathname, router]);

  useEffect(() => {
    if (!open || current.demo !== "micha") return;
    const tabs = ["dziennik", "cele", "narzedzia"] as const;
    let i = 0;
    const id = window.setInterval(() => {
      i = (i + 1) % tabs.length;
      setMichaTab(tabs[i]!);
    }, 2400);
    return () => window.clearInterval(id);
  }, [open, step, current.demo]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    let tries = 0;
    let scrolled = false;
    let timer: number | undefined;

    function firstTarget() {
      for (const id of current.targets) {
        const el = document.querySelector(`[data-tour="${id}"]`);
        if (el && isVisible(el)) return el;
      }
      return null;
    }

    function measure() {
      if (cancelled) return;
      const next = readHoles(current.targets);
      setHoles(next);
      if (!scrolled) {
        const el = firstTarget();
        if (el && !isStickyChrome(el)) {
          el.scrollIntoView({ block: "center", behavior: "smooth", inline: "nearest" });
          scrolled = true;
        }
      }
      if (tries < 20) {
        tries += 1;
        timer = window.setTimeout(measure, 100);
      }
    }

    timer = window.setTimeout(() => {
      setHoles([]);
      measure();
    }, current.more ? 180 : 50);
    const onWin = () => {
      const next = readHoles(current.targets);
      if (next.length) setHoles(next);
    };
    window.addEventListener("resize", onWin);
    window.addEventListener("scroll", onWin, true);
    return () => {
      cancelled = true;
      if (timer) window.clearTimeout(timer);
      window.removeEventListener("resize", onWin);
      window.removeEventListener("scroll", onWin, true);
    };
  }, [open, step, pathname, current.targets, current.more]);

  function finish() {
    try {
      localStorage.setItem(STORAGE_KEY, "1");
    } catch {
      // ignoruj
    }
    openMoreSheet(false);
    setOpen(false);
    setStep(0);
    setHoles([]);
  }

  if (!open) return null;
  const Icon = current.icon;
  const last = step === STEPS.length - 1;
  const maskId = `tour-mask-${maskRaw}`;
  const primary = holes[0];
  const cardAtTop = current.more
    ? true
    : current.targets.includes("nav")
      ? true
      : primary
        ? primary.y + primary.h / 2 > (typeof window !== "undefined" ? window.innerHeight * 0.45 : 400)
        : false;

  return (
    <div className="fixed inset-0 z-[80]" role="dialog" aria-modal="true" aria-labelledby="tour-title">
      <div className="absolute inset-0" aria-hidden />
      <svg className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden>
        <defs>
          <mask id={maskId}>
            <rect width="100%" height="100%" fill="white" />
            {holes.map((hole, i) => (
              <rect key={i} x={hole.x} y={hole.y} width={hole.w} height={hole.h} rx={hole.r} fill="black" />
            ))}
          </mask>
        </defs>
        <rect width="100%" height="100%" fill="rgba(2,6,12,0.62)" mask={`url(#${maskId})`} />
      </svg>
      {holes.map((hole, i) => (
        <div
          key={`spot-${i}`}
          className="tour-spot pointer-events-none absolute"
          style={{
            top: hole.y,
            left: hole.x,
            width: hole.w,
            height: hole.h,
            borderRadius: hole.r,
          }}
        />
      ))}
      <div
        className={`pointer-events-none absolute inset-x-0 flex justify-center p-3 sm:p-4 ${
          cardAtTop ? "top-0 pt-[max(0.75rem,env(safe-area-inset-top))]" : "bottom-0 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
        }`}
      >
        <div className="pointer-events-auto w-full max-w-md overflow-y-auto rounded-3xl border border-white/10 bg-[#11171f]/95 shadow-[0_24px_80px_rgba(0,0,0,.45)] backdrop-blur-md max-h-[min(52vh,28rem)]">
          <div className="flex items-center justify-between px-5 pt-4">
            <p className="text-[11px] font-black uppercase tracking-[.18em] text-lime-400">
              Samouczek {step + 1}/{STEPS.length}
            </p>
            <button type="button" onClick={finish} className="text-xs font-bold text-slate-500 hover:text-white">
              Pomiń
            </button>
          </div>
          <div className="px-5 pb-5 pt-3">
            <TourPreview key={`${step}-${current.demo}`} kind={current.demo} playing={open} />
            <div className="mt-3 flex items-start gap-3">
              <span className="mt-0.5 grid size-10 shrink-0 place-items-center rounded-2xl bg-lime-400 text-slate-950">
                <Icon size={18} />
              </span>
              <div className="min-w-0">
                <h2 id="tour-title" className="text-lg font-black tracking-tight text-white">
                  {current.title}
                </h2>
                <p className="mt-1 text-[13px] leading-5 text-slate-400">{current.body}</p>
              </div>
            </div>
            <div className="mt-4 flex gap-1.5">
              {STEPS.map((_, i) => (
                <span key={i} className={`h-1 flex-1 rounded-full ${i <= step ? "bg-lime-400" : "bg-white/10"}`} />
              ))}
            </div>
            <div className="mt-4 flex gap-2">
              {step > 0 ? (
                <button type="button" onClick={() => setStep((s) => s - 1)} className="button-secondary flex-1 justify-center">
                  Wstecz
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => (last ? finish() : setStep((s) => s + 1))}
                className="button-primary flex-1 justify-center"
              >
                {last ? "Zaczynam" : "Dalej"}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
