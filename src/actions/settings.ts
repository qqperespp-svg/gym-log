"use server";

import { db } from "@/db";
import {
  bodyMeasurements,
  dietGoals,
  dietLogs,
  foodProducts,
  progressPhotos,
  userSettings,
  waterLogs,
  workouts,
} from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { WEEKDAYS, gramsFromKcalPercents, kcalFromMacros } from "@/lib/diet";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

const ACCENTS = [
  "lime",
  "sky",
  "violet",
  "rose",
  "amber",
  "emerald",
  "cyan",
  "fuchsia",
  "orange",
  "teal",
  "indigo",
  "gold",
];

/** Zapisuje ustawienia użytkownika. Pola, których nie ma w formularzu, zostają bez zmian. */
export async function saveSettingsAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const [current] = await db.select().from(userSettings).where(eq(userSettings.userId, user.id)).limit(1);
  const lang = formData.has("lang")
    ? String(formData.get("lang") ?? "pl") === "en"
      ? "en"
      : "pl"
    : current?.lang === "en"
      ? "en"
      : "pl";
  const theme = formData.has("theme")
    ? String(formData.get("theme") ?? "dark") === "light"
      ? "light"
      : "dark"
    : current?.theme === "light"
      ? "light"
      : "dark";
  const accentRaw = formData.has("accent") ? String(formData.get("accent") ?? "lime") : (current?.accent ?? "lime");
  const safeAccent = ACCENTS.includes(accentRaw) ? accentRaw : "lime";
  const waterGoal = formData.has("waterGoal")
    ? Math.min(Math.max(Number(formData.get("waterGoal")) || 2.5, 0.5), 10)
    : (current?.waterGoal ?? 2.5);
  let remindersJson = current?.reminders ?? "[]";
  if (formData.has("reminder1") || formData.has("reminder2") || formData.has("reminder3") || formData.has("reminder4")) {
    const reminders: string[] = [];
    for (let i = 1; i <= 4; i++) {
      const t = String(formData.get(`reminder${i}`) ?? "").trim();
      if (t) reminders.push(t);
    }
    remindersJson = JSON.stringify(reminders);
  }
  await db
    .insert(userSettings)
    .values({
      userId: user.id,
      lang,
      theme,
      accent: safeAccent,
      waterGoal,
      reminders: remindersJson,
    })
    .onConflictDoUpdate({
      target: userSettings.userId,
      set: { lang, theme, accent: safeAccent, waterGoal, reminders: remindersJson, updatedAt: new Date() },
    });
  revalidatePath("/");
  revalidatePath("/settings");
  revalidatePath("/dashboard");
  redirect("/settings?saved=1");
}

/** TDEE: wylicza i zapisuje cele makro/kcal dla wszystkich dni tygodnia.
 *  Dni oznaczone jako „treningowe" dostają podwyższoną kalorykę; proporcje
 *  makro (białko/węglowodany/tłuszcze w % kalorii) są przeliczane na gramy. */
export async function saveTdeeAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const sex = String(formData.get("sex") ?? "m") === "f" ? "f" : "m";
  const age = Math.max(10, Math.min(100, Number(formData.get("age")) || 30));
  const height = Math.max(120, Math.min(230, Number(formData.get("height")) || 175));
  const weight = Math.max(30, Math.min(300, Number(formData.get("weight")) || 80));
  const activity = Number(formData.get("activity")) || 1.4;
  const goal = String(formData.get("goal") ?? "maintain"); // lose | maintain | gain
  const proteinPct = Math.max(5, Math.min(70, Number(formData.get("proteinPct")) || 30));
  const carbsPct = Math.max(5, Math.min(80, Number(formData.get("carbsPct")) || 40));
  const fatPct = Math.max(5, Math.min(70, Number(formData.get("fatPct")) || 30));
  const trainingBonus = Math.max(0, Math.min(800, Math.round(Number(formData.get("trainingBonus")) || 0)));

  const bmr =
    sex === "m"
      ? 10 * weight + 6.25 * height - 5 * age + 5
      : 10 * weight + 6.25 * height - 5 * age - 161;
  let base = bmr * activity;
  if (goal === "lose") base -= 400;
  if (goal === "gain") base += 300;
  const restKcal = Math.round(base / 10) * 10;
  const trainingKcal = restKcal + trainingBonus;

  const macros = (kcal: number) =>
    gramsFromKcalPercents(kcal, { protein: proteinPct, fat: fatPct, carbs: carbsPct });

  // Istniejące flagi treningowy/wolny per dzień tygodnia.
  const existing = await db.select().from(dietGoals).where(eq(dietGoals.userId, user.id));
  const trainingByDay = new Map(existing.map((g) => [g.weekday, g.trainingDay === 1]));

  for (const { n } of WEEKDAYS) {
    const isTraining = trainingByDay.get(n) ?? false;
    const kcal = isTraining ? trainingKcal : restKcal;
    const proteinKey = isTraining ? "trainingProtein" : "restProtein";
    const fatKey = isTraining ? "trainingFat" : "restFat";
    const carbsKey = isTraining ? "trainingCarbs" : "restCarbs";
    const manualProtein = Number(formData.get(proteinKey));
    const manualFat = Number(formData.get(fatKey));
    const manualCarbs = Number(formData.get(carbsKey));
    const useManual = [manualProtein, manualFat, manualCarbs].every((v) => Number.isFinite(v) && v > 0);
    const m = useManual
      ? { protein: manualProtein, fat: manualFat, carbs: manualCarbs }
      : macros(kcal);
    const kcalGoal = kcalFromMacros(m.protein, m.fat, m.carbs);
    await db
      .insert(dietGoals)
      .values({
        userId: user.id,
        weekday: n,
        protein: m.protein,
        fat: m.fat,
        carbs: m.carbs,
        kcalGoal,
        trainingDay: isTraining ? 1 : 0,
        meals: 3,
        mealNames: JSON.stringify(["Śniadanie", "Obiad", "Kolacja"]),
      })
      .onConflictDoUpdate({
        target: [dietGoals.userId, dietGoals.weekday],
        set: {
          protein: m.protein,
          fat: m.fat,
          carbs: m.carbs,
          kcalGoal,
          trainingDay: isTraining ? 1 : 0,
          meals: 3,
          mealNames: JSON.stringify(["Śniadanie", "Obiad", "Kolacja"]),
          updatedAt: new Date(),
        },
      });
  }
  revalidatePath("/micha");
  revalidatePath("/settings");
  redirect("/micha?saved=1");
}

/** Eksport danych użytkownika jako JSON (do pobrania). */
export async function exportDataAction(): Promise<string> {
  const user = await requireUser();
  const { listBodyMeasurements, listProgressPhotos } = await import("@/lib/body-guard");
  const [measurements, meals, goals, products, water, photos, workoutsRows] = await Promise.all([
    listBodyMeasurements(user.id, "asc"),
    db.select().from(dietLogs).where(eq(dietLogs.userId, user.id)),
    db.select().from(dietGoals).where(eq(dietGoals.userId, user.id)),
    db.select().from(foodProducts).where(eq(foodProducts.userId, user.id)),
    db.select().from(waterLogs).where(eq(waterLogs.userId, user.id)),
    listProgressPhotos(user.id, "asc"),
    db.select().from(workouts).where(eq(workouts.userId, user.id)),
  ]);
  const payload = {
    exportedAt: new Date().toISOString(),
    version: 1,
    user: { name: user.name, email: user.email },
    measurements,
    dietLogs: meals,
    dietGoals: goals,
    customProducts: products,
    waterLogs: water,
    progressPhotos: photos,
    workouts: workoutsRows,
  };
  return JSON.stringify(payload, null, 2);
}

/** Import danych z JSON (nadpisuje dane użytkownika w zakresie diet/ciało). */
export async function importDataAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const raw = String(formData.get("data") ?? "").trim();
  if (!raw) redirect("/settings");
  let parsed: any;
  try {
    parsed = JSON.parse(raw);
  } catch {
    redirect("/settings?error=1");
  }

  if (Array.isArray(parsed.measurements) && parsed.measurements.length > 0) {
    const { archiveMeasurement, listBodyMeasurements } = await import("@/lib/body-guard");
    const existing = await listBodyMeasurements(user.id, "asc");
    for (const row of existing) {
      await archiveMeasurement(row, "import").catch(() => {});
    }
    for (const m of parsed.measurements) {
      const date = m.date ? new Date(m.date) : new Date();
      const duplicate = existing.some(
        (row) =>
          row.date.getTime() === date.getTime() &&
          row.weightKg === (m.weightKg ?? null) &&
          row.waistCm === (m.waistCm ?? null),
      );
      if (duplicate) continue;
      await db.insert(bodyMeasurements).values({
        userId: user.id,
        weightKg: m.weightKg ?? null,
        heightCm: m.heightCm ?? null,
        chestCm: m.chestCm ?? null,
        waistCm: m.waistCm ?? null,
        hipCm: m.hipCm ?? null,
        thighCm: m.thighCm ?? null,
        bicepsCm: m.bicepsCm ?? null,
        calfCm: m.calfCm ?? null,
        date,
      });
    }
  }
  if (Array.isArray(parsed.progressPhotos) && parsed.progressPhotos.length > 0) {
    const { archivePhoto, listProgressPhotos } = await import("@/lib/body-guard");
    const existingPhotos = await listProgressPhotos(user.id, "asc");
    for (const row of existingPhotos) {
      await archivePhoto(row, "import").catch(() => {});
    }
    for (const p of parsed.progressPhotos) {
      if (!p?.photo) continue;
      if (existingPhotos.some((row) => row.photo === p.photo)) continue;
      await db.insert(progressPhotos).values({
        userId: user.id,
        photo: String(p.photo),
        note: p.note ?? null,
        date: p.date ? new Date(p.date) : new Date(),
      });
    }
  }
  if (Array.isArray(parsed.dietLogs) && parsed.dietLogs.length > 0) {
    await db.delete(dietLogs).where(eq(dietLogs.userId, user.id));
    for (const l of parsed.dietLogs) {
      await db.insert(dietLogs).values({
        userId: user.id,
        date: l.date ? new Date(l.date) : new Date(),
        protein: l.protein ?? 0,
        fat: l.fat ?? 0,
        carbs: l.carbs ?? 0,
        kcal: l.kcal ?? kcalFromMacros(l.protein ?? 0, l.fat ?? 0, l.carbs ?? 0),
        grams: l.grams ? Number(l.grams) : 100,
        mealNumber: l.mealNumber ?? null,
        note: l.note ?? null,
      });
    }
  }
  if (Array.isArray(parsed.dietGoals)) {
    for (const g of parsed.dietGoals) {
      if (!g.weekday) continue;
      await db
        .insert(dietGoals)
        .values({
          userId: user.id,
          weekday: g.weekday,
          protein: g.protein ?? 0,
          fat: g.fat ?? 0,
          carbs: g.carbs ?? 0,
          kcalGoal: g.kcalGoal ?? 0,
          trainingDay: g.trainingDay ?? 0,
          meals: g.meals ?? 3,
          mealNames: g.mealNames ?? null,
        })
        .onConflictDoUpdate({
          target: [dietGoals.userId, dietGoals.weekday],
          set: { protein: g.protein ?? 0, fat: g.fat ?? 0, carbs: g.carbs ?? 0, kcalGoal: g.kcalGoal ?? 0, trainingDay: g.trainingDay ?? 0, meals: g.meals ?? 3, mealNames: g.mealNames ?? null },
        });
    }
  }
  if (Array.isArray(parsed.waterLogs) && parsed.waterLogs.length > 0) {
    await db.delete(waterLogs).where(eq(waterLogs.userId, user.id));
    for (const w of parsed.waterLogs) {
      await db.insert(waterLogs).values({
        userId: user.id,
        date: w.date ? new Date(w.date) : new Date(),
        liters: w.liters ?? 0,
      });
    }
  }
  revalidatePath("/settings");
  revalidatePath("/micha");
  revalidatePath("/body");
  redirect("/settings?saved=1");
}
