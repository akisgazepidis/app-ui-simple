import type { TranslationKey } from "../i18n/LanguageContext";
import type { Certification } from "../types";

/** The certifications a product can carry, in the order they are shown. Declared by the seller. */
export const CERTIFICATIONS: readonly Certification[] = [
  "ORGANIC",
  "IN_CONVERSION",
  "PDO",
  "PGI",
  "GLOBALGAP",
  "AGRO2",
];

/** Label key in LanguageContext and pill colours for each certification. */
export const CERTIFICATION_STYLE: Record<
  Certification,
  { label: TranslationKey; color: string; background: string }
> = {
  ORGANIC: { label: "certOrganic", color: "#15803D", background: "#DCFCE7" },
  IN_CONVERSION: { label: "certInConversion", color: "#4D7C0F", background: "#ECFCCB" },
  PDO: { label: "certPdo", color: "#B45309", background: "#FEF3C7" },
  PGI: { label: "certPgi", color: "#B45309", background: "#FEF3C7" },
  GLOBALGAP: { label: "certGlobalGap", color: "#1D4ED8", background: "#DBEAFE" },
  AGRO2: { label: "certAgro2", color: "#1D4ED8", background: "#DBEAFE" },
};

/** Toggles one code; organic and in-conversion exclude each other. */
export function toggleCertification(
  current: readonly Certification[],
  code: Certification
): Certification[] {
  if (current.includes(code)) return current.filter((c) => c !== code);
  const exclusive: Partial<Record<Certification, Certification>> = {
    ORGANIC: "IN_CONVERSION",
    IN_CONVERSION: "ORGANIC",
  };
  const next = current.filter((c) => c !== exclusive[code]);
  return CERTIFICATIONS.filter((c) => c === code || next.includes(c));
}
