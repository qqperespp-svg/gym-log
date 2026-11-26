"use server";

import { db } from "@/db";
import { bodyMeasurements, progressPhotos } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { archiveMeasurement, archivePhoto } from "@/lib/body-guard";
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

export type ImportBodyPdfState =
  | { error?: string; imported?: number; skipped?: number; photosImported?: number; photosSkipped?: number }
  | undefined;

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
  const { extractText, extractTextItems, extractImages, getDocumentProxy } = await import("unpdf");
  const { assignPhotoDates, parseBodyReportText, parsePolishDate, sameMeasurement } = await import(
    "@/lib/parse-body-pdf"
  );
  const { listBodyMeasurements, listProgressPhotos } = await import("@/lib/body-guard");
  let text = "";
  const photosFromPdf: Array<{ date: Date; photo: string }> = [];
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const pdf = await getDocumentProxy(bytes);
    const extracted = await extractText(pdf, { mergePages: true });
    text = Array.isArray(extracted.text) ? extracted.text.join("\n") : extracted.text;
    const { items, totalPages } = await extractTextItems(pdf);
    let lastDate: Date | null = null;
    for (let page = 1; page <= totalPages; page += 1) {
      const pageItems = items[page - 1] ?? [];
      const dateMarks: Array<{ date: Date; y: number }> = [];
      for (const item of pageItems) {
        const date = parsePolishDate(item.str);
        if (date) {
          dateMarks.push({ date, y: item.y });
          lastDate = date;
        }
      }
      try {
        const images = await extractImages(pdf, page, { format: "png" });
        const mapped = assignPhotoDates(
          images.map((image) => ({
            width: image.width,
            height: image.height,
            y: image.bounds.y + image.bounds.height / 2,
            dataUri: `data:image/png;base64,${Buffer.from(image.data).toString("base64")}`,
          })),
          dateMarks,
          lastDate,
        );
        photosFromPdf.push(...mapped);
      } catch (error) {
        console.error("[body] zdjęcia ze strony PDF:", page, error);
      }
    }
  } catch (error) {
    console.error("[body] odczyt PDF:", error);
    return { error: "Nie udało się odczytać PDF. Upewnij się, że to raport ciała z GYMRAT." };
  }
  const parsed = parseBodyReportText(text);
  if (!parsed.length && !photosFromPdf.length) {
    return { error: "W PDF nie znaleziono pomiarów ani zdjęć. To musi być raport Ciało (Drukuj / Zapisz PDF)." };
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

  const existingPhotos = await listProgressPhotos(user.id, "asc");
  let photosImported = 0;
  let photosSkipped = 0;
  for (const shot of photosFromPdf) {
    const duplicate = existingPhotos.some((item) => item.photo === shot.photo);
    if (duplicate) {
      photosSkipped += 1;
      continue;
    }
    const [created] = await db
      .insert(progressPhotos)
      .values({
        userId: user.id,
        photo: shot.photo,
        note: "z raportu PDF",
        date: shot.date,
      })
      .returning();
    if (created) {
      await archivePhoto(created, "pdf-import").catch(() => {});
      existingPhotos.push(created);
      photosImported += 1;
    }
  }

  revalidatePath("/body");
  revalidatePath("/dashboard");
  revalidatePath("/raporty");
  return { imported, skipped, photosImported, photosSkipped };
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
