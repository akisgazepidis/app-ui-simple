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

/** The quality of a batch: its EU class and size when it has them ("Κατηγορία Ι · 70 mm"), otherwise the letter. */
export function batchQualityText(
  batch: { quality_grade?: string | null; quality_class?: string | null; size_label?: string | null },
  t: (key: TranslationKey) => string
): string {
  const klass =
    batch.quality_class === "EXTRA"
      ? t("qualityClassExtra")
      : batch.quality_class === "CLASS_I"
        ? t("qualityClassI")
        : batch.quality_class === "CLASS_II"
          ? t("qualityClassII")
          : qualityLabel(batch.quality_grade);
  return batch.size_label && batch.quality_class ? `${klass} · ${batch.size_label}` : klass;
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
