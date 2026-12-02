import { desc, eq } from "drizzle-orm";
import { Sparkles } from "lucide-react";
import { db } from "@/db";
import { analysisMessages, userSettings } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { AnalysisConsole } from "@/components/analysis-console";

export const dynamic = "force-dynamic";

export default async function AnalysisPage() {
  const user = await requireUser();
  const [settings] = await db.select().from(userSettings).where(eq(userSettings.userId, user.id)).limit(1);
  const messages = await db
    .select()
    .from(analysisMessages)
    .where(eq(analysisMessages.userId, user.id))
    .orderBy(desc(analysisMessages.createdAt))
    .limit(40);

  return (
    <div className="space-y-7">
      <header>
        <p className="eyebrow">Agent na Twoich danych</p>
        <h1 className="page-title inline-flex items-center gap-3">
          Analiza EjAj <Sparkles className="text-lime-400" size={28} />
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-slate-500">
          Zapisz cel, a potem pytaj w oknie poleceń. EjAj nie zgaduje — ogląda treningi, Michę, ciało, sen i nawodnienie
          z GYMRAT i prowadzi analizę pod ten cel.
        </p>
      </header>
      <AnalysisConsole goal={settings?.analysisGoal ?? ""} messages={messages.reverse()} />
    </div>
  );
}
