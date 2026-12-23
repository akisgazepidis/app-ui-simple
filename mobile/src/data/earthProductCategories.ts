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

/**
 * Categories hidden in phase 1. Their products stay in the code and in the backend;
 * they only do not appear in tiles or pick lists. Keep in sync with
 * backend/app/hidden_products.py (a backend test compares the two).
 */
export const HIDDEN_EARTH_CATEGORIES: readonly EarthCategory[] = [
  "Σπόροι & άλλα",
  "Μανιτάρια",
  "Βότανα",
  "Αρωματικά",
];

/** The categories the app shows, in the usual order. */
export const VISIBLE_EARTH_CATEGORIES: readonly EarthCategory[] = EARTH_CATEGORIES.filter(
  (category) => !HIDDEN_EARTH_CATEGORIES.includes(category)
);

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
