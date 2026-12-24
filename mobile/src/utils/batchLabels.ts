import type { TranslationKey } from "../i18n/LanguageContext";
import { formatDate } from "./date";

export type QualityGrade = "GRADE_A" | "GRADE_B" | "GRADE_C";
// Before packing the harvest comes in crates or sacks (decision 24/12); old cartons became crates.
export type PackagingType = "CRATE" | "SACK";

export const QUALITY_GRADES: QualityGrade[] = ["GRADE_A", "GRADE_B", "GRADE_C"];

/** A harvest is named by its harvest date (decision 24/12): "Συγκομιδή 24/12/2026".
 * One product and variety has one harvest per date, so the date identifies it. */
export function harvestLabel(
  batch: { harvest_date?: string | null },
  t: (key: TranslationKey) => string
): string {
  return batch.harvest_date ? `${t("harvestOf")} ${formatDate(batch.harvest_date)}` : "";
}

/** "GRADE_B" -> "B". */
export function qualityLabel(value: string | null | undefined): string {
  return value ? value.replace(/^GRADE_/, "") : "";
}

/** Only the quality of a batch: its EU class ("Κατηγορία Ι"), otherwise the letter. */
export function batchClassText(
  batch: { quality_grade?: string | null; quality_class?: string | null },
  t: (key: TranslationKey) => string
): string {
  return batch.quality_class === "EXTRA"
      ? t("qualityClassExtra")
      : batch.quality_class === "CLASS_I"
        ? t("qualityClassI")
        : batch.quality_class === "CLASS_II"
          ? t("qualityClassII")
          : qualityLabel(batch.quality_grade);
}

/** The quality of a batch: its EU class and size when it has them ("Κατηγορία Ι · 70 mm"), otherwise the letter. */
export function batchQualityText(
  batch: { quality_grade?: string | null; quality_class?: string | null; size_label?: string | null },
  t: (key: TranslationKey) => string
): string {
  const klass = batchClassText(batch, t);
  const size = sizeInline(batch.size_label, t);
  return size ? (klass ? `${klass} · ${size}` : size) : klass;
}

/** A size label split into what it measures and its value: "181–200 /kg" → fruits per kg, "181–200". */
export function sizeParts(label: string): { unit: TranslationKey; value: string } {
  if (label.endsWith(" /kg")) return { unit: "fruitsPerKg", value: label.slice(0, -4) };
  if (label.endsWith(" /100 g")) return { unit: "fruitsPer100g", value: label.slice(0, -7) };
  return { unit: "size", value: label };
}

/** A size inside a sentence: "75–80 mm", or "181–200 καρποί/kg" for sizes counted in fruits. */
export function sizeInline(label: string | null | undefined, t: (key: TranslationKey) => string): string {
  const size = label?.trim();
  if (!size) return "";
  const { unit, value } = sizeParts(size);
  return unit === "size" ? value : `${value} ${t(unit).toLocaleLowerCase("el-GR")}`;
}

/** The sizes of several categories as one range: unit "mm" (or "καρποί/kg"), from 60 to 75.
 * Open ends ("έως 180", "261+") count with the number they carry. Null when there is no size. */
export function sizeRange(
  labels: (string | null | undefined)[],
  t: (key: TranslationKey) => string
): { unit: string; from: number; to: number } | null {
  const numbers: number[] = [];
  let unit = "";
  for (const raw of labels) {
    const label = raw?.trim();
    if (!label) continue;
    const parts = sizeParts(label);
    if (!unit) {
      unit =
        parts.unit === "size"
          ? (/([a-zA-Zα-ωΑ-Ω]+)\s*$/.exec(parts.value)?.[1] ?? "")
          : t(parts.unit).toLocaleLowerCase("el-GR");
    }
    for (const match of parts.value.matchAll(/\d+(?:[.,]\d+)?/g)) {
      numbers.push(Number(match[0].replace(",", ".")));
    }
  }
  if (numbers.length === 0) return null;
  return { unit, from: Math.min(...numbers), to: Math.max(...numbers) };
}

/** The size line of a batch: "Καρποί/kg: 181–200" for sizes counted in fruits, else "Μέγεθος: 75–80 mm". */
export function batchSizeText(
  batch: { size_label?: string | null },
  t: (key: TranslationKey) => string
): string {
  const size = batch.size_label?.trim();
  if (!size) return "";
  const { unit, value } = sizeParts(size);
  return `${t(unit)}: ${value}`;
}

type CategoryFields = { quality_grade?: string | null; quality_class?: string | null; size_label?: string | null };

const CATEGORY_ORDER = ["EXTRA", "CLASS_I", "CLASS_II", "GRADE_A", "GRADE_B", "GRADE_C"];

/** The category of a lot: its EU class (or A/B/C grade) and size. */
export function categoryKey(lot: CategoryFields): string {
  return `${lot.quality_class ?? lot.quality_grade ?? ""}|${(lot.size_label ?? "").trim().toLowerCase()}`;
}

/** Lots grouped by category, best class first, then by size. */
export function lotCategories<T extends CategoryFields>(lots: T[]): { key: string; lots: T[] }[] {
  const groups = new Map<string, T[]>();
  for (const lot of lots) {
    const key = categoryKey(lot);
    groups.set(key, [...(groups.get(key) ?? []), lot]);
  }
  const rank = (key: string) => {
    const index = CATEGORY_ORDER.indexOf(key.split("|")[0]);
    return index === -1 ? CATEGORY_ORDER.length : index;
  };
  return [...groups.entries()]
    .map(([key, group]) => ({ key, lots: group }))
    .sort((a, b) => rank(a.key) - rank(b.key) || a.key.localeCompare(b.key));
}

/** How fresh a harvest is: "σήμερα", "χθες", "πριν 3 μέρες" (empty for a future or missing date). */
export function harvestAge(
  harvestDate: string | null | undefined,
  t: (key: TranslationKey) => string,
  now: Date = new Date()
): string {
  const match = harvestDate ? /^(\d{4})-(\d{2})-(\d{2})/.exec(harvestDate) : null;
  if (!match) return "";
  const day = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const days = Math.round((today.getTime() - day.getTime()) / 86400000);
  if (days < 0) return "";
  if (days === 0) return t("harvestToday");
  if (days === 1) return t("harvestYesterday");
  return t("harvestDaysAgo").replace("{n}", String(days));
}

/** A harvest's categories grouped by quality (EU class or grade), best first: at most three boxes. */
export function qualityGroups<T extends CategoryFields>(lots: T[]): { key: string; lots: T[] }[] {
  const groups = new Map<string, T[]>();
  for (const lot of lotCategories(lots).flatMap((category) => category.lots)) {
    const key = lot.quality_class ?? lot.quality_grade ?? "";
    groups.set(key, [...(groups.get(key) ?? []), lot]);
  }
  return [...groups.entries()].map(([key, group]) => ({ key, lots: group }));
}

/** Categories grouped by their harvest, newest harvest first; best category first inside each. */
export function harvestGroups<
  T extends CategoryFields & { id: number; harvest_id?: number | null; harvest_date?: string | null }
>(lots: T[]): { key: string; harvestDate: string | null; lots: T[] }[] {
  const groups = new Map<string, T[]>();
  for (const lot of lots) {
    const key = lot.harvest_id != null ? `h${lot.harvest_id}` : `b${lot.id}`;
    groups.set(key, [...(groups.get(key) ?? []), lot]);
  }
  return [...groups.entries()]
    .map(([key, group]) => ({
      key,
      harvestDate: group[0].harvest_date ?? null,
      lots: lotCategories(group).flatMap((category) => category.lots),
    }))
    .sort((a, b) => (b.harvestDate ?? "").localeCompare(a.harvestDate ?? "") || b.key.localeCompare(a.key));
}

const PACKAGING_KEYS: Record<PackagingType, TranslationKey> = {
  CRATE: "packagingCrate",
  SACK: "packagingSack",
};

/** "CRATE" -> "Τελάρο" (or the raw value if it is unknown). */
export function packagingLabel(
  value: string | null | undefined,
  t: (key: TranslationKey) => string
): string {
  if (!value) return "";
  const key = PACKAGING_KEYS[value as PackagingType];
  return key ? t(key) : value;
}
