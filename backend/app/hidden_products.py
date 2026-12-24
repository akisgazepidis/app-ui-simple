"""Products of the categories that are hidden in phase 1.

The app does not offer them; the backend refuses new products and harvests for them,
so an old app version cannot add them. Keep in sync with
mobile/src/data/earthProducts.ts and earthProductCategories.ts (a test compares them).
"""

HIDDEN_CATEGORIES = ['Σπόροι & άλλα', 'Μανιτάρια', 'Βότανα', 'Αρωματικά']

HIDDEN_PRODUCTS = frozenset(
    [
        # Hidden inside a visible category: rice (later only as unprocessed paddy)
        "Ρύζι",
        # Hidden on 24/12 (decision of the owner): products that do not fit phase 1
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
        # Σπόροι & άλλα
        "Ηλίανθος",
        "Σόγια",
        "Σουσάμι",
        "Λιναρόσπορος",
        "Βαμβάκι",
        "Καπνός",
        "Ζαχαρότευτλα",
        # Μανιτάρια
        "Πλευρώτους",
        "Λευκά μανιτάρια",
        "Σιτάκε",
        "Μανιτάρια βασιλικά",
        "Τρούφες",
        # Βότανα
        "Χαμομήλι",
        "Λεβάντα",
        "Μελισσόχορτο",
        "Τσάι του βουνού",
        "Λουίζα",
        # Αρωματικά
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
    ]
)


def is_hidden_product(name: str) -> bool:
    key = name.strip().casefold()
    return key in {p.casefold() for p in HIDDEN_PRODUCTS} or key in {c.casefold() for c in HIDDEN_CATEGORIES}
