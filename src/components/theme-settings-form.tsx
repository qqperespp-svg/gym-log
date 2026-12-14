"use client";

import { applyTheme, type Accent, type Theme } from "@/components/theme-provider";
import { saveSettingsAction } from "@/actions/settings";

const ACCENTS: Array<[Accent, string]> = [
  ["lime", "Limonkowy"],
  ["sky", "Błękitny"],
  ["violet", "Fioletowy"],
  ["rose", "Różowy"],
  ["amber", "Bursztynowy"],
  ["emerald", "Szmaragdowy"],
  ["cyan", "Cyjan"],
  ["fuchsia", "Fuksja"],
  ["orange", "Pomarańczowy"],
  ["teal", "Morski"],
  ["indigo", "Indygo"],
  ["gold", "Złoty"],
];

export function ThemeSettingsForm({
  lang,
  waterGoal,
  reminders,
  theme,
  accent,
}: {
  lang: string;
  waterGoal: number;
  reminders: string[];
  theme: Theme;
  accent: string;
}) {
  const safeAccent = (ACCENTS.some(([k]) => k === accent) ? accent : "lime") as Accent;
  const safeTheme: Theme = theme === "light" ? "light" : "dark";

  function preview(form: HTMLFormElement) {
    const data = new FormData(form);
    const nextTheme = String(data.get("theme")) === "light" ? "light" : "dark";
    const nextAccentRaw = String(data.get("accent") ?? "lime");
    const nextAccent = (ACCENTS.some(([k]) => k === nextAccentRaw) ? nextAccentRaw : "lime") as Accent;
    applyTheme(nextTheme, nextAccent);
  }

  return (
    <form
      action={saveSettingsAction}
      data-tour="theme-form"
      className="grid gap-4 sm:grid-cols-2"
      onChange={(e) => preview(e.currentTarget)}
      onSubmit={(e) => preview(e.currentTarget)}
    >
      <input type="hidden" name="lang" value={lang} />
      <input type="hidden" name="waterGoal" value={waterGoal} />
      {reminders.map((r, i) => (
        <input key={i} type="hidden" name={`reminder${i + 1}`} value={r} />
      ))}
      <label className="field-label">
        Motyw
        <select className="input" name="theme" defaultValue={safeTheme}>
          <option value="dark">Ciemny</option>
          <option value="light">Jasny</option>
        </select>
      </label>
      <label className="field-label">
        Kolor motywu
        <select className="input" name="accent" defaultValue={safeAccent}>
          {ACCENTS.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <div className="sm:col-span-2">
        <button type="submit" className="button-primary">
          Zapisz motyw
        </button>
      </div>
    </form>
  );
}
