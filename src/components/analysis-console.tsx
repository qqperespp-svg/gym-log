"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, Send, Sparkles, Target, Trash2 } from "lucide-react";
import { clearAnalysisAction, saveAnalysisGoalAction } from "@/actions/analysis";
import type { AnalysisMessage } from "@/db/schema";

function AnalysisBody({ text }: { text: string }) {
  const blocks = text
    .replace(/\r\n/g, "\n")
    .split(/\n(?=(?:WERDYKT|CO DZIAŁA|LUKI|ZALECENIA)\b)/i)
    .map((block) => block.trim())
    .filter(Boolean);
  return (
    <div className="space-y-4 text-sm leading-relaxed text-slate-200">
      {blocks.map((block, i) => {
        const lines = block.split("\n").map((l) => l.trim()).filter(Boolean);
        if (!lines.length) return null;
        const head = lines[0];
        if (/^(WERDYKT|CO DZIAŁA|LUKI|ZALECENIA)\b/i.test(head)) {
          const title = head.replace(/:.*$/, "").trim();
          const rest = /^WERDYKT|CO DZIAŁA|LUKI|ZALECENIA$/i.test(head) ? lines.slice(1) : [head.replace(/^(WERDYKT|CO DZIAŁA|LUKI|ZALECENIA)\s*:?\s*/i, ""), ...lines.slice(1)].filter(Boolean);
          return (
            <div key={i}>
              <p className="text-[10px] font-black uppercase tracking-[0.18em] text-lime-400">{title}</p>
              <div className="mt-1.5 space-y-1.5">
                {rest.map((line, j) => (
                  <p key={j} className="whitespace-pre-wrap text-slate-200">
                    {line.replace(/^[-*]\s+/, "• ")}
                  </p>
                ))}
              </div>
            </div>
          );
        }
        return (
          <div key={i} className="space-y-1.5">
            {lines.map((line, j) => (
              <p key={j} className="whitespace-pre-wrap">
                {line.replace(/^[-*]\s+/, "• ")}
              </p>
            ))}
          </div>
        );
      })}
    </div>
  );
}

export function AnalysisConsole({
  goal,
  messages,
}: {
  goal: string;
  messages: AnalysisMessage[];
}) {
  const router = useRouter();
  const [command, setCommand] = useState("");
  const [goalDraft, setGoalDraft] = useState(goal);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rows, setRows] = useState(messages);
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => setRows(messages), [messages]);
  useEffect(() => setGoalDraft(goal), [goal]);
  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" });
  }, [rows, pending]);

  async function send(text: string) {
    const commandText = text.trim();
    if (!commandText || pending) return;
    setPending(true);
    setError(null);
    setCommand("");
    setRows((cur) => [
      ...cur,
      {
        id: -Date.now(),
        userId: 0,
        role: "user",
        content: commandText,
        createdAt: new Date(),
      },
    ]);
    try {
      const res = await fetch("/api/analiza", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ command: commandText }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        error?: string;
        messages?: AnalysisMessage[];
        goal?: string;
      };
      if (!res.ok) {
        setError(body.error ?? "Nie udało się uruchomić analizy.");
        return;
      }
      if (Array.isArray(body.messages)) setRows(body.messages);
      if (body.goal) setGoalDraft(body.goal);
      router.refresh();
    } catch {
      setError("Błąd połączenia — spróbuj ponownie.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="space-y-5" data-tour="analiza">
      <form action={saveAnalysisGoalAction} className="panel p-5 sm:p-6">
        <label className="field-label">
          <span className="inline-flex items-center gap-2">
            <Target size={14} className="text-lime-400" /> Cel, pod który EjAj prowadzi analizę
          </span>
          <textarea
            name="goal"
            className="input min-h-[5.5rem] resize-y"
            maxLength={500}
            value={goalDraft}
            onChange={(e) => setGoalDraft(e.target.value)}
            placeholder="Np. chcę zejść do 80 kg do czerwca, utrzymać siłę w przysiadzie i jeść ok. 200 g białka."
          />
        </label>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="submit" className="button-primary">
            Zapamiętaj cel
          </button>
          <p className="self-center text-xs text-slate-500">
            Cel zostaje zapisany — kolejne polecenia idą pod ten kierunek.
          </p>
        </div>
      </form>

      <section className="overflow-hidden rounded-2xl border border-white/[.08] bg-[#070b10]">
        <header className="flex items-center justify-between gap-3 border-b border-white/[.06] px-4 py-3 sm:px-5">
          <p className="inline-flex items-center gap-2 text-sm font-extrabold text-white">
            <Sparkles size={16} className="text-lime-400" /> Okno poleceń EjAj
          </p>
          <form action={clearAnalysisAction}>
            <button type="submit" className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-500 hover:text-rose-300">
              <Trash2 size={13} /> Wyczyść historię
            </button>
          </form>
        </header>

        <div ref={scroller} className="max-h-[32rem] space-y-4 overflow-y-auto px-4 py-5 sm:px-5">
          {!rows.length && !pending ? (
            <p className="text-sm text-slate-500">
              Napisz cel albo pytanie. EjAj czyta treningi, Michę, pomiary, sen i wodę z aplikacji — nic spoza GYMRAT.
            </p>
          ) : null}
          {rows.map((row) => (
            <article key={row.id} className={row.role === "user" ? "ml-6 sm:ml-16" : "mr-4 sm:mr-12"}>
              <p className="mb-1 text-[10px] font-black uppercase tracking-wider text-slate-500">
                {row.role === "user" ? "Ty" : "EjAj"}
              </p>
              <div
                className={`rounded-2xl px-4 py-3 ${
                  row.role === "user" ? "bg-lime-400/10 text-sm text-lime-50" : "bg-white/[.04]"
                }`}
              >
                {row.role === "assistant" ? <AnalysisBody text={row.content} /> : <p className="text-sm">{row.content}</p>}
              </div>
            </article>
          ))}
          {pending ? (
            <p className="inline-flex items-center gap-2 text-sm text-slate-400">
              <LoaderCircle size={16} className="animate-spin text-lime-400" /> EjAj czyta Twoje dane…
            </p>
          ) : null}
        </div>

        {error ? <p className="px-5 pb-2 text-sm text-rose-300">{error}</p> : null}

        <form
          className="flex items-end gap-2 border-t border-white/[.06] p-3 sm:p-4"
          onSubmit={(event) => {
            event.preventDefault();
            void send(command);
          }}
        >
          <textarea
            className="input min-h-[3rem] flex-1 resize-none"
            rows={2}
            value={command}
            disabled={pending}
            placeholder="Polecenie, np. jak idzie redukcja? albo chcę dodać 10 kg do martwego…"
            onChange={(e) => setCommand(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void send(command);
              }
            }}
          />
          <button type="submit" className="button-primary h-11 px-4" disabled={pending || !command.trim()}>
            <Send size={16} />
          </button>
        </form>
      </section>
    </div>
  );
}
