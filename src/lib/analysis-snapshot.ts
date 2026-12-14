import { and, asc, desc, eq, gte } from "drizzle-orm";
import { db } from "@/db";
import {
  dietGoals,
  dietLogs,
  dietVacations,
  exercises,
  exerciseSets,
  fitnessLogs,
  sleepLogs,
  userSettings,
  waterLogs,
  workouts,
} from "@/db/schema";
import { listBodyMeasurements, listProgressPhotos } from "@/lib/body-guard";
import { dayKey } from "@/lib/body-metrics";
import { WEEKDAYS, isVacationDay, kcalFromGoal } from "@/lib/diet";
import { isFlagOn } from "@/lib/utils";

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function daysAgo(n: number): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - n);
  return d;
}

/** Zwięzły zrzut danych użytkownika — bez zdjęć i bez surowych serii. */
export async function buildAnalysisSnapshot(userId: number, weeklyGoal: number, userName: string) {
  const since90 = daysAgo(90);
  const since30 = daysAgo(30);
  const since14 = daysAgo(14);

  const [settingsRow] = await db.select().from(userSettings).where(eq(userSettings.userId, userId)).limit(1);
  const [
    workoutRows,
    goals,
    logs,
    measurements,
    photos,
    vacationRows,
    water,
    sleep,
    steps,
  ] = await Promise.all([
    db
      .select({
        id: workouts.id,
        title: workouts.title,
        date: workouts.date,
        status: workouts.status,
        durationMinutes: workouts.durationMinutes,
        exercise: exercises.name,
        reps: exerciseSets.reps,
        weight: exerciseSets.weight,
        completed: exerciseSets.completed,
        setId: exerciseSets.id,
      })
      .from(workouts)
      .leftJoin(exercises, eq(exercises.workoutId, workouts.id))
      .leftJoin(exerciseSets, eq(exerciseSets.exerciseId, exercises.id))
      .where(and(eq(workouts.userId, userId), gte(workouts.date, since90)))
      .orderBy(asc(workouts.date)),
    db.select().from(dietGoals).where(eq(dietGoals.userId, userId)),
    db
      .select()
      .from(dietLogs)
      .where(and(eq(dietLogs.userId, userId), gte(dietLogs.date, since90)))
      .orderBy(asc(dietLogs.date)),
    listBodyMeasurements(userId, "asc"),
    listProgressPhotos(userId, "asc"),
    db.select().from(dietVacations).where(eq(dietVacations.userId, userId)),
    db
      .select()
      .from(waterLogs)
      .where(and(eq(waterLogs.userId, userId), gte(waterLogs.date, since14)))
      .orderBy(desc(waterLogs.date)),
    db
      .select()
      .from(sleepLogs)
      .where(and(eq(sleepLogs.userId, userId), gte(sleepLogs.date, since14)))
      .orderBy(desc(sleepLogs.date)),
    db
      .select()
      .from(fitnessLogs)
      .where(and(eq(fitnessLogs.userId, userId), gte(fitnessLogs.date, since14)))
      .orderBy(desc(fitnessLogs.date)),
  ]);

  const completed = workoutRows.filter((r) => r.status === "completed");
  const sessions = new Map<
    number,
    { date: Date; title: string; duration: number; volume: number; sets: number }
  >();
  const exerciseTrend = new Map<string, { firstMax: number; lastMax: number; sessions: number; lastDate: string }>();
  const sessionExerciseMax = new Map<string, number>();

  for (const row of completed) {
    const session = sessions.get(row.id) ?? {
      date: row.date,
      title: row.title,
      duration: row.durationMinutes,
      volume: 0,
      sets: 0,
    };
    if (row.setId) {
      session.sets += 1;
      if (isFlagOn(row.completed) || row.status === "completed") {
        session.volume += (row.reps ?? 0) * (row.weight ?? 0);
      }
      if (row.exercise) {
        const key = `${row.id}::${row.exercise}`;
        sessionExerciseMax.set(key, Math.max(sessionExerciseMax.get(key) ?? 0, row.weight ?? 0));
      }
    }
    sessions.set(row.id, session);
  }

  const seenSessionExercise = new Set<string>();
  for (const row of completed) {
    if (!row.exercise || !row.setId) continue;
    const sessionKey = `${row.id}::${row.exercise}`;
    if (seenSessionExercise.has(sessionKey)) continue;
    seenSessionExercise.add(sessionKey);
    const max = sessionExerciseMax.get(sessionKey) ?? 0;
    const cur = exerciseTrend.get(row.exercise) ?? {
      firstMax: max,
      lastMax: max,
      sessions: 0,
      lastDate: dayKey(row.date),
    };
    if (cur.sessions === 0) cur.firstMax = max;
    cur.lastMax = max;
    cur.sessions += 1;
    cur.lastDate = dayKey(row.date);
    exerciseTrend.set(row.exercise, cur);
  }

  const sessionList = Array.from(sessions.values()).sort((a, b) => a.date.getTime() - b.date.getTime());
  const last30Sessions = sessionList.filter((s) => s.date >= since30);
  const weekBuckets = new Map<string, number>();
  for (const s of sessionList) {
    const d = new Date(s.date.getFullYear(), s.date.getMonth(), s.date.getDate());
    const day = d.getDay();
    const diff = day === 0 ? -6 : 1 - day;
    d.setDate(d.getDate() + diff);
    const key = dayKey(d);
    weekBuckets.set(key, (weekBuckets.get(key) ?? 0) + 1);
  }

  const topExercises = Array.from(exerciseTrend.entries())
    .sort((a, b) => b[1].sessions - a[1].sessions)
    .slice(0, 10)
    .map(([name, t]) => ({
      name,
      sessions: t.sessions,
      firstMaxKg: round1(t.firstMax),
      lastMaxKg: round1(t.lastMax),
      deltaKg: round1(t.lastMax - t.firstMax),
      lastDate: t.lastDate,
    }));

  const nonVacationLogs = logs.filter((l) => !isVacationDay(l.date, vacationRows));
  const logs30 = nonVacationLogs.filter((l) => l.date >= since30);
  const byDay = new Map<string, { kcal: number; protein: number; fat: number; carbs: number }>();
  for (const l of logs30) {
    const key = dayKey(l.date);
    const cur = byDay.get(key) ?? { kcal: 0, protein: 0, fat: 0, carbs: 0 };
    cur.kcal += l.kcal ?? 0;
    cur.protein += l.protein ?? 0;
    cur.fat += l.fat ?? 0;
    cur.carbs += l.carbs ?? 0;
    byDay.set(key, cur);
  }
  const dietDays = Array.from(byDay.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([date, v]) => ({
      date,
      kcal: Math.round(v.kcal),
      fat: round1(v.fat),
      carbs: round1(v.carbs),
      protein: round1(v.protein),
    }));
  const dietAvg = dietDays.length
    ? {
        kcal: Math.round(dietDays.reduce((s, d) => s + d.kcal, 0) / dietDays.length),
        fat: round1(dietDays.reduce((s, d) => s + d.fat, 0) / dietDays.length),
        carbs: round1(dietDays.reduce((s, d) => s + d.carbs, 0) / dietDays.length),
        protein: round1(dietDays.reduce((s, d) => s + d.protein, 0) / dietDays.length),
        daysLogged: dietDays.length,
      }
    : null;

  const goalByWeekday = WEEKDAYS.map(({ n, label }) => {
    const g = goals.find((row) => row.weekday === n);
    return g
      ? {
          weekday: label,
          kcal: kcalFromGoal(g),
          fat: round1(g.fat),
          carbs: round1(g.carbs),
          protein: round1(g.protein),
          trainingDay: g.trainingDay === 1,
        }
      : { weekday: label, kcal: 0, fat: 0, carbs: 0, protein: 0, trainingDay: false };
  });

  const weights = measurements.filter((m) => m.weightKg != null);
  const first = measurements[0] ?? null;
  const latest = measurements[measurements.length - 1] ?? null;
  const firstW = weights[0] ?? null;
  const lastW = weights[weights.length - 1] ?? null;
  const recentWeights = weights.slice(-8).map((m) => ({ date: dayKey(m.date), kg: round1(m.weightKg ?? 0) }));

  const body = latest
    ? {
        firstDate: first ? dayKey(first.date) : null,
        latestDate: dayKey(latest.date),
        weightKg: { first: firstW?.weightKg ?? null, latest: lastW?.weightKg ?? null },
        waistCm: { first: first?.waistCm ?? null, latest: latest.waistCm },
        chestCm: { first: first?.chestCm ?? null, latest: latest.chestCm },
        hipCm: { first: first?.hipCm ?? null, latest: latest.hipCm },
        thighCm: { first: first?.thighCm ?? null, latest: latest.thighCm },
        bicepsCm: { first: first?.bicepsCm ?? null, latest: latest.bicepsCm },
        calfCm: { first: first?.calfCm ?? null, latest: latest.calfCm },
        heightCm: latest.heightCm ?? first?.heightCm ?? null,
        entries: measurements.length,
        photos: photos.filter((p) => p.photo).length,
        recentWeights,
      }
    : { entries: 0, photos: photos.filter((p) => p.photo).length, recentWeights: [] };

  const avg = (nums: number[]) => (nums.length ? round1(nums.reduce((a, b) => a + b, 0) / nums.length) : null);

  return {
    generatedAt: new Date().toISOString(),
    user: { name: userName, weeklyWorkoutGoal: weeklyGoal },
    goal: settingsRow?.analysisGoal ?? null,
    training: {
      completedLast90Days: sessionList.length,
      completedLast30Days: last30Sessions.length,
      minutesLast30Days: last30Sessions.reduce((s, x) => s + x.duration, 0),
      volumeLast30Days: Math.round(last30Sessions.reduce((s, x) => s + x.volume, 0)),
      weeklyFrequencyLast8Weeks: Array.from(weekBuckets.entries())
        .sort((a, b) => a[0].localeCompare(b[0]))
        .slice(-8)
        .map(([weekStart, count]) => ({ weekStart, workouts: count })),
      recentSessions: sessionList.slice(-8).map((s) => ({
        date: dayKey(s.date),
        title: s.title,
        minutes: s.duration,
        sets: s.sets,
        volume: Math.round(s.volume),
      })),
      topExercises,
    },
    diet: {
      last30Days: dietAvg,
      last7Days: dietDays.slice(-7),
      weekdayGoals: goalByWeekday,
      vacationRanges: vacationRows.map((v) => ({
        from: dayKey(v.startDate),
        to: dayKey(v.endDate),
        note: v.note,
      })),
    },
    body,
    recovery: {
      waterGoalLiters: settingsRow?.waterGoal ?? 2.5,
      waterAvgLast14Days: avg(water.map((w) => w.liters)),
      sleepAvgMinutesLast14Days: avg(sleep.map((s) => s.totalMinutes)),
      stepsAvgLast14Days: avg(steps.map((s) => s.steps)),
    },
  };
}

export type AnalysisSnapshot = Awaited<ReturnType<typeof buildAnalysisSnapshot>>;
