export const PRODUCT_VARIETIES: Record<string, readonly string[]> = {
  "Ελιές": [
    "Καλαμών",
    "Λαδοελιά",
    "Κορωνέικη",
    "Κονσερβολιά",
    "Μανάκι",
    "Τσουνάτη",
    "Θρούμπα",
  ],
  "Μήλα": [
    "Gala",
    "Fuji",
    "Golden Delicious",
    "Granny Smith",
    "Red Delicious",
    "Starking Delicious",
  ],
  // Πρόσθεσε εδώ τις εγκεκριμένες λίστες για τα υπόλοιπα προϊόντα.
};

export function getProductVarieties(productName: string): readonly string[] {
  return PRODUCT_VARIETIES[productName] ?? [];
}