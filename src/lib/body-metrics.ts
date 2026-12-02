export const BODY_METRICS = [
  { key: "weightKg", label: "Waga", unit: "kg" },
  { key: "heightCm", label: "Wzrost", unit: "cm" },
  { key: "chestCm", label: "Klatka", unit: "cm" },
  { key: "waistCm", label: "Talia", unit: "cm" },
  { key: "hipCm", label: "Biodra", unit: "cm" },
  { key: "thighCm", label: "Udo", unit: "cm" },
  { key: "bicepsCm", label: "Biceps", unit: "cm" },
  { key: "calfCm", label: "Łydka", unit: "cm" },
] as const;

export type BodyMetricKey = (typeof BODY_METRICS)[number]["key"];

export type BodyEntry = {
  id: number;
  date: string;
  weightKg: number | null;
  heightCm: number | null;
  chestCm: number | null;
  waistCm: number | null;
  hipCm: number | null;
  thighCm: number | null;
  bicepsCm: number | null;
  calfCm: number | null;
};

export type BodyPhoto = {
  id: number;
  date: string;
  photo: string | null;
  note: string | null;
};

export function dayKey(date: Date | string): string {
  const d = date instanceof Date ? date : new Date(date);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function formatBodyDate(date: Date | string): string {
  return new Date(date).toLocaleDateString("pl-PL", { day: "numeric", month: "long", year: "numeric" });
}

export function formatMetric(value: number | null | undefined, unit: string): string {
  return value == null || !Number.isFinite(value) ? "—" : `${value.toFixed(1)} ${unit}`;
}

export function metricDiff(left: number | null, right: number | null): string {
  if (left == null || right == null) return "—";
  const diff = right - left;
  if (Math.abs(diff) < 0.05) return "0";
  const sign = diff > 0 ? "+" : "";
  return `${sign}${diff.toFixed(1)}`;
}

export function toBodyEntry(row: {
  id: number;
  date: Date;
  weightKg: number | null;
  heightCm: number | null;
  chestCm: number | null;
  waistCm: number | null;
  hipCm: number | null;
  thighCm: number | null;
  bicepsCm: number | null;
  calfCm: number | null;
}): BodyEntry {
  return {
    id: row.id,
    date: row.date.toISOString(),
    weightKg: row.weightKg,
    heightCm: row.heightCm,
    chestCm: row.chestCm,
    waistCm: row.waistCm,
    hipCm: row.hipCm,
    thighCm: row.thighCm,
    bicepsCm: row.bicepsCm,
    calfCm: row.calfCm,
  };
}

export function toBodyPhoto(row: { id: number; date: Date; photo: string | null; note: string | null }): BodyPhoto {
  return { id: row.id, date: row.date.toISOString(), photo: row.photo, note: row.note };
}

export function photosForEntry(photos: BodyPhoto[], entry: BodyEntry | null): BodyPhoto[] {
  if (!entry) return [];
  const key = dayKey(entry.date);
  return photos.filter((photo) => dayKey(photo.date) === key && photo.photo);
}
