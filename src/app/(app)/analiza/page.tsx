import { desc, eq } from "drizzle-orm";
import { Sparkles } from "lucide-react";
import { db } from "@/db";
import { analysisMessages, userSettings } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { AnalysisConsole } from "@/components/analysis-console";
import { PageHeader } from "@/components/page-header";
import { ProgressTabs } from "@/components/progress-tabs";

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
      <PageHeader
        title={
          <span className="inline-flex items-center gap-3">
            Postępy <Sparkles className="text-lime-400" size={26} />
          </span>
        }
        description="EjAj czyta treningi, Michę, ciało, sen i wodę. Zapisz cel, potem pytaj konkretnie."
      />
      <ProgressTabs />
      <AnalysisConsole goal={settings?.analysisGoal ?? ""} messages={messages.reverse()} />
    </div>
  );
}
