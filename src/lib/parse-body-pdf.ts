export type ParsedBodyMeasurement = {
  date: Date;
  weightKg: number | null;
  heightCm: number | null;
  chestCm: number | null;
  waistCm: number | null;
  hipCm: number | null;
  thighCm: number | null;
  bicepsCm: number | null;
  calfCm: number | null;
};

const MONTHS: Record<string, number> = {
  stycznia: 0,
  lutego: 1,
  marca: 2,
  kwietnia: 3,
  maja: 4,
  czerwca: 5,
  lipca: 6,
  sierpnia: 7,
  wrzesnia: 8,
  września: 8,
  pazdziernika: 9,
  października: 9,
  listopada: 10,
  grudnia: 11,
};

const LABELS: Record<string, keyof Omit<ParsedBodyMeasurement, "date">> = {
  waga: "weightKg",
  wzrost: "heightCm",
  klatka: "chestCm",
  talia: "waistCm",
  biodra: "hipCm",
  udo: "thighCm",
  biceps: "bicepsCm",
  lydka: "calfCm",
  łydka: "calfCm",
};

function fold(value: string): string {
  return value
    .toLocaleLowerCase("pl")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/ł/g, "l");
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function parseNumber(raw: string): number | null {
  const n = Number(raw.replace(",", "."));
  if (!Number.isFinite(n) || n <= 0) return null;
  return round1(n);
}

function atTen(year: number, month: number, day: number): Date {
  return new Date(year, month, day, 10, 0, 0, 0);
}

export function parsePolishDate(text: string): Date | null {
  const folded = fold(text).replace(/\s+/g, " ").trim();
  const long =
    folded.match(
      /(?:poniedzialek|wtorek|sroda|czwartek|piatek|sobota|niedziela),?\s*(\d{1,2})\s+([a-z]+)\s+(\d{4})/,
    ) ?? folded.match(/(\d{1,2})\s+([a-z]+)\s+(\d{4})/);
  if (long) {
    const month = MONTHS[long[2]] ?? MONTHS[fold(long[2])];
    if (month == null) return null;
    return atTen(Number(long[3]), month, Number(long[1]));
  }
  const dotted = folded.match(/(\d{1,2})[./-](\d{1,2})[./-](\d{4})/);
  if (dotted) return atTen(Number(dotted[3]), Number(dotted[2]) - 1, Number(dotted[1]));
  const iso = folded.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return atTen(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
  return null;
}

function emptyRow(date: Date): ParsedBodyMeasurement {
  return {
    date,
    weightKg: null,
    heightCm: null,
    chestCm: null,
    waistCm: null,
    hipCm: null,
    thighCm: null,
    bicepsCm: null,
    calfCm: null,
  };
}

function hasAnyMetric(row: ParsedBodyMeasurement): boolean {
  return (
    row.weightKg != null ||
    row.heightCm != null ||
    row.chestCm != null ||
    row.waistCm != null ||
    row.hipCm != null ||
    row.thighCm != null ||
    row.bicepsCm != null ||
    row.calfCm != null
  );
}

function applyValue(row: ParsedBodyMeasurement, label: string, raw: string) {
  const key = LABELS[fold(label)];
  if (!key) return;
  row[key] = parseNumber(raw);
}

function parseEmbeddedJson(text: string): ParsedBodyMeasurement[] | null {
  const marker = text.indexOf("GYMRAT_BODY_JSON:");
  if (marker < 0) return null;
  const start = text.indexOf("{", marker);
  if (start < 0) return null;
  for (let end = text.length; end > start + 2; end -= 1) {
    const slice = text.slice(start, end).replace(/\s+/g, " ");
    try {
      const parsed = JSON.parse(slice) as {
        entries?: Array<Record<string, unknown>>;
      };
      if (!Array.isArray(parsed.entries)) continue;
      const rows: ParsedBodyMeasurement[] = [];
      for (const item of parsed.entries) {
        const date = parsePolishDate(String(item.date ?? "")) ?? (item.date ? new Date(String(item.date)) : null);
        if (!date || Number.isNaN(date.getTime())) continue;
        const row = emptyRow(date);
        for (const [label, key] of Object.entries(LABELS)) {
          const value = item[key] ?? item[label];
          if (value != null && value !== "") row[key] = parseNumber(String(value));
        }
        if (hasAnyMetric(row)) rows.push(row);
      }
      return rows;
    } catch {
      // keep shrinking until JSON parses
    }
  }
  return null;
}

function parseComparison(text: string): ParsedBodyMeasurement[] {
  const folded = fold(text);
  const idx = folded.indexOf("pierwszy vs najnowszy");
  if (idx < 0) return [];
  const chunk = text.slice(idx, idx + 2500);
  const dates = [...chunk.matchAll(/(\d{1,2}\s+[A-Za-ząćęłńóśźż]+ \d{4}|\d{1,2}[./-]\d{1,2}[./-]\d{4})/g)]
    .map((m) => parsePolishDate(m[1]))
    .filter((d): d is Date => !!d);
  if (dates.length < 2) return [];
  const first = emptyRow(dates[0]);
  const latest = emptyRow(dates[1]);
  const pair = /([A-Za-ząćęłńóśźż]+)\s+(\d+(?:[.,]\d+)?)\s*(?:kg|cm)\s*[→\-–>]+\s*(\d+(?:[.,]\d+)?)\s*(?:kg|cm)/gi;
  for (const match of chunk.matchAll(pair)) {
    applyValue(first, match[1], match[2]);
    applyValue(latest, match[1], match[3]);
  }
  return [first, latest].filter(hasAnyMetric);
}

function parseDaily(text: string): ParsedBodyMeasurement[] {
  const lines = text
    .replace(/\r/g, "")
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  const rows: ParsedBodyMeasurement[] = [];
  let current: ParsedBodyMeasurement | null = null;
  let pendingLabel: string | null = null;

  const flush = () => {
    if (current && hasAnyMetric(current)) rows.push(current);
    current = null;
    pendingLabel = null;
  };

  for (const line of lines) {
    if (/→|->/.test(line) && /kg|cm/.test(line)) continue;
    if (/pierwszy vs najnowszy|raport ciala|pomiary i zdjecia|brak pomiarow/i.test(fold(line))) continue;

    const date = parsePolishDate(line);
    if (date && !/\d+(?:[.,]\d+)?\s*(kg|cm)/i.test(line)) {
      flush();
      current = emptyRow(date);
      continue;
    }

    const labeled = line.match(
      /^(waga|wzrost|klatka|talia|biodra|udo|biceps|łydka|lydka)\s*(?:[:.]|\s)+(\d+(?:[.,]\d+)?)(?:\s*(kg|cm))?$/i,
    );
    if (labeled) {
      if (current) applyValue(current, labeled[1], labeled[2]);
      pendingLabel = null;
      continue;
    }

    const labelOnly = line.match(/^(waga|wzrost|klatka|talia|biodra|udo|biceps|łydka|lydka)$/i);
    if (labelOnly) {
      pendingLabel = labelOnly[1];
      continue;
    }

    const valueOnly = line.match(/^(\d+(?:[.,]\d+)?)\s*(kg|cm)$/i);
    if (valueOnly && pendingLabel && current) {
      applyValue(current, pendingLabel, valueOnly[1]);
      pendingLabel = null;
    }
  }
  flush();
  return rows.filter((row) => !Number.isNaN(row.date.getTime()) && row.date.getFullYear() > 2000);
}

function explodeLayout(text: string): string {
  return text
    .replace(/(poniedziałek|wtorek|środa|czwartek|piątek|sobota|niedziela)\s*,/gi, "\n$1,")
    .replace(/\b(Waga|Wzrost|Klatka|Talia|Biodra|Udo|Biceps|Łydka)\b/gi, "\n$1\n")
    .replace(/(\d+(?:[.,]\d+)?\s*(?:kg|cm))/gi, "$1\n");
}

export function parseBodyReportText(text: string): ParsedBodyMeasurement[] {
  const fromJson = parseEmbeddedJson(text);
  if (fromJson?.length) return fromJson;
  const daily = parseDaily(explodeLayout(text));
  if (daily.length) return daily;
  return parseComparison(text);
}

export type ParsedBodyPhoto = { date: Date; photo: string };

export function assignPhotoDates(
  images: Array<{ width: number; height: number; y: number; dataUri: string }>,
  dateMarks: Array<{ date: Date; y: number }>,
  fallback: Date | null,
): ParsedBodyPhoto[] {
  const out: ParsedBodyPhoto[] = [];
  for (const image of images) {
    if (image.width < 80 || image.height < 80) continue;
    if (image.dataUri.length > 900000) continue;
    let date = fallback;
    if (dateMarks.length) {
      let best = dateMarks[0];
      let bestDist = Math.abs(best.y - image.y);
      for (const mark of dateMarks) {
        const dist = Math.abs(mark.y - image.y);
        if (dist < bestDist) {
          best = mark;
          bestDist = dist;
        }
      }
      date = best.date;
    }
    if (date) out.push({ date, photo: image.dataUri });
  }
  return out;
}

export function dayKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function sameMeasurement(
  a: ParsedBodyMeasurement,
  b: {
    date: Date;
    weightKg: number | null;
    heightCm: number | null;
    chestCm: number | null;
    waistCm: number | null;
    hipCm: number | null;
    thighCm: number | null;
    bicepsCm: number | null;
    calfCm: number | null;
  },
): boolean {
  if (dayKey(a.date) !== dayKey(b.date)) return false;
  const keys: Array<keyof Omit<ParsedBodyMeasurement, "date">> = [
    "weightKg",
    "heightCm",
    "chestCm",
    "waistCm",
    "hipCm",
    "thighCm",
    "bicepsCm",
    "calfCm",
  ];
  const provided = keys.filter((key) => a[key] != null);
  if (!provided.length) return false;
  return provided.every((key) => b[key] === a[key]);
}
