const PRIORITY = [
  "gemini-2.5-flash-lite",
  "gemini-2.5-flash",
  "gemini-2.0-flash",
  "gemini-2.0-flash-lite",
  "gemini-2.5-pro",
  "gemini-1.5-flash-latest",
  "gemini-1.5-flash",
  "gemini-1.5-pro-latest",
];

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

async function callGemini(model: string, apiKey: string, prompt: string, maxOutputTokens: number, temperature: number): Promise<Response> {
  const body = JSON.stringify({
    contents: [{ parts: [{ text: prompt }] }],
    generationConfig: { temperature, maxOutputTokens },
  });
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

  const maxOutputTokens = opts?.maxOutputTokens ?? 1400;
  const temperature = opts?.temperature ?? 0.35;
  let candidates: string[] = [];
  if (process.env.GEMINI_MODEL) candidates = [process.env.GEMINI_MODEL.trim()];
  else candidates = await listCandidateModels(apiKey);
  if (!candidates.length) candidates = ["gemini-2.0-flash", "gemini-2.5-flash-lite", "gemini-1.5-flash"];

  let lastDetail = "";
  for (const model of candidates) {
    let res: Response;
    try {
      res = await callGemini(model, apiKey, prompt, maxOutputTokens, temperature);
    } catch {
      lastDetail = "Brak połączenia z AI.";
      continue;
    }
    if (res.ok) {
      const data = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
      if (text.trim()) return { ok: true, text: text.trim(), model };
      lastDetail = `Model ${model}: pusta odpowiedź`;
      continue;
    }
    const detail = await res.text().catch(() => "");
    lastDetail = `Model ${model}: ${detail.slice(0, 140)}`;
    const notFound = res.status === 404 || /no longer available|not found|not supported/i.test(detail);
    const overloaded =
      res.status === 429 ||
      res.status === 503 ||
      /high demand|quota|resource exhausted|overloaded|rate limit|temporary/i.test(detail);
    if (notFound) continue;
    if (overloaded) {
      await new Promise((r) => setTimeout(r, 1200));
      const retry = await callGemini(model, apiKey, prompt, maxOutputTokens, temperature).catch(() => null);
      if (retry?.ok) {
        const data = (await retry.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
        if (text.trim()) return { ok: true, text: text.trim(), model };
      }
      continue;
    }
    break;
  }
  return { ok: false, error: lastDetail || "AI nie odpowiedziało." };
}
