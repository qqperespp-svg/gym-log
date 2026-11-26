"use server";

import { db } from "@/db";
import { bodyMeasurements } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { archiveMeasurement } from "@/lib/body-guard";
import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

function parseValue(formData: FormData, key: string): number | null {
  const raw = String(formData.get(key) ?? "").trim().replace(",", ".");
  if (!raw) return null;
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return null;
  // Wszystkie pomiary ciała zapisujemy z dokładnością do 0,1 jednostki.
  return Math.round(n * 10) / 10;
}

export async function saveBodyAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const dateStr = String(formData.get("date") ?? "");
  const [created] = await db
    .insert(bodyMeasurements)
    .values({
      userId: user.id,
      weightKg: parseValue(formData, "weight"),
      heightCm: parseValue(formData, "height"),
      chestCm: parseValue(formData, "chest"),
      waistCm: parseValue(formData, "waist"),
      hipCm: parseValue(formData, "hip"),
      thighCm: parseValue(formData, "thigh"),
      bicepsCm: parseValue(formData, "biceps"),
      calfCm: parseValue(formData, "calf"),
      date: dateStr ? new Date(`${dateStr}T10:00:00`) : new Date(),
    })
    .returning();
  if (created) await archiveMeasurement(created, "insert").catch(() => {});
  revalidatePath("/body");
  redirect("/body?saved=1");
}

export async function updateBodyAction(id: number, formData: FormData): Promise<void> {
  const user = await requireUser();
  const dateStr = String(formData.get("date") ?? "");
  const [existing] = await db
    .select()
    .from(bodyMeasurements)
    .where(and(eq(bodyMeasurements.id, id), eq(bodyMeasurements.userId, user.id)))
    .limit(1);
  if (existing) await archiveMeasurement(existing, "update").catch(() => {});
  await db
    .update(bodyMeasurements)
    .set({
      weightKg: parseValue(formData, "weight"),
      heightCm: parseValue(formData, "height"),
      chestCm: parseValue(formData, "chest"),
      waistCm: parseValue(formData, "waist"),
      hipCm: parseValue(formData, "hip"),
      thighCm: parseValue(formData, "thigh"),
      bicepsCm: parseValue(formData, "biceps"),
      calfCm: parseValue(formData, "calf"),
      date: dateStr ? new Date(`${dateStr}T10:00:00`) : new Date(),
    })
    .where(and(eq(bodyMeasurements.id, id), eq(bodyMeasurements.userId, user.id)));
  revalidatePath("/body");
  redirect("/body?saved=1");
}

export type ImportBodyPdfState = { error?: string; imported?: number; skipped?: number } | undefined;

export async function importBodyPdfAction(
  _prev: ImportBodyPdfState,
  formData: FormData,
): Promise<ImportBodyPdfState> {
  const user = await requireUser();
  const file = formData.get("pdf");
  if (!(file instanceof File) || file.size < 20) {
    return { error: "Wybierz plik PDF z raportem ciała." };
  }
  if (file.size > 20 * 1024 * 1024) {
    return { error: "Plik PDF jest za duży (max 20 MB)." };
  }
  const { extractText } = await import("unpdf");
  const { parseBodyReportText, sameMeasurement } = await import("@/lib/parse-body-pdf");
  const { listBodyMeasurements } = await import("@/lib/body-guard");
  let text = "";
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const extracted = await extractText(bytes, { mergePages: true });
    text = Array.isArray(extracted.text) ? extracted.text.join("\n") : extracted.text;
  } catch (error) {
    console.error("[body] odczyt PDF:", error);
    return { error: "Nie udało się odczytać PDF. Upewnij się, że to raport ciała z GYMRAT." };
  }
  const parsed = parseBodyReportText(text);
  if (!parsed.length) {
    return { error: "W PDF nie znaleziono pomiarów. To musi być raport Ciało (Drukuj / Zapisz PDF)." };
  }
  const existing = await listBodyMeasurements(user.id, "asc");
  let imported = 0;
  let skipped = 0;
  for (const row of parsed) {
    if (existing.some((item) => sameMeasurement(row, item))) {
      skipped += 1;
      continue;
    }
    const [created] = await db
      .insert(bodyMeasurements)
      .values({
        userId: user.id,
        weightKg: row.weightKg,
        heightCm: row.heightCm,
        chestCm: row.chestCm,
        waistCm: row.waistCm,
        hipCm: row.hipCm,
        thighCm: row.thighCm,
        bicepsCm: row.bicepsCm,
        calfCm: row.calfCm,
        date: row.date,
      })
      .returning();
    if (created) {
      await archiveMeasurement(created, "pdf-import").catch(() => {});
      existing.push(created);
      imported += 1;
    }
  }
  revalidatePath("/body");
  revalidatePath("/dashboard");
  revalidatePath("/raporty");
  return { imported, skipped };
}

export async function deleteBodyAction(id: number): Promise<void> {
  const user = await requireUser();
  const [row] = await db
    .select()
    .from(bodyMeasurements)
    .where(and(eq(bodyMeasurements.id, id), eq(bodyMeasurements.userId, user.id)))
    .limit(1);
  if (row) {
    await archiveMeasurement(row, "delete").catch((error) => {
      console.error("[body] archiwum pomiaru:", error);
    });
    await db
      .update(bodyMeasurements)
      .set({ deletedAt: new Date() })
      .where(and(eq(bodyMeasurements.id, id), eq(bodyMeasurements.userId, user.id)));
  }
  revalidatePath("/body");
  redirect("/body");
}
