/**
 * Normalises text for search so that case and Greek accents don't matter:
 * "Ντομάτες", "ντοματες" and "ΝΤΟΜΑΤΕΣ" all become "ντοματεσ".
 */
export function normalizeSearchText(value: string | null | undefined): string {
  return (value ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "") // strip accents and diaeresis
    .toLowerCase()
    .replace(/ς/g, "σ") // final sigma
    .trim();
}

/** True when every word of the query appears somewhere in the given fields. */
export function matchesSearch(
  query: string,
  fields: (string | null | undefined)[]
): boolean {
  const words = normalizeSearchText(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;

  const haystack = fields.map(normalizeSearchText).join(" ");
  return words.every((word) => haystack.includes(word));
}
