export const EARTH_CATEGORIES = [
  "Φρούτα",
  "Λαχανικά",
  "Όσπρια",
  "Δημητριακά",
  "Ελαιούχα",
  "Μπαχαρικά",
  "Φαρμακευτικά",
  "Μανιτάρια",
] as const;

export type EarthCategory = (typeof EARTH_CATEGORIES)[number];