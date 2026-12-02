import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { analysisMessages, userSettings } from "@/db/schema";
import { getSessionUser } from "@/lib/auth";
import { ANALYSIS_PROMPT, localAnalysis } from "@/lib/analysis-local";
import { buildAnalysisSnapshot } from "@/lib/analysis-snapshot";
import { generateGeminiText } from "@/lib/gemini";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const RATE_MS = 8000;
const lastCall = new Map<number, number>();

function looksLikeGoal(text: string): boolean {
  return /^(cel|mój cel|moj cel|chcę|chce|my goal)\b/i.test(text.trim());
}

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });

  const now = Date.now();
  const last = lastCall.get(user.id) ?? 0;
  if (now - last < RATE_MS) {
    return Response.json({ error: "Poczekaj chwilę przed kolejnym poleceniem." }, { status: 429 });
  }

  let command = "";
  try {
    const body = (await request.json()) as { command?: string };
    command = String(body.command ?? "").trim().slice(0, 2000);
  } catch {
    return Response.json({ error: "Nieprawidłowe dane." }, { status: 400 });
  }
  if (!command) return Response.json({ error: "Wpisz polecenie albo cel." }, { status: 400 });

  lastCall.set(user.id, now);

  const [settings] = await db.select().from(userSettings).where(eq(userSettings.userId, user.id)).limit(1);
  let goal = (settings?.analysisGoal ?? "").trim();
  if (looksLikeGoal(command)) {
    goal = command.slice(0, 500);
    await db
      .insert(userSettings)
      .values({ userId: user.id, analysisGoal: goal })
      .onConflictDoUpdate({
        target: userSettings.userId,
        set: { analysisGoal: goal, updatedAt: new Date() },
      });
  }

  await db.insert(analysisMessages).values({ userId: user.id, role: "user", content: command });

  const snapshot = await buildAnalysisSnapshot(user.id, user.weeklyGoal, user.name);
  snapshot.goal = goal;

  const recent = await db
    .select({ role: analysisMessages.role, content: analysisMessages.content })
    .from(analysisMessages)
    .where(eq(analysisMessages.userId, user.id))
    .orderBy(desc(analysisMessages.createdAt))
    .limit(6);
  const history = recent.reverse().map((m) => `${m.role === "user" ? "Użytkownik" : "EjAj"}: ${m.content.slice(0, 2500)}`);

  const prompt = [
    ANALYSIS_PROMPT,
    "",
    `Cel użytkownika: ${goal}`,
    `Aktualne polecenie: ${command}`,
    "",
    "Ostatnia rozmowa:",
    history.join("\n") || "(brak)",
    "",
    "DANE Z APLIKACJI (JSON):",
    JSON.stringify(snapshot),
  ].join("\n");

  let reply = "";
  let source: "gemini" | "local" = "local";
  const ai = await generateGeminiText(prompt, { maxOutputTokens: 8192, temperature: 0.35 });
  if (ai.ok) {
    reply = ai.text;
    source = "gemini";
  } else {
    reply = localAnalysis(snapshot, command, goal);
    if (!ai.missingKey) {
      reply += `\n\n(Analiza lokalna — model AI nie odpowiedział: ${ai.error.slice(0, 80)})`;
    }
  }

  await db.insert(analysisMessages).values({ userId: user.id, role: "assistant", content: reply });

  const messages = await db
    .select()
    .from(analysisMessages)
    .where(eq(analysisMessages.userId, user.id))
    .orderBy(desc(analysisMessages.createdAt))
    .limit(40);

  return Response.json({
    goal,
    source,
    reply,
    messages: messages.reverse(),
  });
}
