"""Suggested price per kg for each quality of a product, shown in the new harvest (proposal 24/12).

Indicative Greek farm-gate prices, sorted but not yet packed, for the middle quality: Class I, or grade A
for products without classes. The other qualities follow by a fixed ratio. Size is not taken
into account yet. They are suggestions only: the seller always sets the price.
Each list is recorded in the Root2Table doc «ποιότητες ανά προϊόν», where the owner corrects it.
"""

from decimal import ROUND_HALF_UP, Decimal

from app.product_standards import standard_for

# € per kg for Class I (or grade A).
BASE_PRICE: dict[str, str] = {
    # Fruits
    "Ελιές": "1.80", "Πορτοκάλια": "0.35", "Φράουλες": "2.20", "Μήλα": "0.70", "Αχλάδια": "0.80",
    "Ροδάκινα": "0.60", "Κεράσια": "3.00", "Σύκα": "2.50", "Ρόδια": "0.80", "Λεμόνια": "0.70",
    "Μανταρίνια": "0.50", "Ακτινίδια": "0.90", "Καρπούζια": "0.25", "Πεπόνια": "0.50",
    "Γκρέιπφρουτ": "0.50", "Περγαμόντο": "1.00", "Νεράντζια": "0.50", "Κυδώνια": "0.80",
    "Μούσμουλα": "1.50", "Νεκταρίνια": "0.65", "Βερίκοκα": "1.00", "Βύσσινα": "1.50",
    "Δαμάσκηνα": "0.70", "Σταφύλια": "0.90", "Βατόμουρα": "6.00", "Μύρτιλα": "7.00", "Κράνα": "3.00",
    # Vegetables
    "Ντομάτες": "0.90", "Αγγούρια": "0.60", "Πατάτες": "0.35", "Κρεμμύδια": "0.35", "Σκόρδα": "2.50",
    "Καρότα": "0.40", "Πιπεριές": "1.00", "Μελιτζάνες": "0.70", "Κολοκυθάκια": "0.80",
    "Γλυκοπατάτες": "1.00", "Πράσα": "0.80", "Παντζάρια": "0.60", "Ραπανάκια": "1.00",
    "Σελινόριζα": "1.00", "Μπάμιες": "2.00", "Λάχανο": "0.35", "Κουνουπίδι": "0.70",
    "Μπρόκολο": "1.00", "Λαχανάκια Βρυξελλών": "2.00", "Μαρούλι": "0.60", "Ρόκα": "3.00",
    "Σπανάκι": "1.20", "Σέσκουλα": "1.20", "Αντίδια": "1.20", "Γλιστρίδα": "2.00",
    "Καυκαλήθρες": "3.00", "Μυρώνια": "3.00", "Άγρια χόρτα": "3.00",
    # Legumes (dry, except fresh peas)
    "Φασόλια": "3.00", "Ρεβίθια": "1.50", "Φακές": "1.50", "Λαθούρια": "3.00", "Κουκιά": "1.50",
    "Αρακάς": "1.20", "Λούπινα": "1.50",
    # Grains
    "Σιτάρι": "0.28", "Κριθάρι": "0.22", "Καλαμπόκι": "0.22", "Βρώμη": "0.25", "Σίκαλη": "0.25",
    "Κεχρί": "0.40", "Κινόα": "2.50", "Φαγόπυρο": "1.50",
    # Nuts (in shell)
    "Αμύγδαλα": "3.50", "Καρύδια": "3.00", "Φουντούκια": "3.00", "Φιστίκια": "7.00", "Κάστανα": "2.50",
    "Κουκουνάρια": "12.00", "Φυστίκια αράπικα": "2.00",
}

# Price of each quality against the base: EU classes, or the A/B/C grade of products without classes.
CLASS_RATIO = {"EXTRA": Decimal("1.25"), "CLASS_I": Decimal("1"), "CLASS_II": Decimal("0.65")}
GRADE_RATIO = {"GRADE_A": Decimal("1"), "GRADE_B": Decimal("0.8"), "GRADE_C": Decimal("0.6")}


def _round(price: Decimal) -> Decimal:
    """To 5 cents from €1 up, to the cent below."""
    if price >= 1:
        return (price / Decimal("0.05")).quantize(Decimal("1"), rounding=ROUND_HALF_UP) * Decimal("0.05")
    return price.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


def default_prices_for(product: str) -> dict[str, Decimal]:
    """{quality: price per kg} for the qualities the product is sold in; {} when no price is known."""
    base = BASE_PRICE.get(product.strip())
    if base is None:
        return {}
    standard = standard_for(product)
    if standard and standard["classes"]:
        ratios = {q: CLASS_RATIO[q] for q in standard["classes"]}
    else:
        ratios = GRADE_RATIO
    return {quality: _round(Decimal(base) * ratio) for quality, ratio in ratios.items()}


def all_default_prices() -> dict[str, dict[str, Decimal]]:
    return {product: default_prices_for(product) for product in BASE_PRICE}
