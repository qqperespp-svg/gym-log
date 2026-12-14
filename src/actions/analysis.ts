"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { analysisMessages, userSettings } from "@/db/schema";
import { requireUser } from "@/lib/auth";

export async function saveAnalysisGoalAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const goal = String(formData.get("goal") ?? "").trim().slice(0, 500);
  await db
    .insert(userSettings)
    .values({ userId: user.id, analysisGoal: goal || null })
    .onConflictDoUpdate({
      target: userSettings.userId,
      set: { analysisGoal: goal || null, updatedAt: new Date() },
    });
  revalidatePath("/analiza");
}

export async function clearAnalysisAction(): Promise<void> {
  const user = await requireUser();
  await db.delete(analysisMessages).where(eq(analysisMessages.userId, user.id));
  revalidatePath("/analiza");
}
