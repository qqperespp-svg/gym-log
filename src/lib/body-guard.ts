import { and, asc, count, desc, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { bodyMeasurements, progressPhotos } from "@/db/schema";

/**
 * Przywraca pomiary i zdjęcia z archiwum / miękkiego usunięcia,
 * gdy bieżąca tabela użytkownika jest pusta.
 */
export async function restoreBodyHistory(userId: number): Promise<void> {
  try {
    const [{ measurements }] = await db
      .select({ measurements: count() })
      .from(bodyMeasurements)
      .where(and(eq(bodyMeasurements.userId, userId), isNull(bodyMeasurements.deletedAt)));
    if (Number(measurements) === 0) {
      await db.execute(sql`
        UPDATE body_measurements
        SET deleted_at = NULL
        WHERE user_id = ${userId} AND deleted_at IS NOT NULL
      `);
      const [{ after }] = await db
        .select({ after: count() })
        .from(bodyMeasurements)
        .where(and(eq(bodyMeasurements.userId, userId), isNull(bodyMeasurements.deletedAt)));
      if (Number(after) === 0) {
        await db.execute(sql`
          INSERT INTO body_measurements (
            user_id, weight_kg, height_cm, chest_cm, waist_cm, hip_cm, thigh_cm, biceps_cm, calf_cm, date, created_at
          )
          SELECT
            ${userId},
            a.weight_kg, a.height_cm, a.chest_cm, a.waist_cm, a.hip_cm, a.thigh_cm, a.biceps_cm, a.calf_cm,
            a.date, COALESCE(a.created_at, a.archived_at)
          FROM body_measurements_archive a
          WHERE (a.user_id = ${userId} OR (SELECT count(*) FROM users) = 1)
            AND NOT EXISTS (
              SELECT 1 FROM body_measurements m
              WHERE m.user_id = ${userId}
                AND m.date IS NOT DISTINCT FROM a.date
                AND m.weight_kg IS NOT DISTINCT FROM a.weight_kg
                AND m.waist_cm IS NOT DISTINCT FROM a.waist_cm
            )
        `);
      }
    }

    const [{ photos }] = await db
      .select({ photos: count() })
      .from(progressPhotos)
      .where(and(eq(progressPhotos.userId, userId), isNull(progressPhotos.deletedAt)));
    if (Number(photos) === 0) {
      await db.execute(sql`
        UPDATE progress_photos
        SET deleted_at = NULL
        WHERE user_id = ${userId} AND deleted_at IS NOT NULL
      `);
      const [{ afterPhotos }] = await db
        .select({ afterPhotos: count() })
        .from(progressPhotos)
        .where(and(eq(progressPhotos.userId, userId), isNull(progressPhotos.deletedAt)));
      if (Number(afterPhotos) === 0) {
        await db.execute(sql`
          INSERT INTO progress_photos (user_id, date, photo, note, created_at)
          SELECT
            ${userId}, a.date, a.photo, a.note, COALESCE(a.created_at, a.archived_at)
          FROM progress_photos_archive a
          WHERE (a.user_id = ${userId} OR (SELECT count(*) FROM users) = 1)
            AND a.photo IS NOT NULL
            AND NOT EXISTS (
              SELECT 1 FROM progress_photos p
              WHERE p.user_id = ${userId}
                AND p.photo IS NOT DISTINCT FROM a.photo
            )
        `);
      }
    }
  } catch (error) {
    console.error("[body-guard] Przywracanie historii ciała nie powiodło się:", error);
  }
}

export async function listBodyMeasurements(userId: number, direction: "asc" | "desc" = "desc") {
  await restoreBodyHistory(userId);
  return db
    .select()
    .from(bodyMeasurements)
    .where(and(eq(bodyMeasurements.userId, userId), isNull(bodyMeasurements.deletedAt)))
    .orderBy(direction === "asc" ? asc(bodyMeasurements.date) : desc(bodyMeasurements.date));
}

export async function listProgressPhotos(userId: number, direction: "asc" | "desc" = "asc") {
  await restoreBodyHistory(userId);
  return db
    .select()
    .from(progressPhotos)
    .where(and(eq(progressPhotos.userId, userId), isNull(progressPhotos.deletedAt)))
    .orderBy(direction === "asc" ? asc(progressPhotos.date) : desc(progressPhotos.date));
}

export async function archiveMeasurement(row: typeof bodyMeasurements.$inferSelect, reason: string) {
  await db.execute(sql`
    INSERT INTO body_measurements_archive (
      original_id, user_id, weight_kg, height_cm, chest_cm, waist_cm, hip_cm, thigh_cm, biceps_cm, calf_cm, date, created_at, reason
    ) VALUES (
      ${row.id}, ${row.userId}, ${row.weightKg}, ${row.heightCm}, ${row.chestCm}, ${row.waistCm},
      ${row.hipCm}, ${row.thighCm}, ${row.bicepsCm}, ${row.calfCm}, ${row.date}, ${row.createdAt}, ${reason}
    )
  `);
}

export async function archivePhoto(row: typeof progressPhotos.$inferSelect, reason: string) {
  await db.execute(sql`
    INSERT INTO progress_photos_archive (
      original_id, user_id, date, photo, note, created_at, reason
    ) VALUES (
      ${row.id}, ${row.userId}, ${row.date}, ${row.photo}, ${row.note}, ${row.createdAt}, ${reason}
    )
  `);
}
