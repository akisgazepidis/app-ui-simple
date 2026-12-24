import {
  EARTH_CATEGORIES,
  EarthCategory,
  VISIBLE_EARTH_CATEGORIES,
} from "./earthProductCategories";

export const CATEGORY_PRODUCTS = {
  "Φρούτα & καρποί": [
    "Ελιές",
    "Πορτοκάλια",
    "Φράουλες",
    "Μήλα",
    "Αχλάδια",
    "Ροδάκινα",
    "Κεράσια",
    "Σύκα",
    "Ρόδια",
    "Λεμόνια",
    "Μανταρίνια",
    "Ακτινίδια",
    "Καρπούζια",
    "Πεπόνια",
    "Γκρέιπφρουτ",
    "Περγαμόντο",
    "Νεράντζια",
    "Κυδώνια",
    "Μούσμουλα",
    "Νεκταρίνια",
    "Βερίκοκα",
    "Βύσσινα",
    "Δαμάσκηνα",
    "Σταφύλια",
    "Βατόμουρα",
    "Μύρτιλα",
    "Κράνα",
  ],
  Λαχανικά: [
    "Ντομάτες",
    "Αγγούρια",
    "Πατάτες",
    "Κρεμμύδια",
    "Σκόρδα",
    "Καρότα",
    "Πιπεριές",
    "Μελιτζάνες",
    "Κολοκυθάκια",
    "Γλυκοπατάτες",
    "Πράσα",
    "Παντζάρια",
    "Ραπανάκια",
    "Σελινόριζα",
    "Μπάμιες",
    "Λάχανο",
    "Κουνουπίδι",
    "Μπρόκολο",
    "Λαχανάκια Βρυξελλών",
    "Μαρούλι",
    "Ρόκα",
    "Σπανάκι",
    "Σέσκουλα",
    "Αντίδια",
    "Γλιστρίδα",
    "Καυκαλήθρες",
    "Μυρώνια",
    "Άγρια χόρτα",
  ],
  Όσπρια: [
    "Φασόλια",
    "Ρεβίθια",
    "Φακές",
    "Λαθούρια",
    "Κουκιά",
    "Αρακάς",
    "Λούπινα",
  ],
  Δημητριακά: [
    "Σιτάρι",
    "Κριθάρι",
    "Καλαμπόκι",
    "Ρύζι",
    "Βρώμη",
    "Σίκαλη",
    "Κεχρί",
    "Κινόα",
    "Φαγόπυρο",
  ],
  "Ξηροί καρποί": [
    "Αμύγδαλα",
    "Καρύδια",
    "Φουντούκια",
    "Φιστίκια",
    "Κάστανα",
    "Κουκουνάρια",
    "Φυστίκια αράπικα",
  ],
  Αρωματικά: [
    "Ρίγανη",
    "Θυμάρι",
    "Δεντρολίβανο",
    "Φασκόμηλο",
    "Δάφνη",
    "Μέντα",
    "Δυόσμος",
    "Βασιλικός",
    "Μαϊντανός",
    "Άνηθος",
    "Κόλιανδρος",
    "Κρόκος Κοζάνης",
  ],
  Βότανα: [
    "Χαμομήλι",
    "Λεβάντα",
    "Μελισσόχορτο",
    "Τσάι του βουνού",
    "Λουίζα",
  ],
  Μανιτάρια: [
    "Πλευρώτους",
    "Λευκά μανιτάρια",
    "Σιτάκε",
    "Μανιτάρια βασιλικά",
    "Τρούφες",
  ],
  // Seeds, plus crops mostly sold to processors (cotton, tobacco, sugar beet).
  "Σπόροι & άλλα": [
    "Ηλίανθος",
    "Σόγια",
    "Σουσάμι",
    "Λιναρόσπορος",
    "Βαμβάκι",
    "Καπνός",
    "Ζαχαρότευτλα",
  ],
} as const satisfies Record<EarthCategory, readonly string[]>;

export const EARTH_PRODUCTS = EARTH_CATEGORIES.flatMap(
  (category) => CATEGORY_PRODUCTS[category]
);

/** Single products hidden inside a visible category (rice: later only as unprocessed paddy). */
export const HIDDEN_EARTH_PRODUCTS: readonly string[] = [
  "Ρύζι",
  "Σιτάρι",
  "Κριθάρι",
  "Καλαμπόκι",
  "Βρώμη",
  "Σίκαλη",
  "Άγρια χόρτα",
  "Καυκαλήθρες",
  "Μυρώνια",
  "Βατόμουρα",
  "Μύρτιλα",
  "Κράνα",
  "Κουκουνάρια",
  "Λούπινα",
  "Περγαμόντο",
];

/** The products of the visible categories: what pick lists offer. */
export const VISIBLE_EARTH_PRODUCTS = VISIBLE_EARTH_CATEGORIES.flatMap(
  (category) =>
    CATEGORY_PRODUCTS[category].filter(
      (name) => !HIDDEN_EARTH_PRODUCTS.includes(name)
    )
);

export type EarthProduct = (typeof EARTH_PRODUCTS)[number];

export function getProductsByCategory(
  category: EarthCategory
): readonly string[] {
  return CATEGORY_PRODUCTS[category].filter(
    (name) => !HIDDEN_EARTH_PRODUCTS.includes(name)
  );
}

export function getCategoryForProduct(
  productName: string
): EarthCategory | undefined {
  const normalized = productName.trim().toLowerCase();
  return EARTH_CATEGORIES.find((category) =>
    CATEGORY_PRODUCTS[category].some(
      (item) => item.toLowerCase() === normalized
    )
  );
}