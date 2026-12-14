"use server";

import { db } from "@/db";
import { bodyMeasurements, fitnessLogs, integrations, sleepLogs, userSettings } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { and, eq, gte, isNull, lte } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

type GfitSource = {
  dataStreamId: string;
  dataStreamName?: string;
  type?: string;
  application?: { packageName?: string; name?: string };
  device?: { manufacturer?: string; model?: string };
};

function sourceHaystack(ds: GfitSource) {
  return [
    ds.dataStreamId,
    ds.dataStreamName,
    ds.application?.name,
    ds.application?.packageName,
    ds.device?.manufacturer,
    ds.device?.model,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

function scoreStepSource(ds: GfitSource): number {
  const s = sourceHaystack(ds);
  if (/xiaomi|mi fitness|mifitness|huami|zepp|amazfit|mi band|redmi watch/.test(s)) return 100;
  if (/health_connect|health_platform|restore_health_connect|healthdata/.test(s)) return 95;
  if (s.includes("estimated_steps")) return 5;
  if (s.includes("merge_step_deltas")) return 25;
  if (/samsung|garmin|fitbit|huawei|polar|coros|suunto/.test(s)) return 80;
  if (ds.type === "raw" || ds.dataStreamId.startsWith("raw:")) return 45;
  return 15;
}

function isXiaomiSource(ds: GfitSource) {
  return /xiaomi|mi fitness|mifitness|huami|zepp|amazfit|mi band|redmi/.test(sourceHaystack(ds));
}

function isFitMergeSource(ds: GfitSource) {
  const s = sourceHaystack(ds);
  return s.includes("estimated_steps") || s.includes("merge_step_deltas");
}

function isPhoneSource(ds: GfitSource) {
  const s = sourceHaystack(ds);
  return /samsung|huawei|honor|oneplus|pixel|EML-|SM-A|SM-G|SM-S|SM-N/.test(s);
}

function isWatchLikeSource(ds: GfitSource) {
  if (isFitMergeSource(ds) || isPhoneSource(ds)) return false;
  const s = sourceHaystack(ds);
  return (
    isXiaomiSource(ds) ||
    /health_connect|health connect|health_platform|restore_health_connect|healthdata/.test(s)
  );
}

const XIAOMI_MAX_ID = "gymrat:xiaomi-max";

function ymdFromMillis(ms: number, tzOffsetMin: number): string {
  const local = new Date(ms + tzOffsetMin * 60000);
  return `${local.getUTCFullYear()}-${String(local.getUTCMonth() + 1).padStart(2, "0")}-${String(local.getUTCDate()).padStart(2, "0")}`;
}

function noonFromYmd(ymd: string, tzOffsetMin: number): Date {
  const [y, m, d] = ymd.split("-").map(Number);
  const utcMidnight = Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1);
  return new Date(utcMidnight - tzOffsetMin * 60000 + 12 * 3600000);
}

type StepPoint = {
  startTimeNanos?: string;
  endTimeNanos?: string;
  value?: Array<{ intVal?: number; fpVal?: number }>;
};

function pointVal(p: StepPoint) {
  return Number(p.value?.[0]?.intVal ?? p.value?.[0]?.fpVal ?? 0);
}

function pointMillis(p: StepPoint): number | null {
  const raw = p.endTimeNanos ?? p.startTimeNanos;
  if (!raw) return null;
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return null;
  if (n > 1e16) return n / 1e6;
  if (n > 1e11) return n;
  if (n > 1e8) return n * 1000;
  return null;
}

function toNanos(ms: number): string {
  return (BigInt(Math.floor(ms)) * BigInt(1_000_000)).toString();
}

async function fetchDatasetPoints(
  access: string,
  sourceId: string,
  start: number,
  end: number,
): Promise<StepPoint[]> {
  const CHUNK = 2 * 86400000;
  if (end - start > CHUNK + 120000) {
    const ranges: Array<[number, number]> = [];
    for (let t = start; t < end; t += CHUNK) ranges.push([t, Math.min(t + CHUNK, end)]);
    const points: StepPoint[] = [];
    for (let i = 0; i < ranges.length; i += 4) {
      const batch = await Promise.all(
        ranges.slice(i, i + 4).map(([a, b]) => fetchDatasetPoints(access, sourceId, a, b)),
      );
      for (const part of batch) points.push(...part);
    }
    return points;
  }
  const base = `https://www.googleapis.com/fitness/v1/users/me/dataSources/${encodeURIComponent(sourceId)}/datasets/${toNanos(start)}-${toNanos(end)}`;
  const points: StepPoint[] = [];
  let pageToken: string | undefined;
  for (let i = 0; i < 40; i++) {
    const params = new URLSearchParams({ limit: "1000" });
    if (pageToken) params.set("pageToken", pageToken);
    const res = await fetch(`${base}?${params}`, { headers: { Authorization: `Bearer ${access}` } });
    if (!res.ok) break;
    const data = (await res.json()) as { point?: StepPoint[]; nextPageToken?: string };
    points.push(...(data.point ?? []));
    pageToken = data.nextPageToken || undefined;
    if (!pageToken) break;
  }
  return points;
}

function mergeMax(a: Map<string, number>, b: Map<string, number>) {
  const out = new Map(a);
  for (const [k, v] of b) out.set(k, Math.max(out.get(k) ?? 0, v));
  return out;
}

async function listStepSources(access: string): Promise<GfitSource[]> {
  const urls = [
    "https://www.googleapis.com/fitness/v1/users/me/dataSources",
    "https://www.googleapis.com/fitness/v1/users/me/dataSources?dataTypeName=com.google.step_count.delta",
    "https://www.googleapis.com/fitness/v1/users/me/dataSources?dataTypeName=com.google.step_count.cumulative",
  ];
  const rows = await Promise.all(
    urls.map(async (url) => {
      const res = await fetch(url, { headers: { Authorization: `Bearer ${access}` } });
      if (!res.ok) return [] as GfitSource[];
      const data = (await res.json()) as { dataSource?: GfitSource[] };
      return data.dataSource ?? [];
    }),
  );
  const byId = new Map<string, GfitSource>();
  for (const ds of rows.flat()) {
    if (!ds.dataStreamId) continue;
    const hay = `${ds.dataStreamId} ${ds.dataStreamName ?? ""}`.toLowerCase();
    if (!/step_count|step count|steps/.test(hay)) continue;
    byId.set(ds.dataStreamId, ds);
  }
  return [...byId.values()];
}

function labelStepSource(ds: GfitSource, today?: number): string {
  const s = sourceHaystack(ds);
  const device = [ds.device?.manufacturer, ds.device?.model].filter(Boolean).join(" ");
  const raw = ds.type === "raw" || ds.dataStreamId.startsWith("raw:");
  let head = ds.application?.name || ds.application?.packageName || "Google Fit";
  if (/xiaomi|mi fitness|mifitness|huami|zepp|amazfit|mi band|redmi/.test(s)) head = "Mi Fitness";
  else if (/health_connect|health_platform|restore_health_connect|healthdata/.test(s)) head = "Health Connect";
  if (ds.dataStreamId.includes("estimated_steps")) head = "Google Fit · estymata";
  if (ds.dataStreamId.includes("merge_step_deltas")) head = "Google Fit · scalone";
  const bits = [head, raw ? "surowe" : "pochodne"];
  if (device) bits.push(device);
  else if (ds.dataStreamName && !/step|delta|merge|estimated|cumulative/i.test(ds.dataStreamName)) {
    bits.push(ds.dataStreamName);
  }
  if (today != null) bits.push(`${today.toLocaleString("pl-PL")} dziś`);
  return bits.join(" · ");
}

async function rawStepsByDay(
  access: string,
  sourceId: string,
  start: number,
  end: number,
  tzOffsetMin: number,
): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  const points = await fetchDatasetPoints(access, sourceId, start, end);
  const grouped = new Map<string, Array<{ t: number; n: number }>>();
  for (const p of points) {
    const t = pointMillis(p);
    if (t == null) continue;
    const n = pointVal(p);
    if (n <= 0) continue;
    const ymd = ymdFromMillis(t, tzOffsetMin);
    const row = grouped.get(ymd) ?? [];
    row.push({ t, n });
    grouped.set(ymd, row);
  }
  const cumulative = sourceId.includes("cumulative");
  for (const [ymd, row] of grouped) {
    row.sort((a, b) => a.t - b.t);
    const seen = new Set<string>();
    let sum = 0;
    let last = 0;
    let max = 0;
    for (const p of row) {
      const k = `${p.t}:${p.n}`;
      if (seen.has(k)) continue;
      seen.add(k);
      sum += p.n;
      last = p.n;
      if (p.n > max) max = p.n;
    }
    map.set(ymd, Math.round(cumulative ? Math.max(last, max) : sum));
  }
  return map;
}

async function aggregateStepsByDay(
  access: string,
  sourceId: string | null,
  start: number,
  end: number,
  tzOffsetMin: number,
): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  const aggregateBy = sourceId
    ? [{ dataTypeName: "com.google.step_count.delta", dataSourceId: sourceId }]
    : [{ dataTypeName: "com.google.step_count.delta" }];
  const res = await fetch("https://www.googleapis.com/fitness/v1/users/me/dataset:aggregate", {
    method: "POST",
    headers: { Authorization: `Bearer ${access}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      aggregateBy,
      bucketByTime: { durationMillis: 86400000 },
      startTimeMillis: start,
      endTimeMillis: end,
    }),
  });
  if (!res.ok) return map;
  const data = (await res.json()) as {
    bucket?: Array<{ startTimeMillis?: string; dataset?: Array<{ point?: StepPoint[] }> }>;
  };
  for (const bucket of data.bucket ?? []) {
    const steps = (bucket.dataset ?? []).reduce(
      (total, ds) => total + (ds.point ?? []).reduce((s, p) => s + pointVal(p), 0),
      0,
    );
    const bStart = Number(bucket.startTimeMillis);
    if (!Number.isFinite(bStart) || steps <= 0) continue;
    map.set(ymdFromMillis(bStart, tzOffsetMin), Math.round(steps));
  }
  return map;
}

async function stepsMapForSource(
  access: string,
  sourceId: string,
  start: number,
  end: number,
  tzOffsetMin: number,
): Promise<Map<string, number>> {
  const [raw, agg] = await Promise.all([
    rawStepsByDay(access, sourceId, start, end, tzOffsetMin),
    aggregateStepsByDay(access, sourceId, start, end, tzOffsetMin),
  ]);
  return mergeMax(raw, agg);
}

function maxMap(maps: Map<string, number>[]): Map<string, number> {
  return maps.reduce((acc, m) => mergeMax(acc, m), new Map<string, number>());
}

function pickDaySteps(watch: number, phone: number, merge: number, _estimated = 0) {
  const w = Math.max(0, watch);
  const p = Math.max(0, phone);
  const m = Math.max(0, merge);
  const fused = p > 0 && m > p ? m - p : m;
  return Math.max(w, fused);
}

async function preferredStepsByDay(
  access: string,
  sources: GfitSource[],
  start: number,
  end: number,
  tzOffsetMin: number,
): Promise<Map<string, number>> {
  const watch = sources.filter(isWatchLikeSource);
  const phones = sources.filter(isPhoneSource);
  const merge = sources.find((s) => s.dataStreamId.includes("merge_step_deltas"));
  const estimated = sources.find((s) => s.dataStreamId.includes("estimated_steps"));
  const needed = [
    ...watch,
    ...phones,
    ...(merge ? [merge] : []),
    ...(estimated ? [estimated] : []),
  ];
  const unique = [...new Map(needed.map((s) => [s.dataStreamId, s])).values()];
  if (!unique.length) return new Map();
  const maps = await Promise.all(
    unique.map(async (ds) => ({
      id: ds.dataStreamId,
      watch: isWatchLikeSource(ds),
      phone: isPhoneSource(ds),
      merge: ds.dataStreamId.includes("merge_step_deltas"),
      estimated: ds.dataStreamId.includes("estimated_steps"),
      map: await stepsMapForSource(access, ds.dataStreamId, start, end, tzOffsetMin),
    })),
  );
  const watchMap = maxMap(maps.filter((x) => x.watch).map((x) => x.map));
  const phoneMap = maxMap(maps.filter((x) => x.phone).map((x) => x.map));
  const mergeMap = maps.find((x) => x.merge)?.map ?? new Map<string, number>();
  const estMap = maps.find((x) => x.estimated)?.map ?? new Map<string, number>();
  const days = new Set([...watchMap.keys(), ...phoneMap.keys(), ...mergeMap.keys(), ...estMap.keys()]);
  const out = new Map<string, number>();
  for (const ymd of days) {
    const n = pickDaySteps(watchMap.get(ymd) ?? 0, phoneMap.get(ymd) ?? 0, mergeMap.get(ymd) ?? 0, estMap.get(ymd) ?? 0);
    if (n > 0) out.set(ymd, n);
  }
  return out;
}

async function refreshGoogleToken(refreshToken: string): Promise<string> {
  const clientId = process.env.GOOGLE_FIT_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_FIT_CLIENT_SECRET;
  if (!clientId || !clientSecret) throw new Error("Brak konfiguracji GOOGLE_FIT_CLIENT_*");
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
  });
  if (!res.ok) throw new Error("Nie udało się odświeżyć tokenu Google");
  const data = (await res.json()) as { access_token?: string };
  if (!data.access_token) throw new Error("Brak access_token");
  return data.access_token;
}

/**
 * Synchronizuje dane o śnie z Google Fit (com.google.sleep.segment).
 * Wymaga zakresu fitness.sleep.read — jeśli go brak (403), zwraca null
 * i nie blokuje reszty synchronizacji (kroki/waga).
 * Fazy snu: 0 = czuwanie, 1 = sen ogólny, 2 = płytki, 3 = głęboki, 4 = REM, 5 = poza łóżkiem.
 */
async function syncSleepForUser(
  userId: number,
  access: string,
  start: number,
  end: number,
): Promise<{ nights: number; error?: string } | null> {
  // UWAGA: dane snu (zwłaszcza z opasek Xiaomi) NIE są zwracane przez endpoint
  // dataset:aggregate — trzeba czytać surowy dataset dataSourceId/datasets.
  const startNs = (BigInt(Math.floor(start - 24 * 3600000)) * BigInt(1000000)).toString();
  const endNs = (BigInt(Math.floor(end + 24 * 3600000)) * BigInt(1000000)).toString();
  // Nie każdy telefon tworzy źródło `merged`; wykryj faktyczne źródła snu,
  // aby synchronizacja nie kończyła się pustym wynikiem.
  const sourcesRes = await fetch("https://www.googleapis.com/fitness/v1/users/me/dataSources?dataTypeName=com.google.sleep.segment", { headers: { Authorization: `Bearer ${access}` } });
  if (sourcesRes.status === 403) return null;
  if (!sourcesRes.ok) return { nights: 0, error: "Nie udało się pobrać źródeł snu z Google Fit." };
  const sources = (await sourcesRes.json()) as { dataSource?: Array<{ dataStreamId?: string }> };
  const discoveredIds = (sources.dataSource ?? []).map((s) => s.dataStreamId).filter((id): id is string => !!id);
  if (!discoveredIds.length) return { nights: 0, error: "Google Fit nie udostępnił źródła danych snu." };
  // Google Fit często zwraca jednocześnie źródło raw i jego agregat. Sumowanie
  // obu zawyża sen (np. 8 h staje się kilkanaście godzin). Preferuj agregat,
  // a gdy go nie ma, użyj jednego najbardziej kompletnego źródła.
  const merged = discoveredIds.filter((id) => /:merged$/.test(id));
  const sourceIds = merged.length ? merged : [discoveredIds[0]];
  const allPoints: Array<{ startTimeNanos?: string; endTimeNanos?: string; value?: Array<{ intVal?: number; fpVal?: number }> }> = [];
  for (const dsId of sourceIds) {
    const url = `https://www.googleapis.com/fitness/v1/users/me/dataSources/${encodeURIComponent(dsId)}/datasets/${startNs}-${endNs}`;
    const res = await fetch(url, { headers: { Authorization: `Bearer ${access}` } });
    if (res.status === 403) return null;
    if (!res.ok) continue;
    const data = (await res.json()) as { point?: typeof allPoints };
    allPoints.push(...(data.point ?? []));
  }
  const data = { point: allPoints };
  if (!allPoints.length) return { nights: 0 };
  const points = (data.point ?? []).filter(
    (p) => p.startTimeNanos && p.endTimeNanos,
  );

  const windowStart = start - 24 * 3600000;
  const windowEnd = end + 24 * 3600000;
  await db
    .delete(sleepLogs)
    .where(
      and(
        eq(sleepLogs.userId, userId),
        gte(sleepLogs.date, new Date(windowStart)),
        lte(sleepLogs.date, new Date(windowEnd)),
      ),
    );

  // Fazy Xiaomi (Mi Fitness / Zepp): 1=czuwanie, 4=REM, 5=płytki, 6=głęboki.
  // Standard Google: 0=czuwanie, 1=sen ogólny, 2=płytki, 3=głęboki, 4=REM, 5=poza łóżkiem.
  // Wykrywamy tryb Xiaomi (faza 6 występuje tylko tam) i mapujemy odpowiednio.
  const stages = new Set(points.map((p) => Number(p.value?.[0]?.intVal ?? 0)));
  const isXiaomi = stages.has(6);
  const toStage = (s: number): "deep" | "light" | "rem" | "awake" | "asleep" | null => {
    if (isXiaomi) {
      if (s === 1) return "awake";
      if (s === 4) return "rem";
      if (s === 5) return "light";
      if (s === 6) return "deep";
      if (s === 0) return "awake";
      return null;
    }
    if (s === 0) return "awake";
    if (s === 1) return "asleep";
    if (s === 2) return "light";
    if (s === 3) return "deep";
    if (s === 4) return "rem";
    return null; // 5 = poza łóżkiem — pomijamy
  };

  // Grupuj punkty w „noce": nowa noc, gdy przerwa > 6 h lub przejście po 12:00.
  const sorted = [...points].sort((a, b) => Number(a.startTimeNanos) - Number(b.startTimeNanos));
  const nightsAgg: Array<{
    start: number;
    end: number;
    deep: number; light: number; rem: number; awake: number; asleep: number;
  }> = [];
  for (const p of sorted) {
    const startMs = Number(p.startTimeNanos) / 1e6;
    const endMs = Number(p.endTimeNanos) / 1e6;
    const mins = Math.max(0, (endMs - startMs) / 60000);
    const kind = toStage(Number(p.value?.[0]?.intVal ?? 0));
    const cur = nightsAgg[nightsAgg.length - 1];
    if (!cur || startMs - cur.end > 6 * 3600000) {
      nightsAgg.push({ start: startMs, end: endMs, deep: 0, light: 0, rem: 0, awake: 0, asleep: 0 });
    }
    const target = nightsAgg[nightsAgg.length - 1];
    target.start = Math.min(target.start, startMs);
    target.end = Math.max(target.end, endMs);
    if (kind && target) target[kind] += mins;
  }

  let nights = 0;
  for (const n of nightsAgg) {
    const total = n.deep + n.light + n.rem + n.asleep;
    if (total <= 0) continue;
    // Data nocy = lokalne południe dnia, w którym sen się ZACZĄŁ (poprzedni wieczór).
    const localStart = new Date(n.start);
    const date = new Date(localStart.getFullYear(), localStart.getMonth(), localStart.getDate(), 12, 0, 0);
    await db
      .insert(sleepLogs)
      .values({
        userId,
        date,
        totalMinutes: Math.round(total),
        deepMinutes: Math.round(n.deep),
        lightMinutes: Math.round(n.light),
        remMinutes: Math.round(n.rem),
        awakeMinutes: Math.round(n.awake),
        asleepMinutes: Math.round(n.asleep),
        startAt: new Date(n.start),
        endAt: new Date(n.end),
        source: "google_fit",
      })
      .onConflictDoUpdate({
        target: [sleepLogs.userId, sleepLogs.date],
        set: {
          totalMinutes: Math.round(total),
          deepMinutes: Math.round(n.deep),
          lightMinutes: Math.round(n.light),
          remMinutes: Math.round(n.rem),
          awakeMinutes: Math.round(n.awake),
          asleepMinutes: Math.round(n.asleep),
          startAt: new Date(n.start),
          endAt: new Date(n.end),
          source: "google_fit",
        },
      });
    nights++;
  }
  return { nights };
}

/** Wspólna logika synchronizacji Google Fit — zwraca wynik bez redirectu. */
async function performGoogleFitSync(userId: number, tzOffsetMin = 0): Promise<{ error?: string; summary?: string }> {
  const [integration] = await db
    .select()
    .from(integrations)
    .where(and(eq(integrations.userId, userId), eq(integrations.provider, "google_fit")))
    .limit(1);
  if (!integration?.accessToken) return { error: "Najpierw połącz Google Fit (Ustawienia → Integracje)." };

  let access = integration.accessToken;
  if (integration.refreshToken) {
    try {
      access = await refreshGoogleToken(integration.refreshToken);
      await db
        .update(integrations)
        .set({ accessToken: access })
        .where(eq(integrations.id, integration.id));
    } catch {
      return { error: "Nie udało się odświeżyć tokenu Google — połącz Google Fit ponownie." };
    }
  }

  const now = Date.now();
  const todayKey = ymdFromMillis(now, tzOffsetMin);
  const localMidnightToday = noonFromYmd(todayKey, tzOffsetMin).getTime() - 12 * 3600000;
  const start = localMidnightToday - 59 * 86400000;
  const end = now;
  const aggregate = async (dataTypeName: string, dataSourceId: string) => {
    const res = await fetch("https://www.googleapis.com/fitness/v1/users/me/dataset:aggregate", {
      method: "POST",
      headers: { Authorization: `Bearer ${access}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        aggregateBy: [{ dataTypeName, dataSourceId }],
        bucketByTime: { durationMillis: 86400000 },
        startTimeMillis: start,
        endTimeMillis: end,
      }),
    });
    if (!res.ok) throw new Error("Google Fit odmówił dostępu (" + res.status + ").");
    return (await res.json()) as { bucket?: Array<{ startTimeMillis?: string; dataset?: Array<{ point?: Array<{ value?: Array<{ intVal?: number; fpVal?: number }> }> }> }> };
  };

  try {
    // Kroki Xiaomi nie mieszczą się w dataset:aggregate (tak samo jak sen).
    // Czytamy surowy dataset i bierzemy maksimum ze wszystkich strumieni Mi Fitness,
    // żeby nie wpaść w pusty duplikat i nie doliczać telefonu (Huawei/Samsung).
    const [settings] = await db.select().from(userSettings).where(eq(userSettings.userId, userId)).limit(1);
    const sources = await listStepSources(access);
    const preferred = settings?.stepsSourceId ?? null;
    const picked = preferred ? sources.find((s) => s.dataStreamId === preferred) ?? null : null;
    const useSmartMax =
      !preferred ||
      preferred === XIAOMI_MAX_ID ||
      (picked != null && isWatchLikeSource(picked));
    if (useSmartMax && preferred !== XIAOMI_MAX_ID) {
      await db
        .insert(userSettings)
        .values({ userId, stepsSourceId: XIAOMI_MAX_ID })
        .onConflictDoUpdate({
          target: userSettings.userId,
          set: { stepsSourceId: XIAOMI_MAX_ID, updatedAt: new Date() },
        });
    }

    const byDay = useSmartMax
      ? await preferredStepsByDay(access, sources, start, end, tzOffsetMin)
      : picked
        ? await stepsMapForSource(access, picked.dataStreamId, start, end, tzOffsetMin)
        : await aggregateStepsByDay(access, null, start, end, tzOffsetMin);

    const hasSteps = [...byDay.values()].some((n) => n > 0);
    const windowStart = start - 24 * 3600000;
    const windowEnd = end + 24 * 3600000;
    const lockedRows = await db
      .select({ date: fitnessLogs.date })
      .from(fitnessLogs)
      .where(
        and(
          eq(fitnessLogs.userId, userId),
          eq(fitnessLogs.locked, 1),
          gte(fitnessLogs.date, new Date(windowStart)),
          lte(fitnessLogs.date, new Date(windowEnd)),
        ),
      );
    const lockedKeys = new Set(lockedRows.map((row) => ymdFromMillis(row.date.getTime(), tzOffsetMin)));

    const weekAgo = ymdFromMillis(localMidnightToday - 6 * 86400000, tzOffsetMin);
    let totalSteps = 0;
    let weekSteps = 0;
    const sourceKind = useSmartMax || (picked && isWatchLikeSource(picked)) ? "xiaomi" : "google_fit";
    const storedSourceId = useSmartMax ? XIAOMI_MAX_ID : (picked?.dataStreamId ?? null);
    if (hasSteps) {
      await db
        .delete(fitnessLogs)
        .where(
          and(
            eq(fitnessLogs.userId, userId),
            eq(fitnessLogs.locked, 0),
            gte(fitnessLogs.date, new Date(windowStart)),
            lte(fitnessLogs.date, new Date(windowEnd)),
          ),
        );
      for (const [ymd, rawSteps] of byDay) {
        const steps = Math.round(rawSteps);
        if (lockedKeys.has(ymd) || steps <= 0) continue;
        totalSteps += steps;
        if (ymd >= weekAgo) weekSteps += steps;
        const date = noonFromYmd(ymd, tzOffsetMin);
        await db
          .insert(fitnessLogs)
          .values({
            userId,
            date,
            steps,
            source: sourceKind,
            dataSourceId: storedSourceId,
            locked: 0,
          })
          .onConflictDoUpdate({
            target: [fitnessLogs.userId, fitnessLogs.date],
            set: { steps, source: sourceKind, dataSourceId: storedSourceId },
          });
      }
    }
    const sourceLabel = useSmartMax
      ? "Mi Fitness / Health Connect"
      : picked
        ? labelStepSource(picked, byDay.get(todayKey))
        : "Google Fit";
    const summarySteps = weekSteps > 0 ? weekSteps : totalSteps;

    // ---------- Sen (wymaga zakresu fitness.sleep.read) ----------
    let sleepNote = "";
    try {
      const sleepResult = await syncSleepForUser(userId, access, start, end);
      if (sleepResult?.error) {
        sleepNote = ` Sen: ${sleepResult.error}`;
      } else if (sleepResult) {
        sleepNote = ` Sen: ${sleepResult.nights} nocy.`;
      } else {
        sleepNote =
          " Sen: brak uprawnień — rozłącz i połącz Google Fit ponownie (Ustawienia → Integracje).";
      }
    } catch {
      sleepNote = " Sen: nie udało się pobrać (spróbuj ponownie).";
    }

    let weightKg: number | null = null;
    try {
      const weightData = await aggregate(
        "com.google.weight",
        "derived:com.google.weight:com.google.android.gms:merge_weight",
      );
      const all = (weightData.bucket ?? []).flatMap((b) => b.dataset?.[0]?.point ?? []);
      const latest = all[all.length - 1];
      weightKg = latest?.value?.[0]?.fpVal ?? null;
    } catch {
      weightKg = null;
    }

    if (weightKg && weightKg > 20 && weightKg < 300) {
      const today = new Date();
      const todayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate());
      const tomorrow = new Date(todayStart.getTime() + 86400000);
      const existing = await db
        .select({ id: bodyMeasurements.id })
        .from(bodyMeasurements)
        .where(and(eq(bodyMeasurements.userId, userId), eq(bodyMeasurements.date, todayStart), isNull(bodyMeasurements.deletedAt)))
        .limit(1);
      if (!existing.length) {
        await db.insert(bodyMeasurements).values({
          userId,
          weightKg: Math.round(weightKg * 10) / 10,
          date: todayStart,
        });
      }
    }

    revalidatePath("/settings");
    revalidatePath("/dashboard");
    return {
      summary: hasSteps
        ? `Zapisano historię: ${[...byDay.keys()].length} dni, ${summarySteps.toLocaleString("pl-PL")} kroków z 7 dni (${sourceLabel}).${sleepNote}${weightKg ? ` Waga: ${weightKg.toFixed(1)} kg.` : ""}`
        : `Nie nadpisano kroków (Fit nic nie zwrócił z ${sourceLabel}).${sleepNote}${weightKg ? ` Waga: ${weightKg.toFixed(1)} kg.` : ""}`,
    };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Błąd synchronizacji Google Fit." };
  }
}

/** Akcja dla Ustawień (form) — po synchronizacji przekierowuje z komunikatem.
 *  `formData.tz` = przesunięcie strefy w minutach (jak z dashboardu), aby daty
 *  dni były spójne (lokalne południe) niezależnie od tego, skąd zsynchronizowano. */
export async function syncGoogleFitAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const tzOffsetMin = Number(formData.get("tz") ?? 0) || 0;
  const result = await performGoogleFitSync(user.id, tzOffsetMin);
  redirect(result.error ? "/settings?fit_error=3" : "/settings?saved=1");
}

/** Akcja dla dashboardu — zwraca wynik (bez redirectu), odświeża dane. */
export async function syncGoogleFitNowAction(tzOffsetMin = 0): Promise<{ ok: boolean; message: string }> {
  const user = await requireUser();
  const result = await performGoogleFitSync(user.id, tzOffsetMin);
  if (result.error) return { ok: false, message: result.error };
  return { ok: true, message: result.summary ?? "Zsynchronizowano." };
}

export async function disconnectGoogleFitAction(): Promise<void> {
  const user = await requireUser();
  await db
    .delete(integrations)
    .where(and(eq(integrations.userId, user.id), eq(integrations.provider, "google_fit")));
  revalidatePath("/settings");
  redirect("/settings?saved=1");
}

async function googleFitAccess(userId: number): Promise<{ access: string } | { error: string }> {
  const [integration] = await db
    .select()
    .from(integrations)
    .where(and(eq(integrations.userId, userId), eq(integrations.provider, "google_fit")))
    .limit(1);
  if (!integration?.accessToken) return { error: "Najpierw połącz Google Fit (Ustawienia → Integracje)." };
  let access = integration.accessToken;
  if (integration.refreshToken) {
    try {
      access = await refreshGoogleToken(integration.refreshToken);
      await db.update(integrations).set({ accessToken: access }).where(eq(integrations.id, integration.id));
    } catch {
      return { error: "Nie udało się odświeżyć tokenu Google — połącz Google Fit ponownie." };
    }
  }
  return { access };
}

export type StepSourceOption = { id: string; label: string; score: number; today: number };

export async function listGoogleFitStepSourcesAction(tzOffsetMin = 0): Promise<{
  error?: string;
  sources?: StepSourceOption[];
  selected?: string | null;
}> {
  const user = await requireUser();
  const token = await googleFitAccess(user.id);
  if ("error" in token) return { error: token.error };
  const [settings] = await db.select().from(userSettings).where(eq(userSettings.userId, user.id)).limit(1);
  const sources = await listStepSources(token.access);
  const now = Date.now();
  const todayKey = ymdFromMillis(now, tzOffsetMin);
  const dayStart = noonFromYmd(todayKey, tzOffsetMin).getTime() - 12 * 3600000;
  const withToday = await Promise.all(
    sources.map(async (s) => {
      const map = await stepsMapForSource(token.access, s.dataStreamId, dayStart - 3600000, now, tzOffsetMin);
      const today = map.get(todayKey) ?? 0;
      return {
        id: s.dataStreamId,
        label: labelStepSource(s),
        score: scoreStepSource(s),
        today,
        watch: isWatchLikeSource(s),
        phone: isPhoneSource(s),
        merge: s.dataStreamId.includes("merge_step_deltas"),
        estimated: s.dataStreamId.includes("estimated_steps"),
      };
    }),
  );
  const watchToday = withToday.filter((s) => s.watch).reduce((m, s) => Math.max(m, s.today), 0);
  const phoneToday = withToday.filter((s) => s.phone).reduce((m, s) => Math.max(m, s.today), 0);
  const mergeToday = withToday.find((s) => s.merge)?.today ?? 0;
  const estimatedToday = withToday.find((s) => s.estimated)?.today ?? 0;
  const smartToday = pickDaySteps(watchToday, phoneToday, mergeToday, estimatedToday);
  const options: StepSourceOption[] = [
    {
      id: XIAOMI_MAX_ID,
      label: "Mi Fitness / Health Connect",
      score: 110,
      today: smartToday,
    },
  ];
  const rest = withToday
    .map(({ id, label, score, today }) => ({ id, label, score, today }))
    .sort((a, b) => b.today - a.today || b.score - a.score);
  options.push(...rest);
  const saved = settings?.stepsSourceId ?? null;
  const selected =
    !saved || saved === XIAOMI_MAX_ID || withToday.some((s) => s.id === saved && s.watch)
      ? XIAOMI_MAX_ID
      : saved;
  return { sources: options, selected };
}

export async function saveStepsSourceAction(
  dataSourceId: string,
  tzOffsetMin = 0,
): Promise<{ ok: boolean; message: string }> {
  const user = await requireUser();
  const id = dataSourceId.trim();
  await db
    .insert(userSettings)
    .values({ userId: user.id, stepsSourceId: id || null })
    .onConflictDoUpdate({
      target: userSettings.userId,
      set: { stepsSourceId: id || null, updatedAt: new Date() },
    });
  const result = await performGoogleFitSync(user.id, tzOffsetMin);
  revalidatePath("/dashboard");
  revalidatePath("/settings");
  if (result.error) return { ok: false, message: result.error };
  return { ok: true, message: result.summary ?? "Zapisano źródło kroków." };
}

export async function saveStepsOverrideAction(
  ymd: string,
  steps: number,
  tzOffsetMin = 0,
): Promise<{ ok: boolean; message: string }> {
  const user = await requireUser();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return { ok: false, message: "Nieprawidłowa data." };
  const value = Math.round(Number(steps));
  if (!Number.isFinite(value) || value < 0 || value > 250000) return { ok: false, message: "Podaj liczbę kroków od 0 do 250 000." };
  const rows = await db.select().from(fitnessLogs).where(eq(fitnessLogs.userId, user.id));
  const hit = rows.find((row) => ymdFromMillis(row.date.getTime(), tzOffsetMin) === ymd);
  if (hit) {
    await db
      .update(fitnessLogs)
      .set({ steps: value, locked: 1, source: "manual" })
      .where(eq(fitnessLogs.id, hit.id));
  } else {
    await db.insert(fitnessLogs).values({
      userId: user.id,
      date: noonFromYmd(ymd, tzOffsetMin),
      steps: value,
      source: "manual",
      locked: 1,
    });
  }
  revalidatePath("/dashboard");
  return { ok: true, message: `Zapisano ${value.toLocaleString("pl-PL")} kroków. Synchronizacja nie nadpisze tego dnia.` };
}

export async function unlockStepsAction(ymd: string, tzOffsetMin = 0): Promise<{ ok: boolean; message: string }> {
  const user = await requireUser();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return { ok: false, message: "Nieprawidłowa data." };
  const rows = await db.select().from(fitnessLogs).where(eq(fitnessLogs.userId, user.id));
  const hit = rows.find((row) => ymdFromMillis(row.date.getTime(), tzOffsetMin) === ymd);
  if (!hit) return { ok: false, message: "Brak wpisu na ten dzień." };
  await db.update(fitnessLogs).set({ locked: 0 }).where(eq(fitnessLogs.id, hit.id));
  revalidatePath("/dashboard");
  return { ok: true, message: "Odblokowano. Następna synchronizacja może nadpisać ten dzień." };
}
