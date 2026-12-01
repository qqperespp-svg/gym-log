const PRIORITY = [
  "gemini-2.5-flash",
  "gemini-2.0-flash",
  "gemini-2.5-flash-lite",
  "gemini-2.0-flash-lite",
  "gemini-2.5-pro",
  "gemini-1.5-flash-latest",
  "gemini-1.5-flash",
  "gemini-1.5-pro-latest",
];

type GeminiPart = { text?: string; thought?: boolean };
type GeminiResponse = {
  candidates?: Array<{
    finishReason?: string;
    content?: { parts?: GeminiPart[] };
  }>;
};
type Content = { role: string; parts: Array<{ text: string }> };

async function listCandidateModels(apiKey: string): Promise<string[]> {
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`,
      { headers: { "Content-Type": "application/json" } },
    );
    if (!res.ok) return [];
    const data = (await res.json()) as { models?: Array<{ name?: string }> };
    const names = (data.models ?? [])
      .map((m) => String(m.name ?? "").replace(/^models\//, ""))
      .filter((n) => n.startsWith("gemini-"))
      .filter((n) => !/thinking|embedding|imagen|tts|tuning/i.test(n));
    const ordered: string[] = [];
    for (const p of PRIORITY) if (names.includes(p)) ordered.push(p);
    for (const n of names) if (!ordered.includes(n)) ordered.push(n);
    return ordered;
  } catch {
    return [];
  }
}

function extractOutput(data: GeminiResponse): { text: string; finishReason: string } {
  const cand = data.candidates?.[0];
  const finishReason = String(cand?.finishReason ?? "");
  const parts = cand?.content?.parts ?? [];
  const visible = parts.filter((p) => !p.thought).map((p) => p.text ?? "").join("");
  const all = parts.map((p) => p.text ?? "").join("");
  return { text: (visible.trim() || all.trim()), finishReason };
}

function truncated(reason: string): boolean {
  return /MAX_TOKENS|LENGTH/i.test(reason);
}

async function callGemini(
  model: string,
  apiKey: string,
  contents: Content[],
  maxOutputTokens: number,
  temperature: number,
  thinkingBudget: number | null,
): Promise<Response> {
  const generationConfig: Record<string, unknown> = { temperature, maxOutputTokens };
  if (thinkingBudget != null) generationConfig.thinkingConfig = { thinkingBudget };
  const body = JSON.stringify({ contents, generationConfig });
  for (const version of ["v1beta", "v1"]) {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/${version}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
      { method: "POST", headers: { "Content-Type": "application/json" }, body },
    );
    if (res.ok || res.status !== 404) return res;
  }
  return fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
    { method: "POST", headers: { "Content-Type": "application/json" }, body },
  );
}

async function generateOnModel(
  model: string,
  apiKey: string,
  prompt: string,
  maxOutputTokens: number,
  temperature: number,
): Promise<{ text: string; finishReason: string } | { error: string; retryWithoutThinking?: boolean }> {
  let thinkingBudget: number | null = 0;
  const contents: Content[] = [{ role: "user", parts: [{ text: prompt }] }];
  let combined = "";
  let finishReason = "";

  for (let step = 0; step < 3; step++) {
    let res: Response;
    try {
      res = await callGemini(model, apiKey, contents, maxOutputTokens, temperature, thinkingBudget);
    } catch {
      return { error: "Brak połączenia z AI." };
    }

    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      const thinkingRejected =
        thinkingBudget != null &&
        (res.status === 400 || /thinkingConfig|unknown name|invalid argument/i.test(detail));
      if (thinkingRejected) {
        thinkingBudget = null;
        step -= 1;
        continue;
      }
      return { error: `Model ${model}: ${detail.slice(0, 160)}` };
    }

    const data = (await res.json()) as GeminiResponse;
    const out = extractOutput(data);
    finishReason = out.finishReason;
    if (out.text) {
      combined = combined ? `${combined}\n${out.text}` : out.text;
    }

    if (!truncated(finishReason)) {
      if (combined) return { text: combined, finishReason };
      return { error: `Model ${model}: pusta odpowiedź` };
    }

    if (!out.text) {
      if (combined) return { text: combined, finishReason };
      return { error: `Model ${model}: odpowiedź ucięta (MAX_TOKENS)` };
    }

    contents.push({ role: "model", parts: [{ text: out.text }] });
    contents.push({
      role: "user",
      parts: [
        {
          text: "Kontynuuj dokładnie od miejsca ucięcia. Nie powtarzaj wcześniejszego tekstu. Dokończ wszystkie sekcje do końca.",
        },
      ],
    });
  }

  if (combined) return { text: combined, finishReason };
  return { error: `Model ${model}: odpowiedź ucięta` };
}

export type GeminiTextResult =
  | { ok: true; text: string; model: string }
  | { ok: false; error: string; missingKey?: boolean };

/** Generuje zwykły tekst z Gemini — ten sam klucz co propozycje posiłków. */
export async function generateGeminiText(
  prompt: string,
  opts?: { maxOutputTokens?: number; temperature?: number },
): Promise<GeminiTextResult> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return { ok: false, error: "AI nie jest skonfigurowane — brak GEMINI_API_KEY.", missingKey: true };
  }

  const maxOutputTokens = opts?.maxOutputTokens ?? 8192;
  const temperature = opts?.temperature ?? 0.35;
  let candidates: string[] = [];
  if (process.env.GEMINI_MODEL) candidates = [process.env.GEMINI_MODEL.trim()];
  else candidates = await listCandidateModels(apiKey);
  if (!candidates.length) candidates = ["gemini-2.5-flash", "gemini-2.0-flash", "gemini-1.5-flash"];

  let lastDetail = "";
  for (const model of candidates) {
    const result = await generateOnModel(model, apiKey, prompt, maxOutputTokens, temperature);
    if ("text" in result && result.text.trim()) {
      return { ok: true, text: result.text.trim(), model };
    }
    lastDetail = "error" in result ? result.error : `Model ${model}: pusta odpowiedź`;
    const notFound = /no longer available|not found|not supported|404/i.test(lastDetail);
    const overloaded = /high demand|quota|resource exhausted|overloaded|rate limit|temporary|429|503/i.test(lastDetail);
    if (notFound || overloaded) continue;
    // Inny błąd modelu — spróbuj kolejnego, zamiast od razu się poddawać.
    continue;
  }
  return { ok: false, error: lastDetail || "AI nie odpowiedziało." };
}
