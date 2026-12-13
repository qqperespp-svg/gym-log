"use client";

import { useEffect, useState } from "react";
import {
  BarChart3,
  BookOpen,
  Dumbbell,
  LayoutDashboard,
  Sparkles,
  UtensilsCrossed,
  Ruler,
  Settings,
  CheckCircle2,
} from "lucide-react";

const STORAGE_KEY = "gymrat:tour-v1";
const EVENT = "gymrat:start-tour";

export function startAppTour() {
  window.dispatchEvent(new Event(EVENT));
}

const STEPS = [
  {
    icon: BookOpen,
    title: "Witaj w GYMRAT",
    body: "To krótki przewodnik po aplikacji. Pięć zakładek na dole to cała mapa: Dziś, Trening, Micha, Postępy i Więcej. Możesz wrócić tutaj w każdej chwili z menu Więcej.",
  },
  {
    icon: LayoutDashboard,
    title: "Dziś — centrum dnia",
    body: "Tu zaczynasz. Widać trening do otwarcia, makro z Mchy, wodę, sen i wagę. Najpierw zrób jedną rzecz — otwórz sesję albo dodaj posiłek. Reszta kafelków jest niżej i możesz je poukładać.",
  },
  {
    icon: Dumbbell,
    title: "Trening: Sesje, Programy, Ćwiczenia",
    body: "Zakładka Trening ma trzy widoki. Sesje to kalendarz i start. Programy to gotowe zestawy — jednym tapnięciem stawiasz cały trening. Ćwiczenia to biblioteka ruchów; przy każdym możesz zrobić zdjęcie ustawienia sprzętu.",
  },
  {
    icon: Dumbbell,
    title: "Jak logować serię",
    body: "Otwórz sesję, wpisz ciężar i powtórzenia, odhacz serię. Aplikacja zapisuje na bieżąco. Na dole ekranu sesji chowa się nawigacja, żeby nic nie zasłaniało pola kg. Po ostatniej serii zakończ trening.",
  },
  {
    icon: UtensilsCrossed,
    title: "Micha — jedzenie",
    body: "Dziennik pokazuje spożycie vs cel. Dodajesz produkt z katalogu, skanera kodu, zdjęcia talerza albo przepisu. Cele tygodnia i TDEE są w zakładce Cele. Mieszanki (garnek → ile zjadłeś) znajdziesz w Narzędziach.",
  },
  {
    icon: BarChart3,
    title: "Postępy: siła i ciało",
    body: "Siła to wykres objętości i maxa na ćwiczenie — szukaj, sortuj Częste / Ostatnie / A–Z. Ciało to waga, obwody i zdjęcia sylwetki. Raporty dają PDF. EjAj czyta Twoje dane i odpowiada pod Twój cel.",
  },
  {
    icon: Ruler,
    title: "Ciało, sen i woda",
    body: "Pomiary zapisujesz w Postępy → Ciało. Sen i nawodnienie są w Więcej, a skrót widzisz już na Dziś. Woda ma dzienny cel. Sen przychodzi z Google Fit, gdy połączysz integrację w Ustawieniach.",
  },
  {
    icon: Sparkles,
    title: "EjAj — analiza",
    body: "W Postępy → EjAj zapisz cel (np. siła, redukcja). Agent patrzy na treningi, Michę, ciało, sen i wodę — nie zgaduje. Pytaj konkretnie: „czy biorę za mało białka w dni treningowe?”",
  },
  {
    icon: Settings,
    title: "Ustawienia i kopia",
    body: "Więcej → Ustawienia: język, motyw, przypomnienia, Google Fit, eksport JSON. Dolny przycisk Więcej to lista, nie skrót do ustawień. Kolor motywu zmieniasz tutaj, nie w menu.",
  },
  {
    icon: CheckCircle2,
    title: "Gotowe. Czas na pierwszy ruch",
    body: "Zaplanuj trening albo zjedz pierwszy wpis w Michy. Samouczek możesz odpalić ponownie z Więcej. Liczby zaokrąglamy do 1 miejsca po przecinku — bez 1862,499999.",
  },
];

export function AppTour() {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(0);

  useEffect(() => {
    try {
      if (!localStorage.getItem(STORAGE_KEY)) setOpen(true);
    } catch {
      // brak storage — pokaż raz w tej sesji
      setOpen(true);
    }
    const start = () => {
      setStep(0);
      setOpen(true);
    };
    window.addEventListener(EVENT, start);
    return () => window.removeEventListener(EVENT, start);
  }, []);

  function finish() {
    try {
      localStorage.setItem(STORAGE_KEY, "1");
    } catch {
      // ignoruj
    }
    setOpen(false);
    setStep(0);
  }

  if (!open) return null;
  const current = STEPS[step]!;
  const Icon = current.icon;
  const last = step === STEPS.length - 1;

  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/75 p-4 backdrop-blur-sm sm:items-center" role="dialog" aria-modal="true" aria-labelledby="tour-title">
      <div className="w-full max-w-md overflow-hidden rounded-3xl border border-white/10 bg-[#11171f] shadow-[0_24px_80px_rgba(0,0,0,.45)]">
        <div className="flex items-center justify-between px-5 pt-4">
          <p className="text-[11px] font-black uppercase tracking-[.18em] text-lime-400">
            Samouczek {step + 1}/{STEPS.length}
          </p>
          <button type="button" onClick={finish} className="text-xs font-bold text-slate-500 hover:text-white">
            Pomiń
          </button>
        </div>
        <div className="px-5 pb-5 pt-4">
          <span className="mb-4 grid size-12 place-items-center rounded-2xl bg-lime-400 text-slate-950">
            <Icon size={22} />
          </span>
          <h2 id="tour-title" className="text-xl font-black tracking-tight text-white">
            {current.title}
          </h2>
          <p className="mt-2 text-sm leading-6 text-slate-400">{current.body}</p>
          <div className="mt-5 flex gap-1.5">
            {STEPS.map((_, i) => (
              <span
                key={i}
                className={`h-1 flex-1 rounded-full ${i <= step ? "bg-lime-400" : "bg-white/10"}`}
              />
            ))}
          </div>
          <div className="mt-5 flex gap-2">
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
  );
}
