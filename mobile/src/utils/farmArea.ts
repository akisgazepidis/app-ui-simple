/** Farm size in στρέμματα (1 στρέμμα = 1.000 m²). */

/** "" -> null, "12.5" -> 12.5, anything else (0, too big) -> NaN. */
export function parseArea(text: string): number | null {
  const clean = text.trim();
  if (!clean) return null;
  const value = Number(clean);
  return Number.isFinite(value) && value > 0 && value <= 1_000_000 ? value : NaN;
}

/** 12.5 -> "12,5", for showing and for prefilling an input. */
export function formatArea(value: number): string {
  return String(Math.round(value * 10) / 10).replace(".", ",");
}
