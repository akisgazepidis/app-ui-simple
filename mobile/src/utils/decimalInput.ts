/**
 * Cleans text typed into a decimal field. Greek keyboards show a comma as the
 * decimal separator, so commas become dots; anything else that isn't a digit
 * is dropped and only the first dot is kept. "12,5" -> "12.5".
 */
export function sanitizeDecimalInput(text: string): string {
  const cleaned = text.replace(/,/g, ".").replace(/[^0-9.]/g, "");
  const firstDot = cleaned.indexOf(".");
  if (firstDot === -1) return cleaned;
  return (
    cleaned.slice(0, firstDot + 1) + cleaned.slice(firstDot + 1).replace(/\./g, "")
  );
}
