const pad = (n: number) => String(n).padStart(2, "0");

/**
 * Formats a date for display as day-month-year, e.g. "8-12-2026".
 * Accepts "YYYY-MM-DD" (shown as-is, no timezone shift) or a full ISO timestamp.
 */
export function formatDate(value: string | null | undefined): string {
  if (!value) return "";

  const plain = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (plain) {
    return `${Number(plain[3])}-${Number(plain[2])}-${plain[1]}`;
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return `${date.getDate()}-${date.getMonth() + 1}-${date.getFullYear()}`;
}

/** Keeps digits and turns "/" or "." into "-" while the user types a date. */
export function sanitizeDateInput(text: string): string {
  return text.replace(/[/.]/g, "-").replace(/[^0-9-]/g, "");
}

/**
 * Parses "8-12-2026" (day-month-year) into "2026-12-08" for the API.
 * Returns null when the text isn't a real calendar date.
 */
export function parseDisplayDate(text: string): string | null {
  const match = /^(\d{1,2})-(\d{1,2})-(\d{4})$/.exec(text.trim());
  if (!match) return null;

  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);
  const date = new Date(year, month - 1, day);

  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null;
  }

  return `${year}-${pad(month)}-${pad(day)}`;
}
