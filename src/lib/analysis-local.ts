import type { AnalysisSnapshot } from "@/lib/analysis-snapshot";

export type GoalKind = "cut" | "bulk" | "recomp" | "strength" | "health" | "general";

export function detectGoalKind(text: string): GoalKind {
  const t = text.toLowerCase();
  if (/redukc|schud|zrzuc|tłuszcz|tluszcz|\bcut\b|deficyt|odtłuść|odtlusc/.test(t)) return "cut";
  if (/masa|\bbulk\b|przyty|nabier|surplus|hipertrof/.test(t)) return "bulk";
  if (/rekomp|recomp|sylwetk/.test(t)) return "recomp";
  if (/sił|sil[ae]|strength|przysiad|wycisk|martw|ciężar|ciezar|1rm|rekord/.test(t)) return "strength";
  if (/zdrow|sen|nawodn|nawyk|energia|regener/.test(t)) return "health";
  return "general";
}

function fmt(n: number | null | undefined, unit = "", digits = 1): string {
  if (n == null || !Number.isFinite(n)) return "brak danych";
  const v = digits === 0 ? Math.round(n).toLocaleString("pl-PL") : n.toLocaleString("pl-PL", { maximumFractionDigits: digits });
  return unit ? `${v} ${unit}` : v;
}

function delta(first: number | null | undefined, latest: number | null | undefined, unit: string): string {
  if (first == null || latest == null) return "brak porównania";
  const d = latest - first;
  const sign = d > 0 ? "+" : "";
  return `${fmt(first, unit)} → ${fmt(latest, unit)} (${sign}${fmt(d, unit)})`;
}

/** Analiza na podstawie danych aplikacji — gdy Gemini jest niedostępne. */
export function localAnalysis(snapshot: AnalysisSnapshot, command: string, goal: string): string {
  const kind = detectGoalKind(`${goal}\n${command}`);
  const w = snapshot.body && "weightKg" in snapshot.body ? snapshot.body.weightKg : null;
  const training = snapshot.training;
  const diet = snapshot.diet.last30Days;
  const weekly = training.weeklyFrequencyLast8Weeks;
  const avgWeek =
    weekly.length > 0 ? weekly.reduce((s, x) => s + x.workouts, 0) / weekly.length : 0;
  const targetWeek = snapshot.user.weeklyWorkoutGoal || 4;
  const protein = diet?.protein ?? null;
  const kcal = diet?.kcal ?? null;
  const meanGoalKcal =
    snapshot.diet.weekdayGoals.filter((g) => g.kcal > 0).reduce((s, g, _, arr) => s + g.kcal / arr.length, 0) || null;
  const sleep = snapshot.recovery.sleepAvgMinutesLast14Days;
  const water = snapshot.recovery.waterAvgLast14Days;
  const waterGoal = snapshot.recovery.waterGoalLiters;
  const bestLifts = training.topExercises.filter((e) => Math.abs(e.deltaKg) >= 0.5).slice(0, 5);

  const working: string[] = [];
  const gaps: string[] = [];
  const actions: string[] = [];

  if (training.completedLast30Days > 0) {
    working.push(
      `Ostatnie 30 dni: ${training.completedLast30Days} treningów, ${fmt(training.minutesLast30Days, "min", 0)}, objętość ${fmt(training.volumeLast30Days, "kg", 0)}.`,
    );
  } else {
    gaps.push("Brak ukończonych treningów z ostatnich 30 dni.");
  }
  if (avgWeek + 0.15 >= targetWeek && avgWeek > 0) {
    working.push(`Częstotliwość ~${fmt(avgWeek, "", 1)} / tydzień przy celu ${targetWeek}.`);
  } else if (training.completedLast30Days > 0) {
    gaps.push(`Średnio ${fmt(avgWeek, "", 1)} treningów/tydzień, cel tygodniowy to ${targetWeek}.`);
  }
  if (bestLifts.length) {
    working.push(
      "Progres ciężaru: " +
        bestLifts.map((e) => `${e.name} ${fmt(e.firstMaxKg)} → ${fmt(e.lastMaxKg)} kg`).join("; ") +
        ".",
    );
  }
  if (diet) {
    working.push(
      `Dieta (dni z wpisem, 30 d.): średnio ${fmt(kcal, "kcal", 0)}, T ${fmt(diet.fat)} / W ${fmt(diet.carbs)} / B ${fmt(diet.protein)} g (${diet.daysLogged} dni).`,
    );
    if (meanGoalKcal && kcal != null) {
      const diff = kcal - meanGoalKcal;
      if (Math.abs(diff) > 150) {
        gaps.push(
          `Średnie kcal (${fmt(kcal, "", 0)}) vs cel dnia (~${fmt(meanGoalKcal, "", 0)}): ${diff > 0 ? "+" : ""}${fmt(diff, "kcal", 0)}.`,
        );
      } else {
        working.push("Kalorie z wpisów są blisko celu dnia.");
      }
    }
    if (protein != null && protein < 120) {
      gaps.push(`Białko średnio ${fmt(protein, "g")} — przy większości celów siłowych/sylwetkowych warto celować wyżej.`);
    }
    if (diet.daysLogged < 10) {
      gaps.push("Mało dni z zapisanymi posiłkami — analiza diety jest niepełna.");
    }
  } else {
    gaps.push("Brak wpisów Michy z ostatnich 30 dni (poza urlopem).");
  }

  if (w?.first != null && w.latest != null) {
    const change = w.latest - w.first;
    if (kind === "cut") {
      if (change < -0.3) working.push(`Waga spada: ${delta(w.first, w.latest, "kg")}.`);
      else if (change > 0.3) gaps.push(`Przy celu redukcji waga rośnie: ${delta(w.first, w.latest, "kg")}.`);
      else gaps.push(`Waga stoi w miejscu: ${delta(w.first, w.latest, "kg")}.`);
    } else if (kind === "bulk") {
      if (change > 0.3) working.push(`Waga rośnie: ${delta(w.first, w.latest, "kg")}.`);
      else gaps.push(`Przy celu masy waga nie rośnie: ${delta(w.first, w.latest, "kg")}.`);
    } else {
      working.push(`Waga: ${delta(w.first, w.latest, "kg")}.`);
    }
  } else {
    gaps.push("Brak pomiarów wagi — trudno ocenić sylwetkę.");
  }

  if (sleep != null && sleep < 390) {
    gaps.push(`Sen średnio ${fmt(sleep / 60, "h")} — regeneracja może hamować progres.`);
  } else if (sleep != null) {
    working.push(`Sen ~${fmt(sleep / 60, "h")} / noc.`);
  }
  if (water != null && waterGoal && water + 0.2 < waterGoal) {
    gaps.push(`Woda ${fmt(water, "l")} przy celu ${fmt(waterGoal, "l")}.`);
  }

  if (kind === "cut") {
    actions.push("Utrzymaj deficyt: wpisuj posiłki codziennie i trzymaj średnie kcal poniżej celu dnia.");
    actions.push("Nie schodź mocno z białkiem — celuj w stałe B przy każdym posiłku.");
    actions.push("Zostaw 2–4 treningi siłowe/tydzień, żeby trzymać mięśnie podczas spadku wagi.");
  } else if (kind === "bulk") {
    actions.push("Jedz nadwyżkę: średnie kcal powinny być wyraźnie powyżej celu dnia treningowego.");
    actions.push("Dokładaj ciężar w głównych bojach, gdy seria schodzi czysto.");
    actions.push("Waga +0,2–0,5 kg / tydzień — szybciej zwykle oznacza zbędny tłuszcz.");
  } else if (kind === "strength") {
    actions.push("Trzymaj stałą częstotliwość głównych wzorców (przysiad / wycisk / martwy albo ich warianty).");
    actions.push("Zapisuj ciężar i powtórzenia — EjAj ocenia progres po seriach, nie po samopoczuciu.");
    actions.push("Sen i białko są tu narzędziami siły, nie dodatkiem.");
  } else if (kind === "recomp") {
    actions.push("Kalorie koło celu, białko wysokie, trening siłowy regularny.");
    actions.push("Śledź talię i zdjęcia, nie tylko wagę — przy rekompozycji waga może stać.");
  } else if (kind === "health") {
    actions.push("Ustal minimum: sen 7 h, woda w celu, 3 treningi tygodniowo.");
    actions.push("Zapisuj Michę choćby w 5 dniach tygodnia, żeby było co analizować.");
  } else {
    actions.push("Doprecyzuj cel liczbą i terminem, np. „80 kg do 30 czerwca” albo „przysiad 120 kg”.");
    actions.push(`Dociągaj treningi do ${targetWeek}/tydzień i pilnuj wpisów w Michy.`);
    actions.push("Dodaj aktualny pomiar wagi i obwodów, jeśli minęło dużo czasu.");
  }
  if (training.completedLast30Days === 0) {
    actions.unshift("Dokończ najbliższy trening w harmonogramie — bez sesji analiza siłowa stoi w miejscu.");
  }

  const goalLine = goal.trim() ? goal.trim() : "Brak zapisanego celu — przyjmuję polecenie jako kierunek.";
  const verdictBits: string[] = [];
  if (kind === "cut") verdictBits.push("Kierunek: redukcja.");
  else if (kind === "bulk") verdictBits.push("Kierunek: masa.");
  else if (kind === "strength") verdictBits.push("Kierunek: siła.");
  else if (kind === "recomp") verdictBits.push("Kierunek: rekompozycja.");
  else if (kind === "health") verdictBits.push("Kierunek: zdrowie / regeneracja.");
  else verdictBits.push("Kierunek: ogólny progres na podstawie danych z GYMRAT.");
  if (gaps.length >= 3) verdictBits.push("Dane pokazują luki, które spowalniają cel.");
  else if (working.length >= 3) verdictBits.push("Jest baza, na której można świadomie prowadzić cel.");
  else verdictBits.push("Za mało wpisów, żeby być kategorycznym — poniżej to, co da się wyciągnąć z aplikacji.");

  return [
    `WERDYKT`,
    `${verdictBits.join(" ")} Cel: ${goalLine}`,
    command.trim() && command.trim() !== goal.trim() ? `Polecenie: ${command.trim()}` : "",
    "",
    `CO DZIAŁA`,
    ...(working.length ? working.map((x) => `- ${x}`) : ["- Za mało danych, żeby wskazać mocne strony."]),
    "",
    `LUKI`,
    ...(gaps.length ? gaps.map((x) => `- ${x}`) : ["- Brak wyraźnych luk w dostępnych liczbach."]),
    "",
    `ZALECENIA`,
    ...actions.slice(0, 5).map((x, i) => `${i + 1}. ${x}`),
  ]
    .filter((line) => line !== "")
    .join("\n");
}

export const ANALYSIS_PROMPT = `Jesteś EjAj — analitykiem treningu, diety i sylwetki w aplikacji GYMRAT.
Odpowiadasz po polsku. Pisz PEŁNĄ analizę — nie skracaj, nie ucinaj w połowie zdania ani sekcji. Dokończ każdą część zanim zakończysz.
Wolno Ci opierać się WYŁĄCZNIE na JSON-ie z danymi użytkownika. Nie wymyślaj pomiarów, treningów, posiłków, dat ani liczb, których nie ma w danych. Jeśli czegoś brakuje, napisz że brakuje.
Cel użytkownika jest nadrzędny — cała analiza ma prowadzić pod ten cel.
Kolejność makro zawsze: tłuszcze, potem węglowodany, na końcu białko (T / W / B).

Odpowiedz czystym tekstem w DOKŁADNIE takich sekcjach (nagłówki wielkimi literami, bez markdown):
WERDYKT
Akapit 6-10 zdań: czy dane zbliżają do celu, tempo zmian, co jest największą dźwignią. Wpleć konkretne liczby (waga, kcal, treningi, T/W/B).

CO DZIAŁA
Co najmniej 5 punktów myślnikami. Każdy punkt z liczbą z danych (nie ogólnik).

LUKI
Co najmniej 5 punktów myślnikami. Co hamuje cel, czego brakuje w logach, gdzie trend idzie pod prąd.

ZALECENIA
6-8 ponumerowanych kroków na najbliższy tydzień. Każdy krok: co zrobić, dlaczego (odwołanie do liczby z danych), jak sprawdzić za 7 dni.

Zasada kończenia: ostatnia linia ZALECENIA ma być dokończonym zdaniem. Nigdy nie zostawiaj odpowiedzi w połowie.`;
