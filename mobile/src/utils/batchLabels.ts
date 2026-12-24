import type { TranslationKey } from "../i18n/LanguageContext";

export type QualityGrade = "GRADE_A" | "GRADE_B" | "GRADE_C";
export type PackagingType = "CARTON" | "CRATE" | "SACK";

export const QUALITY_GRADES: QualityGrade[] = ["GRADE_A", "GRADE_B", "GRADE_C"];

/** "Παρτίδα 3 · Σεζόν 2026-27", or "" when the harvest has no number yet. */
export function lotLabel(
  batch: { lot_number?: number | null; season_label?: string | null },
  t: (key: TranslationKey) => string
): string {
  if (!batch.lot_number) return "";
  const lot = `${t("lotLabel")} ${batch.lot_number}`;
  return batch.season_label ? `${lot} · ${t("seasonLabel")} ${batch.season_label}` : lot;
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
  const size = batch.size_label?.trim();
  return size ? (klass ? `${klass} · ${size}` : size) : klass;
}

/** The size line of a batch: "Καρποί/kg: 181–200" for sizes counted per kg (olives), else "Μέγεθος: 75–80 mm". */
export function batchSizeText(
  batch: { size_label?: string | null },
  t: (key: TranslationKey) => string
): string {
  const size = batch.size_label?.trim();
  if (!size) return "";
  if (size.endsWith(" /kg")) return `${t("fruitsPerKg")}: ${size.slice(0, -4)}`;
  return `${t("size")}: ${size}`;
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

const PACKAGING_KEYS: Record<PackagingType, TranslationKey> = {
  CARTON: "packagingCarton",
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
