import type { TranslationKey } from "../i18n/LanguageContext";

export const EARTH_CATEGORIES = [
  "Φρούτα & καρποί",
  "Λαχανικά",
  "Ξηροί καρποί",
  "Όσπρια",
  "Δημητριακά",
  "Αρωματικά",
  "Βότανα",
  "Μανιτάρια",
  "Σπόροι & άλλα",
] as const;

export type EarthCategory = (typeof EARTH_CATEGORIES)[number];

/** Label of each category in the app's languages. */
export const CATEGORY_TRANSLATION_KEYS: Record<EarthCategory, TranslationKey> = {
  "Φρούτα & καρποί": "categoryFruits",
  Λαχανικά: "categoryVegetables",
  "Ξηροί καρποί": "categoryNuts",
  Όσπρια: "categoryLegumes",
  Δημητριακά: "categoryGrains",
  Αρωματικά: "categoryHerbs",
  Βότανα: "categoryMedicinal",
  Μανιτάρια: "categoryMushrooms",
  "Σπόροι & άλλα": "categorySeedsOther",
};

/** For the category tiles: "Φρούτα & καρποί" -> "Φρούτα\n& καρποί", so "&" starts the second line. */
export function categoryTileLabel(label: string): string {
  return label.replace(/ & /g, "\n& ");
}
